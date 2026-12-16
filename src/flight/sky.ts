import { relativeState } from '../core'
import type { Flight, Random, Star, Vec3, Voyage } from '../core/contracts'

// W2 applies continuous parallax in eye coordinates. Only the selection of
// catalogue and generated stars needs a new request after a large transit.
const step = 0.05 * 9460730472580800

export function flightSky(voyage: Pick<Voyage, 'sample'>, random: Random) {
  let batch: readonly Star[] = []
  let current: Vec3 | undefined
  let pending: AbortController | undefined
  let retryAt = 0
  let failures = 0
  let consecutive = 0
  let generation = 0
  let dirty = false
  let disposed = false
  let lastTime = -Infinity
  const position = { x: 0, y: 0, z: 0 }
  const state = { position, velocity: { x: 0, y: 0, z: 0 } }

  async function request(point: Vec3, primary: string) {
    const controller = new AbortController()
    pending = controller
    // A dense field can take thousands of small jobs on a busy worker.
    // Allow a slow first sample to finish instead of restarting its LRU.
    const timeout = setTimeout(() => controller.abort(), 90_000)
    try {
      const result = await voyage.sample(point, primary, controller.signal)
      controller.signal.throwIfAborted()
      if (result.length > 16384) throw new RangeError('Stellar sample too large')
      current = point
      if (result !== batch) {
        batch = result
        dirty = true
        generation++
      }
      consecutive = 0
    } catch {
      if (disposed) return
      failures++
      retryAt = performance.now() + Math.min(30000, 2000 * 2 ** Math.min(4, consecutive++))
      lastTime = -Infinity
    } finally {
      clearTimeout(timeout)
      pending = undefined
    }
  }

  return {
    random,
    sample: () => batch,
    observe(flight: Flight) {
      if (disposed || pending || Math.abs(flight.time - lastTime) < 600) return
      if (consecutive && performance.now() < retryAt) return
      const star = flight.sources[0]
      const galaxy = star?.frame.parent
      if (!star || galaxy?.id !== 'galaxy') return
      lastTime = flight.time
      relativeState(flight.primary.frame, galaxy, state)
      const ship = flight.ship.position
      const x = position.x + ship.x
      const y = position.y + ship.y
      const z = position.z + ship.z
      if (current && (current.x - x) ** 2 + (current.y - y) ** 2 + (current.z - z) ** 2 < step ** 2)
        return
      void request({ x, y, z }, star.body.id)
    },
    changed() {
      const value = dirty
      dirty = false
      return value
    },
    stats: () => ({
      generation,
      scheduled: !!pending,
      count: batch.length,
      failures,
      retrying: !disposed && consecutive > 0,
    }),
    dispose() {
      disposed = true
      pending?.abort()
      batch = []
      dirty = false
    },
  }
}
