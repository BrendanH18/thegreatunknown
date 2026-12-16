const size = 129635
const expected = 'afcbfce0b009943bb79b9f2cdd907c0dbb53e9957a9697c2f1e7831fde3e5ce8'

export class TerrainError extends Error {
  readonly timedOut: boolean
  constructor(timedOut: boolean, cause: unknown) {
    super(timedOut ? 'Terrain timed out' : 'Terrain unavailable', { cause })
    this.timedOut = timedOut
  }
}

// Cover headers and EOF, including a stalled final read. The absolute check
// also rejects a late completion dispatched ahead of the timer task.
async function download(parent: AbortSignal) {
  parent.throwIfAborted()
  const end = performance.now() + 25000
  const deadline = new AbortController()
  const signal = AbortSignal.any([parent, deadline.signal])
  const expired = () => deadline.abort(new DOMException('Terrain timed out', 'TimeoutError'))
  const timer = setTimeout(expired, 25000)
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined
  let rejectStop: (reason: unknown) => void
  const stopped = new Promise<never>((_, reject) => {
    rejectStop = reject
  })
  function stop() {
    rejectStop(signal.reason)
    void reader?.cancel(signal.reason).catch(() => {})
  }
  signal.addEventListener('abort', stop, { once: true })
  function check() {
    if (performance.now() >= end) expired()
    signal.throwIfAborted()
  }
  async function read() {
    const response = await fetch('/approach.bin', { signal, credentials: 'omit' })
    if (signal.aborted || performance.now() >= end || !response.ok || !response.body) {
      void response.body?.cancel().catch(() => {})
      check()
      throw Error('Terrain unavailable')
    }
    reader = response.body.getReader()
    const data = new Uint8Array(size)
    let offset = 0
    for (;;) {
      const chunk = await reader.read()
      check()
      if (chunk.done) break
      if (chunk.value.byteLength > size - offset) throw Error('Terrain too large')
      data.set(chunk.value, offset)
      offset += chunk.value.byteLength
    }
    if (offset !== size) throw Error('Truncated terrain')
    return data
  }
  try {
    return await Promise.race([read(), stopped])
  } catch (error) {
    parent.throwIfAborted()
    throw new TerrainError(deadline.signal.aborted || performance.now() >= end, error)
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', stop)
    void reader?.cancel().catch(() => {})
    reader?.releaseLock()
  }
}

// The lease outlives source withdrawal. A reader is local to one request.
// An abort after headers must still error a body that has not been read.
function response(blob: Blob, signal: AbortSignal) {
  signal.throwIfAborted()
  const reader = blob.stream().getReader()
  let end: (reason?: unknown) => void
  const stream = new ReadableStream<Uint8Array>(
    {
      start(controller) {
        const abort = () => {
          controller.error(signal.reason)
          end(signal.reason)
        }
        end = (reason) => {
          signal.removeEventListener('abort', abort)
          void reader.cancel(reason).catch(() => {})
          reader.releaseLock()
        }
        signal.addEventListener('abort', abort, { once: true })
      },
      async pull(controller) {
        try {
          const part = await reader.read()
          if (signal.aborted) return
          if (part.done) {
            controller.close()
            end()
          } else controller.enqueue(part.value)
        } catch (error) {
          if (!signal.aborted) end(error)
          throw error
        }
      },
      cancel(reason) {
        end(reason)
      },
    },
    { highWaterMark: 0 },
  )
  return new Response(stream, { headers: { 'content-length': String(blob.size) } })
}

// Created once inside connect. No mask setter, lookup by digest, or shared
// response. A cancelled attempt must start over even on the same orbit.
export function coast() {
  const life = new AbortController()
  let used = false
  let held: object | undefined
  let content: Blob | undefined
  let cancellation: AbortSignal | undefined

  function dispose() {
    cancellation?.removeEventListener('abort', dispose)
    cancellation = undefined
    held = content = undefined
    life.abort()
  }
  async function prepare(publication: object, attempt: AbortSignal, owner: AbortSignal) {
    if (used || life.signal.aborted) throw Error('Spent terrain attempt')
    used = true
    const signal = AbortSignal.any([attempt, owner, life.signal])
    const compressed = await download(signal)
    signal.throwIfAborted()
    const digest = Array.from(
      new Uint8Array(await crypto.subtle.digest('SHA-256', compressed)),
      (n) => n.toString(16).padStart(2, '0'),
    ).join('')
    signal.throwIfAborted()
    if (digest !== expected) throw new TerrainError(false, 'Changed terrain mask')
    cancellation = attempt
    cancellation.addEventListener('abort', dispose, { once: true })
    held = publication
    content = new Blob([compressed])
    return content.stream().pipeThrough(new DecompressionStream('gzip'))
  }
  async function load(request: AbortSignal) {
    const signal = AbortSignal.any([request, life.signal])
    signal.throwIfAborted()
    if (!content || held) throw Error('Inactive coast')
    return response(content, signal)
  }
  function claim(publication: object) {
    if (!content || !held || publication !== held) throw Error('Wrong terrain claim')
    held = undefined
    return load
  }
  return Object.freeze({ prepare, claim, dispose })
}
