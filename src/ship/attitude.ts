import type { Borrowed, Quaternion, Ship, Vec3 } from '../core/contracts'

export function copyAttitude(out: Quaternion, v: Readonly<Quaternion>) {
  out.x = v.x
  out.y = v.y
  out.z = v.z
  out.w = v.w
}

/** Unit quaternion sandwich, with sign -1 for parent to body. Allows aliasing. */
export function rotate(q: Quaternion, v: Vec3, out: Vec3, sign = 1) {
  const { x, y, z } = v
  const i = 2 * (q.y * z - q.z * y)
  const j = 2 * (q.z * x - q.x * z)
  const k = 2 * (q.x * y - q.y * x)
  out.x = x + sign * q.w * i + q.y * k - q.z * j
  out.y = y + sign * q.w * j + q.z * i - q.x * k
  out.z = z + sign * q.w * k + q.x * j - q.y * i
}

/** Desired body rate. Steering has no roll reference. Missing cues disengage it. */
export function guidance(
  ship: Borrowed<Ship>,
  attitude: Quaternion,
  target: Vec3,
  goal: Vec3,
): boolean {
  const { hold } = ship
  goal.x = goal.y = goal.z = 0
  if (hold === 'damp') return true
  if (hold !== 'target' && hold !== 'prograde' && hold !== 'retrograde') return false

  const v = hold === 'target' ? target : ship.velocity
  const length = Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z)
  if (!Number.isFinite(length) || length === 0) return false
  const divisor = hold === 'retrograde' ? -length : length
  goal.x = v.x / divisor
  goal.y = v.y / divisor
  goal.z = v.z / divisor
  rotate(attitude, goal, goal, -1)

  // (-Z) cross desired. At the antipode either turn works, choose +pitch.
  const { x, y, z } = goal
  const sine = Math.sqrt(x * x + y * y)
  const angle = Math.atan2(sine, -z)
  if (angle < 1e-9) {
    goal.x = goal.y = goal.z = 0
    return true
  }
  const speed = Math.min(angle, 0.3)
  goal.x = sine < 1e-12 ? speed : (y / sine) * speed
  goal.y = sine < 1e-12 ? 0 : (-x / sine) * speed
  goal.z = 0
  return true
}

// Right multiply by the exponential of a body rotation vector.
function turn(q: Quaternion, x: number, y: number, z: number) {
  const angle = Math.sqrt(x * x + y * y + z * z)
  if (angle === 0) return
  if (!Number.isFinite(angle)) throw new RangeError('Rotation overflow')
  const s = Math.sin(angle / 2) / angle
  const c = Math.cos(angle / 2)
  const { x: i, y: j, z: k, w } = q
  q.x = i * c + s * (w * x + j * z - k * y)
  q.y = j * c + s * (w * y + k * x - i * z)
  q.z = k * c + s * (w * z + i * y - j * x)
  q.w = w * c - s * (i * x + j * y + k * z)
}

/** Spherical inertia gives linear body rates under constant body torque. */
export function integrate(q: Quaternion, w: Vec3, a: Vec3, seconds: number) {
  const cx = w.y * a.z - w.z * a.y
  const cy = w.z * a.x - w.x * a.z
  const cz = w.x * a.y - w.y * a.x
  // Fourth-order Magnus for noncommuting rotations. One exponential is
  // exact for collinear rates, including an arbitrarily long free spin.
  const steps = cx || cy || cz ? Math.ceil(seconds * 60) : 1
  if (steps > 100_000) throw new RangeError('Powered interval exceeds maximum warp tick')
  const h = seconds / steps
  const correction = (h * h * h) / 12
  for (let i = 0; i < steps; i++) {
    const mid = (i + 0.5) * h
    turn(
      q,
      (w.x + a.x * mid) * h + cx * correction,
      (w.y + a.y * mid) * h + cy * correction,
      (w.z + a.z * mid) * h + cz * correction,
    )
  }
  w.x += a.x * seconds
  w.y += a.y * seconds
  w.z += a.z * seconds
}

export function normalize(q: Quaternion) {
  const length = Math.sqrt(q.x * q.x + q.y * q.y + q.z * q.z + q.w * q.w)
  if (!Number.isFinite(length) || length === 0) throw new RangeError('Invalid attitude')
  q.x /= length
  q.y /= length
  q.z /= length
  q.w /= length
}
