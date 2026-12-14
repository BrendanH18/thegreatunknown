import { createAssets, type Lease } from './assets.ts'
import { limits, type createResidency, type Reservation } from './residency.ts'
import { positive, validateResource, type Resource } from './resource.ts'

/** One immutable allocation token per variant. The decoder supplies a
 * contiguous transfer plan. All device operations are synchronous. */
interface Operations<D extends { readonly byteLength: number }, T extends object> {
  decode(key: Resource, signal: AbortSignal): Promise<D>
  discard(data: D): void
  allocate(key: Resource): T
  upload(texture: T, data: D, offset: number, bytes: number): boolean
  destroy(texture: T): void
}

interface Resident<T> {
  key: Resource
  texture: T
  ticket: Reservation
}

interface Job<D, T> {
  key: Resource
  signal: AbortSignal
  resolve(value: Resident<T>): void
  reject(error: unknown): void
  abort(): void
  ticket?: Reservation
  data?: D
  texture?: T
  size: number
  offset: number
  writing: boolean
}

interface Request {
  key: Resource
  visible: boolean
  controller: AbortController
  done: Promise<void>
}

function cancelled() {
  return new DOMException('Texture superseded', 'AbortError')
}

/** Capacity bounds distinct slots, including prefetch and duplicate waiters.
 * Each slot has at most one active lease and one incoming request. */
