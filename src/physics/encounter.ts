import { bodyRotation } from '../core'
import type { GravitySource, State, Surface } from '../core/contracts'
import { switchFrame } from './ephemeris'
import { dot, empty, length } from './integration'

export function snapshot() {
  return { distance: 0, speed: 0, radial: 0, clearance: 0, uncertainty: 0 }
}

export type Snapshot = ReturnType<typeof snapshot>

// Flight, batch prediction and incremental prediction must classify the
// same state identically, including a clock restamp after an SOI switch.
export function createEncounterReader(surface: Surface) {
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
    // Inverse of W1's unit body-to-parent quaternion, applied to the ray.
    bodyRotation(body, time, q)
    const { x, y, z, w } = q
    const tx = 2 * (y * p.z - z * p.y)
    const ty = 2 * (z * p.x - x * p.z)
    const tz = 2 * (x * p.y - y * p.x)
    direction.x = (p.x - w * tx + y * tz - z * ty) / d
    direction.y = (p.y - w * ty + z * tx - x * tz) / d
    direction.z = (p.z - w * tz + x * ty - y * tx) / d
    const radius = body.radius + surface.height(body, direction)
    if (!(radius > 0 && Number.isFinite(radius))) throw new RangeError('Invalid surface')
    out.clearance = d - radius
  }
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
