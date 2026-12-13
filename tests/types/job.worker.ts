import type { Job } from '../../src/core/contracts'

// Compile against the worker global scope, without leaking DOM or Node globals.
declare const self: DedicatedWorkerGlobalScope
self.onmessage = ({ data }: MessageEvent<Job>) => {
  const result = new Float64Array(data.params)
  self.postMessage({ id: data.id, result }, [result.buffer])
}

// @ts-expect-error Workers must not depend on the main thread document.
type NoDocument = typeof document
export type { NoDocument }
