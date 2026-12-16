import type { Body, Ship } from '../core/contracts'
import { integrate, normalize } from '../ship/attitude'
import { length } from './integration'

const zero = { x: 0, y: 0, z: 0 }
const axes = ['x', 'y', 'z'] as const

// A single numerical interval with torque-free, constant body rate.
// Hermite dense output has affine acceleration, so both endpoint norms
// bound its entire interior. Use displacements relative to the start.
export function handoverArc(body: Body, start: Ship, end: Ship, seconds: number) {
  if (!(seconds > 0 && seconds <= 1 / 60 && start.frameId === body.id && end.frameId === body.id))
    throw RangeError('Invalid handover interval')
  const a = { ...zero },
    b = { ...zero },
    last = { ...zero }
  for (const k of axes) {
    if (start.angularVelocity[k] !== end.angularVelocity[k]) throw RangeError('Changing spin')
    const mean = (end.position[k] - start.position[k]) / seconds
    const v = start.velocity[k],
      w = end.velocity[k]
    a[k] = 3 * mean - 2 * v - w
    b[k] = v + w - 2 * mean
    last[k] = a[k] + 3 * b[k]
  }
  const linear = (2 * Math.max(length(a), length(last))) / seconds
  const speed = length(start.velocity) + linear * seconds
  const radius = length(start.position) + speed * seconds
  const omega = Math.abs(body.spinRate)
  // Frame transport of COM plus centripetal and transport terms for
  // each <9 m arm. No change of spin, control or force cutoff inside.
  const padAcceleration =
    linear +
    2 * omega * speed +
    omega ** 2 * radius +
    9 * (length(start.angularVelocity) + omega) ** 2 +
    1e-6
  if (!(padAcceleration <= 20)) throw RangeError('Uncertified acceleration')
  const out = structuredClone(start)
  function interpolate(t: number) {
    if (!(t >= 0 && t <= seconds)) throw RangeError('Outside trial')
    if (!t) return start
    const u = t / seconds
    for (const k of axes) {
      out.position[k] = start.position[k] + t * (start.velocity[k] + u * (a[k] + u * b[k]))
      out.velocity[k] = start.velocity[k] + u * (2 * a[k] + 3 * u * b[k])
    }
    Object.assign(out.attitude, start.attitude)
    Object.assign(out.angularVelocity, start.angularVelocity)
    integrate(out.attitude, out.angularVelocity, zero, t)
    normalize(out.attitude)
    return out
  }
  const q = interpolate(seconds).attitude
  const r = end.attitude
  if (!(Math.hypot(q.x - r.x, q.y - r.y, q.z - r.z, q.w - r.w) < 1e-12))
    throw RangeError('Discontinuous attitude')
  return { padAcceleration, sample: (t: number) => (t === seconds ? end : interpolate(t)) }
}
