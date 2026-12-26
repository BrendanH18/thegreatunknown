import type { Vector3 } from 'three'
import { earth, omega } from './frame'

const gas = earth.atmosphere!
const central = (r: Vector3) => r.clone().multiplyScalar(-earth.mu / r.length() ** 3)
export function field(r: Vector3, u: Vector3, m: number) {
  const gravity = central(r)
  const centrifugal = omega.clone().cross(omega.clone().cross(r)).negate()
  const coriolis = omega.clone().cross(u).multiplyScalar(-2)
  const rho = gas.density * Math.exp((earth.radius - r.length()) / gas.scaleHeight)
  const drag = u.clone().multiplyScalar((-6 * rho * u.length()) / m)
  return { gravity, centrifugal, coriolis, drag, rho, effective: gravity.clone().add(centrifugal) }
}
