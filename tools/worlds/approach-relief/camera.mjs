import { Vector3, Quaternion, Matrix4 } from 'three/webgpu'
const v = () => new Vector3()

// A rigid eye 2 m along ship +Y, optionally offset along ship +X. Include angular transport. The
// independently stabilized view looks toward local east, below horizontal.
export function camera(s, { pitch = -14, lateral = 0 } = {}) {
  const attitude = new Quaternion().copy(s.ship.attitude)
  const arm = v().set(lateral, 2, 0).applyQuaternion(attitude)
  const position = v().copy(s.ship.position).add(arm)
  const velocity = v()
    .copy(s.ship.angularVelocity)
    .applyQuaternion(attitude)
    .cross(arm)
    .add(s.ship.velocity)
  const spin = new Quaternion().copy(s.bodyRotation)
  const normal = position.clone().normalize()
  const east = v().set(0, 0, 1).applyQuaternion(spin).cross(normal).normalize()
  const right = east.clone().cross(normal).normalize()
  const direction = east.applyAxisAngle(right, (pitch * Math.PI) / 180)
  const quaternion = new Quaternion().setFromRotationMatrix(
    new Matrix4().makeBasis(right, right.clone().cross(direction), direction.negate()),
  )
  return {
    time: s.time,
    tick: s.tick,
    position,
    velocity,
    quaternion: quaternion.toArray(),
    fov: 48,
  }
}
