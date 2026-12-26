import { Matrix4, Quaternion, Vector3 } from 'three'
import type { Vec3 } from '../../../src/core/contracts'
import { solarSystem } from '../../../src/universe/sol'
import type { ReturnSample } from '../../flight/return-guidance'
import type { earthGround } from '../../../src/planet/ground/earth'

export { check } from '../../flight/earth-support/rig'
export type Ground = ReturnType<typeof earthGround>
export const earth = solarSystem().bodies.find((b) => b.id === 'earth')!
export const v = (p: Vec3) => new Vector3().copy(p)
const z = v(earth.pole).normalize()
const x = new Vector3(1, 0, 0).projectOnPlane(z).normalize()
export const omega = new Vector3(0, 0, earth.spinRate)
const basis = (a: Vec3, b: Vec3, c: Vec3) =>
  new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(v(a), v(b), v(c))).normalize()

// Independent ecliptic equator construction. Use the accepted absolute TDB
// rather than summing durations or treating the pole as ecliptic north.
export function rotation(time: number) {
  const i = x.clone().applyAxisAngle(z, earth.primeMeridian + time * earth.spinRate)
  return basis(i, z.clone().cross(i), z)
}
export function fixed(s: ReturnSample) {
  const q = rotation(s.time).invert(),
    ship = s.ship
  const position = v(ship.position).applyQuaternion(q)
  const velocity = v(ship.velocity).applyQuaternion(q).sub(omega.clone().cross(position))
  const attitude = q.clone().multiply(new Quaternion().copy(ship.attitude))
  const spin = v(ship.angularVelocity).applyQuaternion(attitude).sub(omega)
  return { position, velocity, attitude, spin }
}
