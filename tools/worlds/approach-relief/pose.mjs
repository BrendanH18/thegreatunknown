import { Vector3, Quaternion } from 'three/webgpu'
import { earthRadius as R } from '../../../src/planet/ground/earth'

const v = () => new Vector3()
const vector = (a) => a && Number.isFinite(a.x) && Number.isFinite(a.y) && Number.isFinite(a.z)
const unit = (q) =>
  vector(q) &&
  Number.isFinite(q.w) &&
  Math.abs(q.x * q.x + q.y * q.y + q.z * q.z + q.w * q.w - 1) < 1e-9
function requireView(ok) {
  if (!ok) throw new RangeError('Invalid accepted Earth view')
}

// A079 keeps body identity on the ship and accepted air. A signed foot
// gap can be negative with the mass centre and both cameras above ground.
// Never reinterpret a contact permit as an airborne or armed decision.
function earthPicture(s) {
  if (!('contact' in s)) return s.bodyId === 'earth' && !s.ship.landed
  const c = s.contact
  if (
    'bodyId' in s ||
    s.air?.bodyId !== 'earth' ||
    !Number.isSafeInteger(s.generation) ||
    s.generation < 1 ||
    !Number.isSafeInteger(c?.ticks) ||
    c.ticks < 0 ||
    c.ticks > s.tick ||
    c.time !== s.time ||
    !Number.isFinite(c.stats?.padClearance) ||
    typeof s.ship.landed !== 'boolean' ||
    typeof s.permitted !== 'boolean' ||
    s.departure !== (s.phase === 'supported')
  )
    return false
  // A refused observation can retain the last accepted pose even though
  // the controller has revoked permission. It can never order a departure.
  if (s.phase === 'refused') return !s.permitted && !!s.reason
  if (s.ship.landed !== s.permitted) return false
  switch (s.phase) {
    case 'descent':
    case 'away':
      return !s.permitted
    case 'settling':
    case 'departing':
      return true
    case 'supported':
      return s.permitted
    default:
      return false
  }
}

// Earth-centric inertial SI. Recreate Sol and the terrestrial frame at
// the accepted epoch, then check the independent C2406 observation.
export function place({ frame, light, rotation, ground, eye, earth }, s, e) {
  requireView(s?.ship && Array.isArray(e?.quaternion) && e.quaternion.length === 4)
  const { ship } = s
  const q = new Quaternion().fromArray(e.quaternion)
  requireView(
    earthPicture(s) &&
      ship.frameId === 'earth' &&
      Number.isSafeInteger(s.tick) &&
      s.tick >= 0 &&
      Number.isFinite(s.time) &&
      s.tick === e.tick &&
      s.time === e.time &&
      vector(ship.position) &&
      vector(ship.velocity) &&
      unit(ship.attitude) &&
      vector(ship.angularVelocity) &&
      unit(s.bodyRotation) &&
      vector(s.bodyFixedUp) &&
      vector(s.sun) &&
      vector(s.relativeVelocity) &&
      vector(e.position) &&
      vector(e.velocity) &&
      unit(q) &&
      e.fov >= 5 &&
      e.fov <= 90 &&
      Number.isFinite(e.fov),
  )
  const { camera, primary, observer } = frame
  const relative = v()
    .copy(ship.velocity)
    .addScaledVector(v().copy(earth.pole).cross(ship.position), -earth.spinRate)
  const arm = v().subVectors(e.position, ship.position)
  const rigid = v()
    .copy(ship.angularVelocity)
    .applyQuaternion(ship.attitude)
    .cross(arm)
    .add(ship.velocity)
  requireView(
    relative.distanceTo(s.relativeVelocity) < 1e-6 &&
      arm.length() <= 100 &&
      rigid.distanceTo(e.velocity) < 1e-6,
  )
  light(s.time)
  const inverse = rotation.clone().invert()
  const shipNormal = v().copy(ship.position).normalize().applyQuaternion(inverse)
  const sun = v().copy(primary.position).negate().sub(ship.position).normalize()
  const distance = v().copy(ship.position).length()
  const clearance = s.altitude - ground.height(shipNormal)
  const normal = v().copy(e.position).normalize().applyQuaternion(inverse)
  const h = v().copy(e.position).length() - R
  const gap = h - ground.height(normal)
  requireView(
    Math.abs(1 - Math.abs(rotation.dot(new Quaternion().copy(s.bodyRotation)))) < 1e-12 &&
      shipNormal.distanceTo(s.bodyFixedUp) < 1e-9 &&
      sun.distanceTo(s.sun) < 1e-9 &&
      Math.abs(distance - R - s.altitude) < 1e-5 &&
      Math.abs(clearance - s.clearance) < 1e-5 &&
      clearance > 0 &&
      gap > 6 + camera.near &&
      h >= 0.1 &&
      (h > 5000 || Math.abs(normal.z) <= Math.sin(Math.PI / 3)),
  )
  observer.position.copy(e.position)
  observer.velocity.copy(e.velocity)
  eye.copy(primary.position).add(observer.position)
  camera.quaternion.copy(q)
  camera.fov = e.fov
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()
  frame.time = s.time
  const local = inverse.multiply(q)
  return {
    tick: s.tick,
    time: s.time,
    h,
    normal,
    clearance: gap,
    shipAltitude: s.altitude,
    shipClearance: clearance,
    direction: v().set(0, 0, -1).applyQuaternion(local),
    right: v().set(1, 0, 0).applyQuaternion(local),
    fov: e.fov,
  }
}
