import type { Borrowed, Burn, Ship, State, Vec3 } from '../core/contracts'

// Mirror the Explorer pilot until the propulsion model can be shared across
// the private and public entry points. Integration tests exercise all levels.
export const thrust = 240_000

function length(v: Vec3) {
  return Math.hypot(v.x, v.y, v.z)
}

function unit(v: Vec3, minimum = 0): Vec3 {
  const n = length(v)
  if (!Number.isFinite(n) || n <= minimum) throw new RangeError('Undefined burn basis')
  return { x: v.x / n, y: v.y / n, z: v.z / n }
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x }
}

/** At the node epoch, before the predicted impulse, in its dominant frame. */
export function burnVector(node: Readonly<Burn>, before: Borrowed<State>): Vec3 {
  const v = unit(before.velocity)
  // The threshold is on sin(angle between r and v). Re-orthogonalize
  // after normalizing a possibly small angular momentum.
  const normal = unit(cross(unit(before.position), v), 1e-12)
  const r = unit(cross(v, normal))
  const h = cross(r, v)
  const { prograde: p, normal: n, radial: d } = node
  const delta = {
    x: p * v.x + n * h.x + d * r.x,
    y: p * v.y + n * h.y + d * r.y,
    z: p * v.z + n * h.z + d * r.z,
  }
  const magnitude = length(delta)
  if (!Number.isFinite(node.time) || !Number.isFinite(magnitude) || magnitude === 0)
    throw new RangeError('Invalid burn')
  return delta
}

export function engineExhaust(level: number) {
  if (!Number.isInteger(level) || level < 0 || level > 3)
    throw new RangeError('Invalid engine level')
  return (450 + 15 * level) * 9.80665
}

/** Constant-thrust main-only forecast. Centre the first moment of delivered
 * delta-v, which arrives progressively faster as the ship loses mass. */
export function scheduleBurn(
  ship: Borrowed<Ship>,
  time: number,
  deltaV: number,
  exhaust: number,
  throttle: number,
  out: { ignition: number; duration: number; mainKg: number },
) {
  const mass = ship.dryMass + ship.fuel
  const x = deltaV / exhaust
  const fraction = -Math.expm1(-x)
  const scale = (mass * exhaust) / (thrust * throttle)
  // Integral of t a(t) dt divided by deltaV. Avoid cancellation near zero.
  const centroid = x < 1e-3 ? x * (1 / 2 - x * (1 / 6 - x * (1 / 24 - x / 120))) : 1 - fraction / x
  out.ignition = time - scale * centroid
  out.duration = scale * fraction
  out.mainKg = mass * fraction
  if (!(
    ship.dryMass > 0 &&
    ship.fuel >= 0 &&
    out.duration > 0 &&
    Number.isFinite(out.duration) &&
    Number.isFinite(out.ignition)
  ))
    throw new RangeError('Invalid burn schedule')
}
