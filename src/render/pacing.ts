import type { Renderer } from '../core/contracts'
import { sources } from './timing/source'

// A slow driver may let the browser submit seconds of obsolete frames
// before the next draw blocks the main thread. Normally allow a frame in
// progress and one queued. When several display opportunities pass without
// any space, favour the latest state and stop queuing a second frame. A
// completion in fewer than three missed callbacks restores overlap. A
// driver that needs two intervals per frame can still fill the pipeline.
export function presentationQueue(renderer: Renderer) {
  const source = sources.get(renderer)
  if (!source) return
  const gl = renderer.backend === 'webgl2' ? source.backend.gl : undefined
  const { device } = source.backend
  const queue = renderer.backend === 'webgpu' ? device?.queue : undefined
  if (!gl?.fenceSync && !queue?.onSubmittedWorkDone) return
  const fences: WebGLSync[] = []
  let recorded = source.draws()
  let pending = 0
  let deferred = 0
  let consecutive = 0
  let limit = 2
  let enabled = true

  function dispose() {
    enabled = false
    if (gl) for (const fence of fences) gl.deleteSync(fence)
    fences.length = pending = 0
  }

  function complete() {
    if (enabled) pending--
  }

  return {
    ready() {
      if (!enabled || !source.live()) return true
      if (gl) {
        while (fences.length) {
          const result = gl.clientWaitSync(fences[0]!, 0, 0)
          if (result === gl.TIMEOUT_EXPIRED) break
          if (result === gl.WAIT_FAILED) {
            dispose()
            return true
          }
          gl.deleteSync(fences.shift()!)
          pending--
        }
      }
      if (pending < limit) {
        if (consecutive < 3) limit = 2
        consecutive = 0
        return true
      }
      if (++consecutive >= 3) limit = 1
      deferred++
      return false
    },
    submitted() {
      if (!enabled || !source.live()) return
      // A staged upload or a refused surface can return from draw()
      // without submitting a frame. It must not occupy a queue slot.
      const drawn = source.draws()
      if (drawn === recorded) return
      recorded = drawn
      if (queue) {
        try {
          void queue.onSubmittedWorkDone().then(complete, dispose)
        } catch {
          return dispose()
        }
      } else if (gl) {
        const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
        if (!fence) return dispose()
        fences.push(fence)
        gl.flush()
      }
      pending++
    },
    stats: () => ({ enabled, pending, deferred, limit }),
    dispose,
  }
}
