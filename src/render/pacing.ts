import type { Renderer } from '../core/contracts'
import { sources } from './timing/source'

// A slow driver may let the browser submit seconds of obsolete frames
// before the next draw blocks the main thread. Even a fast GPU can take
// three browser callbacks to report a fence, especially when two callbacks
// land close together. Keep room for that delay. Only favour a single
// fresh frame during a sustained backlog, and recover overlap promptly.
const depth = 3
const stalled = 4
// Four missed callbacks can be under 17 ms at 240 Hz. Only drain a
// backed-up queue for repeated waits that also cost 100 ms each.
const stalledMs = 100

export function presentationQueue(renderer: Renderer) {
  const source = sources.get(renderer)
  if (!source) return
  const gl = renderer.backend === 'webgl2' ? source.backend.gl : undefined
  const { device } = source.backend
  const queue = renderer.backend === 'webgpu' ? device?.queue : undefined
  if (!gl?.fenceSync && !queue?.onSubmittedWorkDone) return
  const fences: WebGLSync[] = []
  let recorded = source.draws()
  let opening = recorded > 0
  let pending = 0
  let deferred = 0
  let consecutive = 0
  let blockedAt = 0
  let previousStall = false
  let lastSubmission = -Infinity
  let completed = false
  let lateFrames = 0
  let limit = depth
  let enabled = true

  function dispose() {
    enabled = false
    if (gl) for (const fence of fences) gl.deleteSync(fence)
    fences.length = pending = 0
  }

  function complete() {
    if (enabled) {
      pending--
      completed = true
    }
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
          complete()
        }
      }
      const slow = consecutive >= stalled && performance.now() - blockedAt >= stalledMs
      if (previousStall && slow) limit = 1
      // WebGPU can withhold the animation callback itself while a
      // presentation is outstanding. A single callback can then arrive
      // after the entire stall threshold. Don't queue another stale view.
      if (queue && pending && performance.now() - lastSubmission >= stalledMs) limit = 1
      if (pending < limit) {
        // Paused charts can poll an empty queue without submitting work.
        // Only a real, prompt completion proves that overlap is safe again.
        // Otherwise returning to flight can enqueue three stale views just
        // ahead of the pilot's first input.
        if (completed) {
          const late = performance.now() - lastSubmission > stalledMs
          if (!slow && !late) limit = depth
          // A pilot can open Flights before we have three moving frames.
          // Count a late batch only once it drains, including menu draws.
          // Smooth flight often keeps a frame in the queue, so give prompt
          // completions credit even when another draw is already in flight.
          if (!late || !pending) lateFrames = Math.max(0, Math.min(6, lateFrames + (late ? 1 : -1)))
        }
        completed = false
        previousStall = slow
        consecutive = 0
        return true
      }
      if (consecutive++ === 0) blockedAt = performance.now()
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
      lastSubmission = performance.now()
      pending++
      // The two prepared camera views can still be in the driver. Let
      // the first visible frame catch up before queuing more behind it.
      if (opening) {
        opening = false
        limit = 1
      }
    },
    slow: () => enabled && lateFrames >= 3,
    stats: () => ({ enabled, pending, deferred, limit }),
    dispose,
  }
}
