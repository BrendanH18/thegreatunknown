import { Matrix4, Quaternion, Vector3 } from 'three/webgpu'
import type { ReturnSample } from '../return-guidance'

type Reading = Pick<ReturnSample, 'time' | 'tick'> & {
  ship: Pick<ReturnSample['ship'], 'position' | 'velocity' | 'attitude' | 'angularVelocity'>
}

// Offset in ship metres. The mount moves rigidly but the gimbal keeps the
// local horizon level, leaving space below the bells during powered descent.
export function skiffEye(s: Reading, aspect: number, side: 1 | -1 = 1) {
  if (!Number.isFinite(aspect) || aspect <= 0 || Math.abs(side) !== 1)
    throw RangeError('Invalid chase camera')
  const { ship } = s
  const q = new Quaternion().copy(ship.attitude)
  const arm = new Vector3(-21 * side, 24, -16)
    .multiplyScalar(Math.max(1, 0.77 / aspect))
    .applyQuaternion(q)
  if (arm.length() > 99) throw RangeError('Chase viewport too narrow')
  const position = arm.clone().add(ship.position)
  const velocity = new Vector3()
    .copy(ship.angularVelocity)
    .applyQuaternion(q)
    .cross(arm)
    .add(ship.velocity)
  const up = new Vector3().copy(ship.position).normalize()
  const back = arm.clone().normalize()
  const right = new Vector3().crossVectors(up, back)
  if (right.lengthSq() < 1e-8) right.set(1, 0, 0).applyQuaternion(q).cross(back)
  right.normalize()
  back.applyAxisAngle(right, -0.045)
  const rotation = new Matrix4().makeBasis(right, up.crossVectors(back, right), back)
  return {
    tick: s.tick,
    time: s.time,
    position,
    velocity,
    quaternion: new Quaternion().setFromRotationMatrix(rotation).toArray(),
    fov: 49,
    skiff: side,
  }
}
