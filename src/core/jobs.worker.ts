import type { Job, JobHandler } from './contracts'

/** Install once in a dedicated module worker. Only the handler publishes ready. */
export function serveJobs(handler: JobHandler): void {
  const scope = self as DedicatedWorkerGlobalScope
  scope.onmessageerror = () => {
    throw new Error('Unreadable job request')
  }
  scope.onmessage = ({ data: job }: MessageEvent<Job>) => {
    const { id, shared } = job
    try {
      const result = handler(job)
      if (!(result instanceof Float64Array)) throw new TypeError('Expected Float64Array')
      if (shared) {
        if (
          result.buffer !== shared ||
          result.byteOffset !== 8 ||
          Atomics.load(new Int32Array(shared, 0, 1), 0) !== 1
        ) {
          throw new Error('Expected published shared payload')
        }
        scope.postMessage({ id, result })
      } else {
        if (!(result.buffer instanceof ArrayBuffer) || result.buffer === job.params.buffer) {
          throw new Error('Expected a fresh private result')
        }
        scope.postMessage({ id, result }, [result.buffer])
      }
    } catch (error) {
      scope.postMessage({ id, error: error instanceof Error ? error.message : String(error) })
    }
  }
}
