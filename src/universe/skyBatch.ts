import type { CreateVoyage, Job, JobPool, Star } from '../core/contracts'
import { decode, skyLane, type CellJobs } from './cells'
import { checksum, width, type Reply, type Request } from './skyBatchWire'
import { capacity, stride } from './starSchema'
import { createVoyage } from './voyage'

interface Read {
  job: Job
  owner: AbortSignal
  resolve(stars: readonly Star[]): void
  reject(reason: unknown): void
}

function unpack(job: Job, rows: Float64Array) {
  return decode(job.key, rows, job.params[0]!, job.params[1]!, job.params[2]!)
}

// Reuse the existing four readWindow lanes. A microtask gathers synchronous
// misses, an in-flight reply collects refills behind it. No speculative cells.
export function skyBatches(pool: JobPool) {
  let worker: Worker | undefined
  let active: Read[] | undefined
  let waiting: Read[] = []
  let sample: AbortSignal | undefined
  let scheduled = false,
    disposed = false
  let revision = 0,
    cells = 0,
    replies = 0,
    failed = 0,
    discarded = 0,
    promoted = 0,
    stale = 0
  let bytes = 0,
    peakBytes = 0,
    peakCells = 0

  function stop() {
    if (worker) {
      worker.onmessage = worker.onerror = worker.onmessageerror = null
      worker.terminate()
      worker = undefined
    }
  }
  function unwatch() {
    sample?.removeEventListener('abort', cancel)
    sample = undefined
  }
  function drain() {
    const reads = active ? active.concat(waiting) : waiting
    if (active) stop()
    active = undefined
    waiting = []
    unwatch()
    return reads
  }
  function cancel() {
    const reads = drain()
    discarded += reads.length
    // Let all per-key abort listeners run. Only an independent atlas or
    // authority join still owns its key. Reissue it outside the stale batch.
    queueMicrotask(() => {
      for (const { job, owner, resolve, reject } of reads) {
        if (disposed || owner.aborted)
          reject(owner.reason ?? new DOMException('Sky closed', 'AbortError'))
        else {
          promoted++
          pool
            .submit(job, owner)
            .then((rows) => unpack(job, rows))
            .then(resolve, reject)
        }
      }
    })
  }
  function fail(error: unknown) {
    failed++
    for (const entry of drain()) entry.reject(error)
    stop()
  }

  function pump() {
    scheduled = false
    if (active || !waiting.length) return
    const reads = (active = waiting)
    waiting = []
    const id = ++revision
    function current() {
      if (active === reads && !sample?.aborted) return true
      stale++
      return false
    }
    try {
      const w = (worker ??= new Worker(new URL('./skyBatch.worker.ts', import.meta.url), {
        type: 'module',
      }))
      w.onerror = (event) => {
        event.preventDefault()
        if (current()) fail(new Error(event.message || 'Sky worker failed'))
      }
      w.onmessageerror = () => {
        if (current()) fail(new Error('Unreadable sky reply'))
      }
      w.onmessage = ({ data }: MessageEvent<Reply>) => {
        if (!current()) return
        try {
          if (
            data?.revision !== id ||
            !Array.isArray(data.groups) ||
            data.groups.length !== reads.length
          )
            throw new Error('Wrong sky batch')
          let size = 0
          // Validate the complete envelope and every row before settling
          // even the first read. No invalid prefix can enter the shared LRU.
          const decoded = reads.map(({ job }, index) => {
            const group = data.groups[index]!
            const rows = group.rows
            if (
              group.id !== job.id ||
              group.key !== job.key ||
              group.seed !== job.seed ||
              !(rows instanceof Float64Array) ||
              !(rows.buffer instanceof ArrayBuffer) ||
              rows.byteLength !== rows.buffer.byteLength ||
              rows.length > capacity * stride ||
              group.checksum !== checksum(rows)
            )
              throw new Error('Invalid sky group')
            size += rows.byteLength
            return unpack(job, rows)
          })
          bytes += size
          peakBytes = Math.max(peakBytes, size)
          replies++
          w.onmessage = w.onerror = w.onmessageerror = null
          active = undefined
          if (!waiting.length) unwatch()
          for (const [i, entry] of reads.entries()) entry.resolve(decoded[i]!)
          schedule()
        } catch (error) {
          fail(error)
        }
      }
      cells += reads.length
      w.postMessage({ revision: id, jobs: reads.map((r) => r.job) } satisfies Request)
    } catch (error) {
      fail(error)
    }
  }
  function schedule() {
    if (!scheduled && !active && waiting.length) {
      scheduled = true
      // A cache hit or proven empty draw can refill a lane in the same
      // turn. Give partial groups a bounded grace period without adding
      // a timer to every short tail or waiting on an unrelated atlas read.
      let remaining = 12
      function gather() {
        if (waiting.length && waiting.length < width && --remaining) queueMicrotask(gather)
        else pump()
      }
      queueMicrotask(gather)
    }
  }
  const count = () => waiting.length + (active?.length ?? 0)
  return {
    read(job: Job, owner: AbortSignal, request: AbortSignal) {
      return new Promise<readonly Star[]>((resolve, reject) => {
        request.throwIfAborted()
        owner.throwIfAborted()
        if (disposed || (sample && sample !== request) || count() >= width)
          throw new RangeError('Invalid sky window')
        if (!sample) {
          sample = request
          sample.addEventListener('abort', cancel, { once: true })
        }
        waiting.push({ job, owner, resolve, reject })
        peakCells = Math.max(peakCells, count())
        schedule()
      })
    },
    stats: () => ({
      batchSent: revision,
      batchReplies: replies,
      batchCells: cells,
      batchBytes: bytes,
      batchPeakBytes: peakBytes,
      batchPending: count(),
      batchPeakCells: peakCells,
      batchFailed: failed,
      batchDiscarded: discarded,
      batchPromoted: promoted,
      batchStale: stale,
      batchWorker: !!worker,
    }),
    dispose() {
      disposed = true
      cancel()
      stop()
    },
  }
}

/** Private factory only. Public calls and lifetime remain those of C1603. */
export const createBatchedVoyage: CreateVoyage = (mode, seed, random, pool, signal, starter) => {
  const jobs: CellJobs = {
    submit: (job, owner) => pool.submit(job, owner),
    stats: () => pool.stats(),
    dispose: () => {},
    [skyLane]: skyBatches(pool),
  }
  return createVoyage(mode, seed, random, jobs, signal, starter)
}