export function createStreams<D extends { readonly byteLength: number }, T extends object>(
  ledger: ReturnType<typeof createResidency>,
  capacity: number,
  concurrency: number,
  ops: Operations<D, T>,
) {
  positive(capacity)
  positive(concurrency)
  const current = new Map<string, Lease<Resident<T>>>()
  const pending = new Map<string, Request>()
  const jobs = new Set<Job<D, T>>()
  let disposed = false
  let flushing = false
  let scheduled = false
  const counts = {
    loading: 0,
    decodedBytes: 0,
    peakDecodedBytes: 0,
    submittedBytes: 0,
    cleanupErrors: 0,
    cancelled: 0,
  }

  function cleanup<V>(fn: (value: V) => void, value: V) {
    try {
      fn.call(ops, value)
    } catch {
      counts.cleanupErrors++
    }
  }

  function discard(job: Job<D, T>) {
    job.signal.removeEventListener('abort', job.abort)
    if (job.data) {
      counts.decodedBytes -= job.size
      cleanup(ops.discard, job.data)
      delete job.data
    }
  }

  function fail(job: Job<D, T>, error: unknown) {
    if (!jobs.delete(job)) return
    job.reject(error)
    if (job.texture) cleanup(ops.destroy, job.texture)
    job.ticket?.release()
    discard(job)
  }

  // C401 coalesces callers across both decode and upload. The ticket moves
  // into the leased object only when the complete transfer has succeeded.
  const assets = createAssets<Resource, Resident<T>>(
    // Active, incoming and a cancelled promise still settling. The latter
    // holds no queued work. Decoder concurrency is enforced independently.
    capacity * 3,
    (key, signal) =>
      new Promise((resolve, reject) => {
        const job: Job<D, T> = {
          key,
          signal,
          resolve,
          reject,
          size: 0,
          offset: 0,
          writing: false,
          abort() {
            // Never destroy a texture from inside its own driver callback.
            if (!job.writing) fail(job, cancelled())
          },
        }
        jobs.add(job)
        signal.addEventListener('abort', job.abort, { once: true })
        schedule()
      }),
    ({ texture, ticket }) => {
      cleanup(ops.destroy, texture)
      ticket.release()
    },
  )

  // FIFO within each class. Recompute on selection so removing the last
  // visible waiter also demotes a shared prefetch.
  function next(upload: boolean) {
    let first: Job<D, T> | undefined
    for (const job of jobs) {
      if (upload ? !job.data : job.ticket) continue
      first ??= job
      for (const request of pending.values()) {
        if (request.key === job.key && request.visible) return job
      }
    }
    return first
  }

  async function decode(job: Job<D, T>) {
    counts.loading++
    try {
      const data = await ops.decode(job.key, job.signal)
      if (data == null) throw new TypeError('Missing decoded texture')
      if (job.signal.aborted) return cleanup(ops.discard, data)
      job.data = data
      job.size = positive(data.byteLength)
      counts.decodedBytes += job.size
      counts.peakDecodedBytes = Math.max(counts.peakDecodedBytes, counts.decodedBytes)
      if (job.size > job.key.bytes) throw new RangeError('Oversized texture')
    } catch (error) {
      fail(job, error)
    } finally {
      // An ignored abort continues to occupy a decoder until it settles.
      counts.loading--
      schedule()
    }
  }

  function schedule() {
    if (scheduled || disposed) return
    scheduled = true
    queueMicrotask(() => {
      scheduled = false
      while (counts.loading < concurrency) {
        const job = next(false)
        if (!job) return
        const ticket = ledger.reserve([job.key])
        if (!ticket) fail(job, new RangeError('Texture budget exceeded'))
        else {
          job.ticket = ticket
          void decode(job)
        }
      }
    })
  }

  function write(job: Job<D, T>, bytes: number) {
    const ticket = job.ticket!
    job.writing = true
    try {
      job.texture ??= ops.allocate(job.key)
      if (job.texture == null) throw new TypeError('Missing texture')
      if (job.signal.aborted) throw cancelled()
      if (!ticket.upload(job.key, bytes)) throw new Error('Transfer refused')
      counts.submittedBytes += bytes
      if (ops.upload(job.texture, job.data!, job.offset, bytes) !== true)
        throw new Error('Upload failed')
      if (job.signal.aborted) throw cancelled()
      job.offset += bytes
      if (job.offset === job.size) {
        if (!ticket.commit()) throw new Error('Reservation revoked')
        jobs.delete(job)
        job.resolve({ key: job.key, texture: job.texture, ticket })
        discard(job)
      }
    } catch (error) {
      fail(job, error)
    } finally {
      job.writing = false
    }
  }

  function flush() {
    if (flushing || disposed || !jobs.size) return
    flushing = true
    try {
      for (;;) {
        const job = next(true)
        if (!job) return
        const { frameUpload, preset } = ledger.stats()
        const left = limits[preset].upload - frameUpload
        if (!left) return
        write(job, Math.min(job.size - job.offset, left))
      }
    } finally {
      flushing = false
    }
  }

  async function promote(slot: string, key: Resource, signal: AbortSignal) {
    // Batch camera edits so only the last request reaches the loader.
    await Promise.resolve()
    try {
      if (signal.aborted) throw cancelled()
      const lease = await assets.acquire(key, signal)
      if (signal.aborted || ledger.stats().disposed) {
        lease.release()
        throw cancelled()
      }
      const old = current.get(slot)
      current.set(slot, lease)
      pending.delete(slot)
      old?.release()
    } finally {
      if (pending.get(slot)?.controller.signal === signal) pending.delete(slot)
    }
  }

  function abort(previous: Request | undefined) {
    if (!previous) return
    counts.cancelled++
    previous.controller.abort()
  }

  function cancel(slot: string) {
    const previous = pending.get(slot)
    pending.delete(slot)
    abort(previous)
  }

  function request(slot: string, key: Resource, visible = true): Promise<void> {
    if (disposed) return Promise.reject(cancelled())
    const previous = pending.get(slot)
    if (previous?.key === key) {
      previous.visible = visible
      return previous.done
    }
    pending.delete(slot)
    try {
      validateResource(key)
      if (key.kind !== 'texture') throw new TypeError('Expected texture token')
      if (current.get(slot)?.value.key === key) return Promise.resolve()
      if (!current.has(slot)) {
        let used = current.size
        for (const name of pending.keys()) if (!current.has(name)) used++
        if (used >= capacity) throw new RangeError('Stream capacity exceeded')
      }
      const controller = new AbortController()
      const done = promote(slot, key, controller.signal)
      pending.set(slot, { key, visible, controller, done })
      return done
    } catch (error) {
      return Promise.reject(error)
    } finally {
      // Abort handlers can themselves replace this request.
      abort(previous)
    }
  }

  return {
    request,
    flush,
    cancel,
    get: (slot: string) => current.get(slot)?.value.texture,
    release(slot: string) {
      const lease = current.get(slot)
      current.delete(slot)
      cancel(slot)
      lease?.release()
    },
    stats: () => ({
      ...assets.stats(),
      ...counts,
      pending: pending.size,
      active: current.size,
      jobs: jobs.size,
    }),
    dispose() {
      if (disposed) return
      disposed = true
      for (const slot of pending.keys()) cancel(slot)
      current.clear()
      assets.dispose()
    },
  }
}
