import { Matrix4, Quaternion, Vector3 } from 'three/webgpu'
import { bodyRotation } from '../../../src/core/frames'
import { propagate } from '../../../src/physics/conics'

// Find the next descending crossing of the local horizontal. The visible
// crossing depends on the real ridge and the finite disc in the renderer.
export function station({ earth, sun, ground }, s) {
  if (s.phase !== 'supported' || !s.ship.landed || !s.permitted)
    throw RangeError('Sunset requires a supported landing')
  const up = new Vector3().copy(s.bodyFixedUp)
  if (!ground.dry(up.x, up.y, up.z)) throw RangeError('No dry viewpoint')
  const point = up.clone().multiplyScalar(earth.radius + ground.height(up) + 36)
  const orbit = { position: new Vector3(), velocity: new Vector3() }
  const spin = new Quaternion()
  function elevation(t) {
    propagate(earth.orbit, sun.mu + earth.mu, s.time + t, orbit)
    bodyRotation(earth, s.time + t, spin)
    return orbit.position.negate().normalize().applyQuaternion(spin.invert()).dot(up)
  }
  let lo = 0
  let above = elevation(lo) > 0
  for (; lo < 90000; lo += 600) {
    const next = elevation(lo + 600) > 0
    if (above && !next) break
    above = next
  }
  if (lo >= 90000) throw RangeError('No local sunset today')
  let hi = lo + 600
  while (hi - lo > 0.1) {
    const mid = (lo + hi) / 2
    if (elevation(mid) > 0) lo = mid
    else hi = mid
  }
  const setting = (lo + hi) / 2
  elevation(setting)
  const right = new Vector3().crossVectors(orbit.position, up).normalize()
  const forward = new Vector3().crossVectors(up, right).applyAxisAngle(right, Math.PI / 60)
  const top = new Vector3().crossVectors(right, forward)
  const q = new Quaternion().setFromRotationMatrix(
    new Matrix4().makeBasis(right, top, forward.negate()),
  )
  // Only this real epoch enters the vehicle adapter. Validate the same
  // rigid camera arm and clearance as chase, without a skiff side.
  spin.copy(s.bodyRotation)
  const position = point.clone().applyQuaternion(spin)
  const velocity = new Vector3()
    .copy(s.ship.angularVelocity)
    .applyQuaternion(s.ship.attitude)
    .cross(position.clone().sub(s.ship.position))
    .add(s.ship.velocity)
  const pose = {
    tick: s.tick,
    time: s.time,
    position,
    velocity,
    quaternion: spin.multiply(q).toArray(),
    fov: 20,
  }
  return { pose, q, point, setting }
}
