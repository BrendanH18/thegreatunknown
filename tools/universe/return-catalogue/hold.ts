import type { Star } from '../../../src/core/contracts'
import type { decodeCatalogue } from '../../../src/universe/catalogue'

// One private lane on the receiving job pool. No changes to the seed,
// worker messages, lazy index or the ordinary voyage's loader.
export const localSky = Symbol('held observations')
export type Reader = (sun: Star, signal: AbortSignal) => ReturnType<typeof decodeCatalogue>
type Decode = typeof decodeCatalogue
const bytes = 146332
const hash = '584af917ceb8254416339b56aa56efc2cec0171f434dc4c4e42bd6601823b06d'

// Dynamic import cannot be aborted. Its two handlers live as long as the
// module, even when the network never answers. Neither closes over a flight.
// The current observer detaches on cancel or expiry, including on a retry.
export function moduleCheck(load: () => Promise<{ decodeCatalogue: Decode }>) {
  let state: 'cold' | 'loading' | 'ready' | 'failed' = 'cold'
  let decoder: Decode | undefined
  let observer: (() => void) | undefined
  function finish(entry?: { decodeCatalogue: Decode }) {
    decoder = entry?.decodeCatalogue
    state = typeof decoder === 'function' ? 'ready' : 'failed'
    observer?.()
  }
  function start() {
    state = 'loading'
    void Promise.resolve()
      .then(load)
      .then(finish)
      .catch(() => finish())
  }
  return function check(signal: AbortSignal): Promise<Decode> {
    signal.throwIfAborted()
    if (observer) throw Error('Catalogue check busy')
    return new Promise((resolve, reject) => {
      function wake() {
        observer = undefined
        signal.removeEventListener('abort', wake)
        if (!signal.aborted && state === 'ready' && decoder) resolve(decoder)
        else reject(Error('Catalogue module unavailable'))
      }
      observer = wake
      signal.addEventListener('abort', wake, { once: true })
      if (state === 'cold') start()
      else if (state !== 'loading') wake()
    })
  }
}
const checkModule = moduleCheck(() => import('../../../src/universe/catalogue.ts'))

async function download(signal: AbortSignal) {
  const url = new URL('/catalogue/hyg-4.4.bin', location.origin)
  const response = await fetch(url, {
    signal,
    credentials: 'omit',
    mode: 'same-origin',
    redirect: 'error',
    cache: 'no-store',
  })
  // Fetch exposes decoded bytes. A gzip or Brotli Content-Length counts
  // the encoded representation. Check the actual stream and digest below.
  const encoding = response.headers.get('content-encoding')
  const length =
    !encoding || encoding === 'identity' ? response.headers.get('content-length') : null
  if (
    response.status !== 200 ||
    response.url !== url.href ||
    response.redirected ||
    response.headers.has('content-range') ||
    (length !== null && length !== String(bytes)) ||
    !response.body
  ) {
    void response.body?.cancel().catch(() => {})
    throw Error('Unavailable HYG response')
  }
  const reader = response.body.getReader()
  const data = new Uint8Array(bytes)
  let used = 0,
    done = false
  try {
    for (;;) {
      signal.throwIfAborted()
      const chunk = await reader.read()
      if (chunk.done) break
      if (!chunk.value.length || chunk.value.length > bytes - used)
        throw Error('Invalid HYG length')
      data.set(chunk.value, used)
      used += chunk.value.length
    }
    done = true
  } finally {
    if (!done) void reader.cancel().catch(() => {})
    reader.releaseLock()
  }
  if (used !== bytes) throw Error('Short HYG response')
  signal.throwIfAborted()
  // No reader, network chunk or digest argument aliases the retained image.
  const image = new Blob([data])
  const actual = new Uint8Array(await crypto.subtle.digest('SHA-256', data))
  if (Array.from(actual, (n) => n.toString(16).padStart(2, '0')).join('') !== hash)
    throw Error('Changed HYG data')
  return image
}

// Constructed in connect(), never in the flight that is still playing.
// The source retires synchronously between seal and claim. Only the attempt
// signal may cross that boundary. The new root's retire also disposes us.
export function holdCatalogue() {
  const lifetime = new AbortController()
  let publication: object | undefined,
    attempt: AbortSignal | undefined,
    owner: AbortSignal | undefined
  let decode: Decode | undefined, image: Blob | undefined
  let sealed = false
  function dispose() {
    owner?.removeEventListener('abort', dispose)
    attempt?.removeEventListener('abort', dispose)
    publication = attempt = owner = undefined
    decode = image = undefined
    lifetime.abort()
  }
  async function prepare(key: object, request: AbortSignal, source: AbortSignal) {
    if (publication || lifetime.signal.aborted) throw Error('Used catalogue hold')
    source.throwIfAborted()
    request.throwIfAborted()
    publication = key
    attempt = request
    owner = source
    source.addEventListener('abort', dispose, { once: true })
    request.addEventListener('abort', dispose, { once: true })
    const end = performance.now() + 12000
    const timer = setTimeout(dispose, 12000)
    const signal = lifetime.signal
    try {
      const fn = await checkModule(signal)
      signal.throwIfAborted()
      if (performance.now() >= end) throw Error('Late catalogue module')
      const blob = await download(signal)
      signal.throwIfAborted()
      if (performance.now() >= end) throw Error('Late catalogue data')
      decode = fn
      image = blob
    } catch (error) {
      dispose()
      throw error
    } finally {
      clearTimeout(timer)
    }
  }
  function seal(key: object, request: AbortSignal, source: AbortSignal) {
    if (
      sealed ||
      publication !== key ||
      attempt !== request ||
      owner !== source ||
      source.aborted ||
      request.aborted ||
      !image ||
      !decode
    )
      throw Error('Stale catalogue hold')
    sealed = true
    source.removeEventListener('abort', dispose)
  }
  function claim(key: object): Reader {
    if (!sealed || key !== publication || !owner?.aborted || !image || !decode)
      throw Error('Unclaimed catalogue')
    owner = publication = undefined
    return async (sun, signal) => {
      const fn = decode,
        blob = image
      if (!fn || !blob) throw Error('Expired catalogue')
      // Even a failed decode cannot fall back to the network.
      image = decode = undefined
      const check = () => {
        signal.throwIfAborted()
        lifetime.signal.throwIfAborted()
      }
      try {
        check()
        const copy = await blob.arrayBuffer()
        check()
        const index = await fn(copy, sun)
        check()
        return index
      } finally {
        dispose()
      }
    }
  }
  return Object.freeze({ prepare, seal, claim, dispose })
}
