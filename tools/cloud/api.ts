import type { IncomingMessage, ServerResponse } from 'node:http'
import { finished } from 'node:stream/promises'
import {
  flightLimit,
  isFlightVersion,
  isMode,
  isPreview,
  sha256,
  transferTimeoutMs,
  uuid,
} from '../../src/core/cloudProtocol.ts'
import { packFlight, retained, RetiredAccount, type CloudStorage } from './storage.ts'
import { InvalidSession, type Authenticate } from './auth.ts'

export interface CloudService {
  origin: string
  issuer: string
  authenticate: Authenticate
  storage: CloudStorage
  onError?: (error: unknown) => void
}

class BadRequest extends Error {
  readonly status: number
  constructor(status: number) {
    super('Invalid save request')
    this.status = status
  }
}

function historyHeaders(headers: IncomingMessage['headers']) {
  const history = headers['x-save-history']
  const index = headers['x-save-position']
  if (typeof history !== 'string' || (index !== '1' && index !== '2')) throw new BadRequest(400)
  const ids = history.split(',')
  const position = index === '1' ? 1 : 2
  if (
    ids.length > retained ||
    position > ids.length ||
    ids.some((id) => !uuid.test(id)) ||
    new Set(ids).size !== ids.length
  )
    throw new BadRequest(400)
  return { history, position } as const
}

// Optional display metadata travels outside the digest-protected v3–v7 file.
// A missing or malformed hint must never prevent a valid upload.
function previewHeader(value: string | string[] | undefined) {
  if (typeof value !== 'string' || value.length > 1024) return
  try {
    const hint: unknown = JSON.parse(decodeURIComponent(value))
    if (isPreview(hint)) return { location: hint.location, surveyed: hint.surveyed }
  } catch {
    return
  }
}

function sourceDate(value: string | string[] | undefined) {
  if (value === 'unknown') return { sourceSavedAt: null }
  if (typeof value === 'string' && /^[1-9]\d{0,15}$/.test(value) && Number(value) < 8.64e15)
    return { sourceSavedAt: Number(value) }
  return {}
}

