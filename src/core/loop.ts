import type { Loop, LoopCallbacks } from './contracts'

const hz = 60
const maxSteps = 8

/** tick can also drive a loop manually, without starting the browser scheduler. */
export function createLoop(callbacks: LoopCallbacks): Loop {
  const stats = { running: false, steps: 0, realSeconds: 0, alpha: 0, droppedSeconds: 0 }
  let disposed = false
  let ticking = false
  let request: number | null = null
  let generation = 0
  let origin: number | undefined
  const clock = { previous: 0, accounted: 0, dropped: 0 }

  function reset() {
    generation++
    if (request !== null) cancelAnimationFrame(request)
    request = null
    origin = undefined
    clock.accounted = 0
    stats.steps = stats.realSeconds = stats.alpha = 0
  }

  function stop() {
    if (stats.running) document.removeEventListener('visibilitychange', reschedule)
    stats.running = false
    reset()
  }

  function tick(nowMs: number) {
    if (disposed || (stats.running && document.hidden)) return
    if (ticking) throw new Error('Recursive tick')
    const first = origin === undefined
    if (!Number.isFinite(nowMs) || (!first && nowMs < clock.previous)) {
      throw new RangeError('Expected finite monotonic milliseconds')
    }

    // Count boundaries from a fixed baseline rather than accumulating rounded
    // frame deltas. Snap only within timestamp rounding error at a boundary.
    const start = origin ?? nowMs
    const elapsed = ((nowMs - start) * hz) / 1000
    const nearest = Math.round(elapsed)
    if (!Number.isSafeInteger(nearest)) throw new RangeError('Clock interval too large')
    const tolerance = (2 * Number.EPSILON * Math.max(Math.abs(start), Math.abs(nowMs)) * hz) / 1000
    const ticks = Math.abs(nearest - elapsed) <= tolerance ? nearest : elapsed
    const whole = Math.floor(ticks)
    const due = whole - clock.accounted
    const steps = Math.min(maxSteps, due)
    clock.dropped += due - steps
    stats.droppedSeconds = clock.dropped / hz
    stats.steps = 0
    stats.alpha = ticks - whole
    stats.realSeconds = first ? 0 : (nowMs - clock.previous) / 1000
    origin ??= nowMs
    clock.previous = nowMs
    clock.accounted = whole
    deliver(steps)
  }

  function deliver(steps: number) {
    const run = generation
    ticking = true
    try {
      for (let i = 0; i < steps; i++) {
        callbacks.step(1 / hz)
        if (run !== generation) return
        stats.steps++
      }
      callbacks.render(stats.alpha, stats.realSeconds)
    } catch (error) {
      stop()
      throw error
    } finally {
      ticking = false
    }
  }

  function reschedule() {
    reset()
    if (document.hidden) return
    // One callback per visible run. A stale callback cannot replace a newer
    // request, even if a step or render calls stop and start synchronously.
    const run = generation
    function frame(nowMs: number) {
      if (run !== generation) return
      request = null
      try {
        tick(nowMs)
        if (run === generation) request = requestAnimationFrame(frame)
      } catch (error) {
        if (run === generation) stop()
        throw error
      }
    }
    try {
      request = requestAnimationFrame(frame)
    } catch (error) {
      stop()
      throw error
    }
  }

  return {
    start() {
      if (disposed || stats.running) return
      document.addEventListener('visibilitychange', reschedule)
      stats.running = true
      reschedule()
    },
    stop,
    tick,
    stats: () => stats,
    dispose() {
      disposed = true
      stop()
    },
  }
}
