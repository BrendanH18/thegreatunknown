import { bodyRotation } from '../core'
import type { Body, GravitySource, State, Surface } from '../core/contracts'
import { rotate } from '../ship/attitude'
import { switchFrame } from './ephemeris'
import { dot, empty, length } from './integration'

export function snapshot() {
  return { distance: 0, speed: 0, radial: 0, clearance: 0, uncertainty: 0, relief: 0 }
}

export type Snapshot = ReturnType<typeof snapshot>

// Keep force order unchanged. For overlapping SOIs the smallest containing
// sphere wins, then the stable, case-sensitive body ID (also for siblings).
export function createGuards(sources: readonly GravitySource[]) {
  const byId = new Map(sources.map((source) => [source.body.id, source]))
  return sources
    .map((source) => {
      let acceleration = 0
      let b = source.body
      while (b.orbit) {
        const parent = byId.get(b.parentId!)!.body
        acceleration += (b.mu + parent.mu) / b.orbit.periapsis ** 2
        b = parent
      }
      return { source, acceleration, left: snapshot(), right: snapshot() }
    })
    .sort((a, b) => {
      if (a === b) return 0
      return a.source.soi - b.source.soi || (a.source.body.id < b.source.body.id ? -1 : 1)
    })
}
type Guard = ReturnType<typeof createGuards>[number]

/** Limit travel and curvature for each guard, given the ship's acceleration. */
export function limitMotion(
  limit: number,
  guards: readonly Guard[],
  primary: Guard,
  acceleration: number,
) {
  for (let i = 0; i < guards.length; i++) {
    const g = guards[i]!
    const d = g.left.distance
    const a = acceleration + (primary === g ? 0 : primary.acceleration + g.acceleration)
    limit = Math.min(limit, (0.35 * d) / Math.max(g.left.speed, Math.sqrt(d * a)))
    // Sample changing body-fixed relief even at constant centre range.
    if (d < 2 * g.source.body.radius) {
      limit = Math.min(limit, 0.1 / Math.abs(g.source.body.spinRate))
      if (g.left.clearance < 0.02 * d) limit = Math.min(limit, (0.05 * d) / g.left.speed)
    }
  }
  return limit
}

// Flight, batch prediction and incremental prediction must classify the
// same state identically, including a clock restamp after an SOI switch.
export function createEncounterReader(surface: Surface & { reliefBound?(body: Body): number }) {
  const relative = empty()
  const direction = empty().position
  const q = { x: 0, y: 0, z: 0, w: 1 }
  return function read(
    from: GravitySource,
    source: GravitySource,
    state: State,
    time: number,
    out: Snapshot,
  ) {
    const { body, frame } = source
    switchFrame(state, from.frame, frame, relative)
    const { position: p, velocity: v } = relative
    const d = length(p)
    out.distance = d
    out.speed = length(v)
    out.radial = dot(p, v)
    if (!(d > 0 && Number.isFinite(d + out.speed))) throw new RangeError('Invalid relative state')
    // After a switch the root stamps the compensated time, which can differ
    // by one ulp from the trial epoch. Bound the displacement of this body's
    // origin relative to the primary, plus cancellation in parent coordinates.
    if (source !== from) {
      const x = v.x - state.velocity.x
      const y = v.y - state.velocity.y
      const z = v.z - state.velocity.z
      const speed = Math.sqrt(x * x + y * y + z * z)
      out.uncertainty = Number.EPSILON * (8 * length(state.position) + 2 * Math.abs(time) * speed)
    } else out.uncertainty = 0
    // A distant guard only needs a lower bound on clearance. Switch to
    // actual heights a little before the envelope to avoid tiny strides
    // on a grazing passage over the (usually very loose) upper bound.
    // Unbounded providers still get the full body-fixed query.
    const relief = surface.reliefBound?.(body)
    out.relief = relief ?? NaN
    if (relief !== undefined) {
      const minimum = d - body.radius - relief
      if (relief === 0 || minimum > relief / 4) {
        out.clearance = minimum
        return
      }
    }
    // Inverse of W1's unit body-to-parent quaternion, applied to the ray.
    bodyRotation(body, time, q)
    rotate(q, p, direction, -1)
    direction.x /= d
    direction.y /= d
    direction.z /= d
    const radius = body.radius + surface.height(body, direction)
    if (!(radius > 0 && Number.isFinite(radius))) throw new RangeError('Invalid surface')
    out.clearance = d - radius
  }
}

// Even a circular arc can hit and leave a ridge between clear endpoints.
// Skip arcs outside a known terrain envelope. Otherwise include both rotation
// and translational motion when sampling in chronological order.
export function terrainSpeed(body: Body, left: Snapshot, right: Snapshot, reach: number) {
  if (left.relief === 0 || left.distance - body.radius - left.relief > reach) return 0
  return Math.max(left.speed, right.speed) + body.radius * Math.abs(body.spinRate)
}

// Reduce spacing with clearance down to ~4 m on a planet (proportionally
// less on small moons), then bisect the first hit as usual. This samples
// relief, not a guarantee against arbitrarily thin tangencies.
export function terrainStride(s: Snapshot, speed: number) {
  return Math.max(s.clearance / 2, (s.relief || 16384) / 4096) / speed
}

export function inside(s: Snapshot, radius: number, tangentInside = false, extra = 0) {
  const tolerance = 8 * Number.EPSILON * radius + extra
  if (Math.abs(s.distance - radius) > tolerance) return s.distance < radius
  if (Math.abs(s.radial) <= 32 * Number.EPSILON * s.distance * s.speed) return tangentInside
  return s.radial < 0
}

export function owns(s: Snapshot, soi: number, current: boolean) {
  // Only widen the receding side. Never promote an inbound ship early
  // into a frame where it would immediately be outside the SOI.
  return inside(s, soi, current, s.radial > 0 ? s.uncertainty : 0)
}
