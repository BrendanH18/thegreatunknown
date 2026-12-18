import type { Vec3 } from '../core/contracts'

// Small allocating helpers for course planning. Never use these inside an
// integration stage or a render callback. The flight solver stays scalar.
type Coordinates = Readonly<Vec3>

export const vec = (x = 0, y = 0, z = 0): Vec3 => ({ x, y, z })
export const add = (a: Coordinates, b: Coordinates, scale = 1): Vec3 =>
  vec(a.x + scale * b.x, a.y + scale * b.y, a.z + scale * b.z)
export const sub = (a: Coordinates, b: Coordinates): Vec3 => add(a, b, -1)
export const times = (a: Coordinates, scale: number): Vec3 =>
  vec(a.x * scale, a.y * scale, a.z * scale)
export const inner = (a: Coordinates, b: Coordinates) => a.x * b.x + a.y * b.y + a.z * b.z
export const norm = (a: Coordinates) => Math.sqrt(inner(a, a))
export const cross = (a: Coordinates, b: Coordinates): Vec3 =>
  vec(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x)

export function unit(a: Coordinates): Vec3 {
  const length = norm(a)
  if (!(length > 0 && Number.isFinite(length))) throw new RangeError('Undefined direction')
  return times(a, 1 / length)
}

/** Unit component of a perpendicular to the unit vector axis. */
export function across(a: Coordinates, axis: Coordinates): Vec3 {
  return unit(add(a, axis, -inner(a, axis)))
}

/** Some unit vector perpendicular to the unit vector axis. */
export function aside(axis: Coordinates): Vec3 {
  return across(Math.abs(axis.z) < 0.9 ? vec(0, 0, 1) : vec(1), axis)
}
