import type { Mode } from '../core/contracts'
import {
  isPreview,
  isSave,
  saveModes,
  transferTimeoutMs,
  type CloudHistory,
  type CloudSave,
} from '../core/cloudProtocol'
import type { Row } from '../game/archiveStorage'
import type { SaveDetails } from '../game/saveDetails'
import { SessionChanged, type PlayerSession } from './clerk'

export class StaleSave extends Error {}
export class RateLimit extends Error {}

async function receive(response: Response, limit: number) {
  if (!response.body) throw new Error('Missing body')
  const reader = response.body.getReader()
  const data = new Uint8Array(limit)
  let offset = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if (offset + value.length > limit) throw new Error('Unexpected response size')
      data.set(value, offset)
      offset += value.length
    }
    return data.subarray(0, offset)
  } finally {
    void reader.cancel().catch(() => {})
  }
}

async function json(response: Response): Promise<unknown> {
  return JSON.parse(
    new TextDecoder('utf-8', { fatal: true }).decode(await receive(response, 16384)),
  )
}

// Authentication can stall independently of fetch, for example while
// loading Clerk offline. Never let a late token start a cancelled upload.
function credential(session: PlayerSession, signal: AbortSignal) {
  return new Promise<string>((resolve, reject) => {
    signal.throwIfAborted()
    const cancel = () => reject(signal.reason)
    signal.addEventListener('abort', cancel, { once: true })
    void session
      .token()
      .then(resolve, reject)
      .finally(() => signal.removeEventListener('abort', cancel))
  })
}

export function remoteSaves(session: PlayerSession) {
  async function send(path: string, caller: AbortSignal, options: RequestInit = {}) {
    const signal = AbortSignal.any([caller, AbortSignal.timeout(path ? transferTimeoutMs : 20000)])
    const token = await credential(session, AbortSignal.any([signal, AbortSignal.timeout(15000)]))
    if (!session.current()) throw new SessionChanged()
    const response = await fetch('/api/saves' + path, {
      ...options,
      signal,
      cache: 'no-store',
      mode: 'same-origin',
      redirect: 'error',
      credentials: 'omit',
      headers: { ...options.headers, Authorization: 'Bearer ' + token, 'X-Player': session.owner },
    })
    if (response.status === 401 || response.status === 403 || !session.current())
      throw new SessionChanged()
    if (response.status === 409) throw new StaleSave()
    if (response.status === 429) throw new RateLimit()
    if (response.status !== 200) throw new Error('Cloud unavailable')
    return response
  }
  return {
    async list(signal: AbortSignal) {
      const data = (await json(await send('', signal))) as CloudHistory
      if (
        !data ||
        !saveModes.every(
          (mode) => Array.isArray(data[mode]) && data[mode].length <= 3 && data[mode].every(isSave),
        )
      ) {
        throw new Error('Invalid save list')
      }
      return data
    },
    async upload(
      mode: Mode,
      row: Row,
      parent: string | null,
      request: string,
      signal: AbortSignal,
      { preview, savedAt }: SaveDetails,
      earlier?: { history: readonly CloudSave[]; position: number },
    ) {
      const result = await json(
        await send('/' + mode + (earlier ? '/earlier' : ''), signal, {
          method: 'PUT',
          body: row.bytes,
          headers: {
            'Content-Type': 'application/octet-stream',
            'Idempotency-Key': request,
            'X-Save-Digest': row.digest,
            'X-Save-Date': savedAt === undefined ? 'unknown' : String(savedAt),
            ...(earlier && {
              'X-Save-History': earlier.history.map((save) => save.id).join(','),
              'X-Save-Position': String(earlier.position),
            }),
            ...(isPreview(preview) && {
              'X-Save-Preview': encodeURIComponent(JSON.stringify(preview)),
            }),
            ...(parent ? { 'If-Match': '"' + parent + '"' } : { 'If-None-Match': '*' }),
          },
        }),
      )
      if (!isSave(result) || result.digest !== row.digest || result.size !== row.bytes.length)
        throw new Error('Invalid save receipt')
      return result
    },
    async download(mode: Mode, save: CloudSave, signal: AbortSignal) {
      const response = await send('/' + mode + '/' + save.id, signal)
      if (response.headers.get('X-Save-Digest') !== save.digest)
        throw new Error('Invalid download receipt')
      const bytes = await receive(response, save.size)
      if (bytes.length !== save.size || !session.current()) throw new Error('Download interrupted')
      return bytes
    },
  }
}
