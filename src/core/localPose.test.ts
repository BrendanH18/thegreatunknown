import { Euler, Matrix4, Quaternion, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { solarSystem } from '../universe'
import type { Body, Frame, Quaternion as Rotation, Vec3 } from './contracts'
import { createLocalPose, type LocalPose } from './localPose'

const bodies = solarSystem().bodies
const earth = bodies.find((b) => b.id === 'earth')!
const venus = bodies.find((b) => b.id === 'venus')!
const uranus = bodies.find((b) => b.id === 'uranus')!
const still = { ...earth, spinRate: 0 }
const v = (x = 0, y = 0, z = 0) => ({ x, y, z })
const vector = (a: Vec3) => new Vector3(a.x, a.y, a.z)
const rotation = (q: Rotation) => new Quaternion(q.x, q.y, q.z, q.w)

function frame(body: Body): Frame {
  return { id: body.id, parent: null, position: v(1e21), velocity: v(30000) }
}

function pose(): LocalPose {
  return {
    position: v(),
    velocity: v(),
    attitude: { x: 0, y: 0, z: 0, w: 1 },
    angularVelocity: v(),
  }
}

function near(actual: Vec3, expected: Vec3, tolerance: number) {
  expect(vector(actual).distanceTo(vector(expected))).toBeLessThan(tolerance)
}

function sameRotation(actual: Rotation, expected: Matrix4) {
  expect(rotation(actual).length()).toBeCloseTo(1, 14)
  // Compare the three images independently of quaternion hemisphere.
  for (let i = 0; i < 3; i++) {
    const axis = new Vector3().setComponent(i, 1)
    near(axis.clone().applyQuaternion(rotation(actual)), axis.applyMatrix4(expected), 8e-15)
  }
}

// Independent Cartesian reference. Turn projected +X about the pole,
// then form a meridian at the specified latitude without using C501.
function reference(body: Body, epoch: number, latitude: number, longitude: number) {
  const pole = vector(body.pole).normalize()
  const phase = body.primeMeridian + epoch * body.spinRate
  const meridian = new Vector3(1, 0, 0)
    .projectOnPlane(pole)
    .normalize()
    .applyAxisAngle(pole, phase)
    .applyAxisAngle(pole, longitude)
  const east = pole.clone().cross(meridian)
  const up = meridian.multiplyScalar(Math.cos(latitude)).addScaledVector(pole, Math.sin(latitude))
  const north = up.clone().cross(east)
  const basis = new Matrix4().makeBasis(east, north, up)
  return { basis, spin: pole.multiplyScalar(body.spinRate), up }
}

it.each([earth, venus, uranus, still])(
  'matches rigid motion and impulses on $name at signed rate $spinRate',
  (body) => {
    const parent = frame(body)
    const local = pose()
    const restored = { ...pose(), frameId: body.id }
    const q = new Quaternion().setFromEuler(new Euler(-1.2, 2.4, 0.9, 'ZYX'))
    const attitude = new Matrix4().makeRotationFromQuaternion(q)
    const bodyRate = v(0.125, -0.56, 0.7)
    const impulse = v(45, -22, 17)
    for (const latitude of [-Math.PI / 2, -0.7, 0, 1.1, Math.PI / 2]) {
      const polar = Math.abs(latitude) === Math.PI / 2
      const longitude = polar ? 0 : -2.7
      const c = polar ? 0 : Math.cos(latitude)
      const direction = v(c * Math.cos(longitude), c * Math.sin(longitude), Math.sin(latitude))
      const bridge = createLocalPose(body, parent, 1, direction, 37, 0)
      expect(bridge.origin.parent).toBe(parent)
      for (const time of [-1234.5, 0, 21_074_220, 6e9]) {
        bridge.sample(time)
        const { basis, spin, up } = reference(body, time, latitude, longitude)
        const inverse = basis.clone().transpose()
        const position = up.multiplyScalar(body.radius + 37).add(new Vector3(12, -8, 4))
        const velocity = spin
          .clone()
          .cross(position)
          .add(new Vector3(-7, 2, 3))
        const ship = {
          frameId: body.id,
          position,
          velocity,
          attitude: q,
          angularVelocity: bodyRate,
        }
        bridge.toLocal(ship, local)
        near(local.position, new Vector3(12, -8, 4).applyMatrix4(inverse), 5e-8)
        near(local.velocity, new Vector3(-7, 2, 3).applyMatrix4(inverse), 2e-11)
        sameRotation(local.attitude, inverse.clone().multiply(attitude))
        near(
          local.angularVelocity,
          vector(bodyRate).applyMatrix4(attitude).sub(spin).applyMatrix4(inverse),
          6e-15,
        )
        bridge.toInertial(local, restored)
        near(restored.position, position, 5e-9)
        near(restored.velocity, velocity, 1e-12)
        sameRotation(restored.attitude, attitude)
        near(restored.angularVelocity, bodyRate, 3e-15)

        const result = v()
        bridge.impulseToInertial(impulse, result)
        near(result, vector(impulse).applyMatrix4(basis), 3e-13)
        bridge.impulseToLocal(result, result)
        near(result, impulse, 2e-13)
        bridge.impulseToInertial(v(), result)
        near(result, v(), 1e-30)
      }
    }
  },
)

it('hands off a moving lander across opposite poles at a shared retrograde epoch', () => {
  const parent = frame(uranus)
  const a = createLocalPose(uranus, parent, 1, v(0, 0, 1), 10, 0)
  const b = createLocalPose(uranus, parent, 2, v(0, 0, -1), 20, 0)
  const initial = {
    position: v(5, -2, 8),
    velocity: v(-1, 3, 7),
    angularVelocity: v(0.1, -0.2, 0.3),
    attitude: { x: -1, y: 0, z: 0, w: 0 },
  }
  const ship = { ...pose(), frameId: uranus.id }
  const local = pose()
  const out = { ...pose(), frameId: uranus.id }
  for (const time of [0, 1e6, 2e6]) {
    a.sample(time)
    b.sample(time)
    a.toInertial(initial, ship)
    b.toLocal(ship, local)
    near(local.position, v(5, 2, -2 * uranus.radius - 38), 8e-8)
    near(local.velocity, v(-1, -3, -7), 1e-11)
    near(local.angularVelocity, v(0.1, 0.2, -0.3), 2e-15)
    sameRotation(local.attitude, new Matrix4())
    b.toInertial(local, out)
    near(out.position, ship.position, 8e-8)
    near(out.velocity, ship.velocity, 1e-11)
    near(out.angularVelocity, ship.angularVelocity, 3e-15)
    sameRotation(out.attitude, new Matrix4().makeRotationFromQuaternion(rotation(ship.attitude)))
  }
})

it('keeps a tail-down lander stationary over a sidereal day, including a half-turn', () => {
  const body = { ...earth, pole: v(0, 0, 1), primeMeridian: 0 }
  const bridge = createLocalPose(body, frame(body), 0, v(1), 0, 0)
  const local = pose()
  local.position = v(0, 0, 8)
  local.attitude = { x: 1, y: 0, z: 0, w: 0 }
  const ship = { ...pose(), frameId: body.id }
  const restored = pose()
  const r = body.radius + 8
  for (let i = 0; i <= 1440; i++) {
    const phase = (2 * Math.PI * i) / 1440
    bridge.sample(phase / body.spinRate)
    bridge.toInertial(local, ship)
    near(ship.position, v(r * Math.cos(phase), r * Math.sin(phase)), 1e-8)
    near(ship.velocity, v(-ship.position.y * body.spinRate, ship.position.x * body.spinRate), 1e-12)
    near(ship.angularVelocity, v(0, -body.spinRate), 1e-18)
    near(
      new Vector3(0, 0, 1).applyQuaternion(rotation(ship.attitude)),
      vector(ship.position).multiplyScalar(-1 / r),
      4e-15,
    )
    bridge.toLocal(ship, restored)
    near(restored.angularVelocity, v(), 1e-18)
    near(restored.velocity, v(), 1e-12)
    near(restored.position, local.position, 2e-9)
    sameRotation(restored.attitude, new Matrix4().makeRotationX(Math.PI))
  }
})

it('normalizes a float32 contact attitude without scaling the relative spin', () => {
  const bridge = createLocalPose(venus, frame(venus), 0, v(0.6, 0, -0.8), 0, 1e8)
  const local = pose()
  const q = new Quaternion().setFromEuler(new Euler(0.3, -1, 2))
  const { x, y, z, w } = new Quaternion().fromArray(q.toArray().map(Math.fround))
  local.attitude = { x, y, z, w }
  local.angularVelocity = v(0.11, -0.35, 0.64)
  const original = structuredClone(local)
  const ship = { ...pose(), frameId: venus.id }
  const out = pose()
  bridge.toInertial(local, ship)
  bridge.toLocal(ship, out)
  expect(local).toEqual(original)
  near(out.angularVelocity, local.angularVelocity, 2e-15)
  const expected = rotation(local.attitude).normalize()
  sameRotation(out.attitude, new Matrix4().makeRotationFromQuaternion(expected))
})

it('rejects bad frames, invalid poses and singular outputs before publishing', () => {
  const bridge = createLocalPose(earth, frame(earth), 0, v(1), 0, 0)
  const ship = { ...pose(), frameId: earth.id }
  const out = pose()
  const wrong = { ...ship, frameId: 'moon' }
  expect(() => bridge.toLocal(wrong, out)).toThrow(RangeError)
  expect(() => bridge.toInertial(out, wrong)).toThrow(RangeError)
  for (const invalid of [
    { attitude: { x: 0, y: 0, z: 0, w: 0 } },
    { attitude: { x: 1, y: 0, z: 0, w: NaN } },
    { position: v(Infinity) },
    { angularVelocity: v(-Infinity) },
    { velocity: v(NaN) },
  ]) {
    expect(() => bridge.toLocal({ ...ship, ...invalid }, out)).toThrow(RangeError)
    expect(() => bridge.toInertial({ ...out, ...invalid }, ship)).toThrow(RangeError)
  }
  expect(() => bridge.toLocal(ship, { ...out, velocity: out.angularVelocity })).toThrow(RangeError)
  expect(() => bridge.impulseToLocal(v(Infinity), out.position)).toThrow(RangeError)
  expect(out).toEqual(pose())
  expect(ship).toEqual({ ...pose(), frameId: earth.id })
})