// Only the game can validate a whole world. Bound the envelope here, extract
// the descriptive header and keep the signed-zero preserving bytes opaque.
function describe(prefix: string, mode: string) {
  const match = /^\{"header":(\{[^{}]{1,220}\}),"record":\{"version":([1-9]\d*),/.exec(prefix)
  if (!match || !isFlightVersion(Number(match[2]))) throw new BadRequest(422)
  let header
  try {
    header = JSON.parse(match[1]!)
  } catch {
    throw new BadRequest(422)
  }
  const { seed, time, revision } = header
  if (
    header.mode !== mode ||
    !Number.isSafeInteger(revision) ||
    revision < 1 ||
    !Number.isInteger(seed) ||
    seed < 0 ||
    seed > 0xffffffff ||
    !Number.isFinite(time)
  )
    throw new BadRequest(422)
  return { seed: seed as number, time: time as number }
}

// Content-Length is an admission check, never a buffer size. Keep a fixed
// header sample and the final byte as the rest of the archive passes through.
export async function receive(
  request: AsyncIterable<unknown>,
  length: number,
  expected: string,
  mode: string,
) {
  const header = Buffer.alloc(320)
  let offset = 0
  let last: number | undefined
  async function* checked() {
    for await (const chunk of request) {
      if (
        !Buffer.isBuffer(chunk) ||
        chunk.length > length - offset ||
        chunk.length > flightLimit - offset
      )
        throw new BadRequest(413)
      if (!chunk.length) continue
      if (offset < header.length) chunk.copy(header, offset)
      offset += chunk.length
      last = chunk.at(-1)
      yield chunk
    }
    if (offset !== length) throw new BadRequest(400)
  }
  const data = await packFlight(checked())
  if (data.digest !== expected || last !== 125) throw new BadRequest(422)
  return { data, metadata: describe(header.toString('utf8', 0, offset), mode) }
}

// A transfer holds its archive about twice, as raw and compressed bytes or as
// chunks and their joined copy. A download can briefly hold nearly three.
// Charge for two, bound the total for the whole process, and let one player
// hold no more than a single archive at the limit is charged. Ordinary saves
// are small, so a crowd of them fits. The smallest charge covers the
// connection and compressor behind each one.
const playerShare = flightLimit * 2
const playerTransfers = 4
const transferMemory = playerShare * 4
const smallestTransfer = 4 * 1024 * 1024

export function saveApi({ origin, issuer, authenticate, storage, onError }: CloudService) {
  let reserved = 0
  const shares = new Map<string, { bytes: number; transfers: number }>()
  function hold(owner: string) {
    const share = shares.get(owner) ?? { bytes: 0, transfers: 0 }
    let bytes = 0
    function grow(size: number) {
      const more = Math.max(smallestTransfer, size * 2) - bytes
      if (more <= 0) return
      if (share.bytes + more > playerShare || reserved + more > transferMemory)
        throw new BadRequest(429)
      share.bytes += more
      reserved += more
      bytes += more
    }
    if (share.transfers >= playerTransfers) throw new BadRequest(429)
    grow(0)
    share.transfers++
    shares.set(owner, share)
    return {
      grow,
      release() {
        reserved -= bytes
        share.bytes -= bytes
        if (!--share.transfers) shares.delete(owner)
      },
    }
  }
  const rates = new Map<string, { until: number; count: number; bytes: number }>()
  function charge(owner: string, bytes: number, request = true) {
    const now = Date.now()
    let meter = rates.get(owner)
    if (!meter || meter.until <= now) {
      meter = { until: now + 60000, count: 0, bytes: 0 }
      if (rates.size >= 4000) rates.delete(rates.keys().next().value!)
      rates.set(owner, meter)
    }
    if ((request && ++meter.count > 90) || (meter.bytes += bytes) > flightLimit * 3)
      throw new BadRequest(429)
  }
  return async function serve(request: IncomingMessage, response: ServerResponse) {
    response.setHeader('Cache-Control', 'private, no-store')
    response.setHeader('X-Content-Type-Options', 'nosniff')
    response.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    function reply(status: number, data?: unknown) {
      if (data !== undefined) response.setHeader('Content-Type', 'application/json')
      if (status === 429) response.setHeader('Retry-After', '60')
      if (status >= 400 && !request.complete) response.setHeader('Connection', 'close')
      response.writeHead(status)
      response.end(data === undefined ? undefined : JSON.stringify(data))
    }
    let transfer: ReturnType<typeof hold> | undefined
    try {
      const route = /^\/api\/saves(?:\/([a-z]+)(?:\/(earlier|[a-f0-9-]+))?)?$/.exec(
        request.url ?? '',
      )
      if (!route) return reply(404)
      const mode = route[1]
      const earlier = route[2] === 'earlier'
      const id = earlier ? undefined : route[2]
      if ((mode !== undefined && !isMode(mode)) || (id && !uuid.test(id))) return reply(404)
      const upload = request.method === 'PUT'
      if (upload ? !mode || id : request.method !== 'GET' || (!!mode && !id)) return reply(405)
      if (
        (request.headers.origin !== undefined && request.headers.origin !== origin) ||
        (upload && request.headers.origin !== origin) ||
        (request.headers['sec-fetch-site'] && request.headers['sec-fetch-site'] !== 'same-origin')
      )
        return reply(403)
      const bearer = /^Bearer ([^\s,]{1,8192})$/.exec(request.headers.authorization ?? '')
      if (!bearer || request.headersDistinct.authorization?.length !== 1) return reply(401)
      const subject = await authenticate(bearer[1]!)
      if (!subject) return reply(401)
      // Never use the URL, request body or a cookie for ownership. An expected
      // subject also prevents uploading a queued save with a switched session.
      if (request.headers['x-player'] !== subject) return reply(403)
      const owner = issuer + '/' + subject
      const size = upload ? Number(request.headers['content-length']) : 0
      if (upload && (!Number.isSafeInteger(size) || size <= 0 || size > flightLimit))
        return reply(413)
      charge(owner, size)
      if (!mode) return reply(200, await storage.history(owner))
      if (id) {
        const value = await storage.read(owner, mode, id, (size) => {
          charge(owner, size, false)
          transfer = hold(owner)
          transfer.grow(size)
        })
        if (!value) return reply(404)
        response.writeHead(200, {
          'Content-Type': 'application/octet-stream',
          'Content-Length': value.data.length,
          'X-Save-Digest': value.digest,
        })
        // Match the client's two-minute download budget. An absolute deadline
        // also bounds readers that make occasional progress without finishing.
        const deadline = setTimeout(() => response.destroy(), transferTimeoutMs).unref()
        try {
          response.end(value.data)
          await finished(response, { cleanup: true })
        } catch (error) {
          // A cancelled or timed-out download is a client disconnect.
          if (!response.destroyed) throw error
        } finally {
          clearTimeout(deadline)
        }
        return
      }
      const parent = request.headers['if-match']
      const initial = request.headers['if-none-match']
      const base = parent?.slice(1, -1)
      if (
        parent === undefined
          ? earlier || initial !== '*'
          : initial !== undefined || !base || !uuid.test(base) || parent !== '"' + base + '"'
      )
        return reply(428)
      const insertion = earlier ? historyHeaders(request.headers) : undefined
      const key = request.headers['idempotency-key']
      const expected = request.headers['x-save-digest']
      if (
        typeof key !== 'string' ||
        !uuid.test(key) ||
        typeof expected !== 'string' ||
        !sha256.test(expected)
      )
        return reply(400)
      if (
        request.headers['content-type'] !== 'application/octet-stream' ||
        request.headers['content-encoding']
      )
        return reply(415)
      // Charge for bytes that arrive. A declared size alone holds no memory
      // and must not keep other players out.
      const held = hold(owner)
      transfer = held
      async function* arriving() {
        let received = 0
        for await (const chunk of request) {
          held.grow((received += (chunk as Buffer).length))
          yield chunk
        }
      }
      // The client gives up after the same time. A sender that trickles bytes
      // must not keep its reservation for longer.
      const deadline = setTimeout(() => request.destroy(), transferTimeoutMs).unref()
      const { data, metadata } = await receive(arriving(), size, expected, mode)
        .catch((error: unknown) => {
          if (request.readableAborted && !(error instanceof BadRequest)) throw new BadRequest(400)
          throw error
        })
        .finally(() => clearTimeout(deadline))
      const preview = previewHeader(request.headers['x-save-preview'])
      const result = await storage.save(
        owner,
        {
          mode,
          parent: base ?? null,
          request: key,
          ...(insertion && { earlier: insertion }),
          ...metadata,
          ...sourceDate(request.headers['x-save-date']),
          ...(preview && { preview }),
        },
        data,
      )
      return result ? reply(200, result) : reply(409)
    } catch (error) {
      // Backend work can fail after the pilot disconnects. Report it even
      // then, and never send exception details to the client.
      let status = 503
      if (error instanceof BadRequest) status = error.status
      else if (error instanceof InvalidSession || error instanceof RetiredAccount) status = 401
      else onError?.(error)
      if (!response.headersSent && !response.destroyed) reply(status)
    } finally {
      transfer?.release()
    }
  }
}
