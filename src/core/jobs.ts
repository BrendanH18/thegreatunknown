import type { Job, JobPool, WorkerFactory } from './contracts'

const queueLimit = 32
const abortGraceMs = 1000

interface Request {
  job: Job
  resolve(result: Float64Array): void
  reject(error: unknown): void
  cancel(): void
  release(): void
  cancelled: boolean
}

// Reserve the alignment padding, never the handler's ready word. Structured
// clones can have different JS identities while sharing the same storage.
function reserve(shared: SharedArrayBuffer) {
  if (typeof SharedArrayBuffer === 'undefined' || !(shared instanceof SharedArrayBuffer)) {
    throw new TypeError('Shared memory unavailable')
  }
  if (shared.byteLength < 8 || shared.byteLength % 8 !== 0) {
    throw new RangeError('Expected an aligned shared payload after byte 8')
  }
  const header = new Int32Array(shared, 0, 2)
  if (Atomics.compareExchange(header, 1, 0, 1) !== 0) throw new Error('Shared slot busy')
  if (Atomics.load(header, 0) !== 0) {
    Atomics.store(header, 1, 0)
    throw new Error('Shared slot needs reset')
  }
  return header
}

function payload(job: Job, result: unknown) {
  if (result instanceof Float64Array) {
    if (!job.shared && result.buffer instanceof ArrayBuffer) return result
    if (
      job.shared &&
      result.buffer instanceof SharedArrayBuffer &&
      result.byteOffset === 8 &&
      Atomics.load(new Int32Array(job.shared, 0, 1), 0) === 1
    ) {
      // Keep the caller's wrapper. postMessage clones the SAB wrapper itself.
      return new Float64Array(job.shared, 8, result.length)
    }
  }
  throw new Error('Invalid worker payload or missing ready flag')
}

/** One lazy FIFO worker per handler. Slow terrain never blocks stars. */
export function createJobs(makeWorker: WorkerFactory): JobPool {
  let disposed = false
  const counts = { completed: 0, failed: 0, cancelled: 0, overflow: 0 }

  function lane(domain: Job['domain']) {
    let worker: Worker | undefined
    let active: Request | undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    const queue: Request[] = []

    function terminate() {
      if (!worker) return
      worker.onmessage = worker.onerror = worker.onmessageerror = null
      worker.terminate()
      worker = undefined
    }

    function finish(error: unknown, result?: Float64Array) {
      if (!active) return
      const request = active
      active = undefined
      if (timer !== undefined) clearTimeout(timer)
      timer = undefined
      request.release()
      if (!request.cancelled) {
        if (result) {
          counts.completed++
          request.resolve(result)
        } else {
          counts.failed++
          request.reject(error)
        }
      }
      pump()
    }

    function fail(error: unknown) {
      terminate()
      finish(error)
    }

    function connect() {
      const source = makeWorker(domain)
      if (disposed) {
        source.terminate()
        return
      }
      worker = source
      source.onerror = (event) => {
        event.preventDefault()
        if (worker === source) fail(new Error(event.message || 'Worker failed'))
      }
      source.onmessageerror = () => {
        if (worker === source) fail(new Error('Unreadable worker message'))
      }
      source.onmessage = ({ data }) => {
        if (worker !== source || !active) return
        if (data?.id !== active.job.id) return fail(new Error('Wrong worker response ID'))
        if (typeof data.error === 'string') return finish(new Error(data.error))
        try {
          finish(null, payload(active.job, data.result))
        } catch (error) {
          fail(error)
        }
      }
    }

    function pump() {
      if (disposed || active) return
      active = queue.shift()
      if (!active) return
      try {
        const { job } = active
        if (!worker) connect()
        worker?.postMessage(job, [job.params.buffer])
      } catch (error) {
        fail(error)
      }
    }

    function submit(input: Job, signal?: AbortSignal) {
      return new Promise<Float64Array>((resolve, reject) => {
        if (disposed || signal?.aborted) throw new DOMException('Job cancelled', 'AbortError')
        if (queue.length >= queueLimit) {
          counts.overflow++
          throw new RangeError('Job queue full')
        }
        const { id, seed, key, params, shared } = input
        if (!Number.isFinite(id) || seed >>> 0 !== seed) throw new RangeError('Invalid ID or seed')
        const job = {
          id,
          seed,
          domain,
          key,
          params: new Float64Array(params),
          ...(shared === undefined ? {} : { shared }),
        }
        const header = shared === undefined ? undefined : reserve(shared)
        const request: Request = {
          job,
          resolve,
          reject,
          cancelled: false,
          cancel() {
            if (request.cancelled) return
            request.cancelled = true
            counts.cancelled++
            reject(new DOMException('Job cancelled', 'AbortError'))
            if (request !== active) {
              queue.splice(queue.indexOf(request), 1)
              request.release()
            } else if (!disposed) {
              // The handler is synchronous. Drain its reply before reusing
              // either slot, but terminate a stuck writer after a grace period.
              timer = setTimeout(() => fail(new Error('Cancelled worker stalled')), abortGraceMs)
            }
          },
          release() {
            signal?.removeEventListener('abort', request.cancel)
            if (header) Atomics.store(header, 1, 0)
          },
        }
        signal?.addEventListener('abort', request.cancel, { once: true })
        queue.push(request)
        pump()
      })
    }

    return {
      submit,
      queued: () => queue.length,
      running: () => Number(!!active),
      dispose() {
        terminate()
        active?.cancel()
        finish(null)
        while (queue.length) queue[0]!.cancel()
      },
    }
  }

  const terrain = lane('terrain')
  const stars = lane('stars')
  return {
    submit(job, signal) {
      if (job.domain !== 'terrain' && job.domain !== 'stars') {
        return Promise.reject(new TypeError('Unknown worker domain'))
      }
      return (job.domain === 'terrain' ? terrain : stars).submit(job, signal)
    },
    stats: () => ({
      ...counts,
      running: terrain.running() + stars.running(),
      queued: terrain.queued() + stars.queued(),
      disposed,
    }),
    dispose() {
      disposed = true
      terrain.dispose()
      stars.dispose()
    },
  }
}
