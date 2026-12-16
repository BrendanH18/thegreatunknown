import { Vector3, Quaternion } from 'three/webgpu'
import { describe, expect, it } from 'vitest'
import { bodyRotation, relativeState } from '../core'
import { createEphemeris } from '../physics/ephemeris'
import { solarSystem } from '../universe'
import { arrive, arrivalTime, circularStart, createCamera } from './arrival'

const sol = solarSystem()
const earth = sol.bodies.find((b) => b.id === 'earth')!
const deg = 180 / Math.PI

describe('insertion at the real Earth', () => {
  it.each([0.46, 1.6])('centres a body once in the presented frame at aspect %s', (aspect) => {
    const { ship, time } = arrive(earth, false)
    const original = structuredClone(ship)
    const tree = createEphemeris(sol)
    const camera = createCamera(tree, ship)
    const frame = { id: 'moon', revision: 1 }
    const view = () => camera(ship, 'chase', aspect, 51, 0, 0, frame)
    const target = { position: new Vector3(), velocity: new Vector3() }
    tree.sample(time + 473)
    const baseline = new Quaternion().copy(camera(ship, 'chase', aspect, 51, 0, 0).attitude)
    for (const id of ['moon', 'earth', 'neptune']) {
      frame.id = id
      frame.revision++
      const pose = view()
      relativeState(tree.frame(id), pose.frame, target)
      const local = target.position
        .sub(pose.position)
        .normalize()
        .applyQuaternion(new Quaternion().copy(pose.attitude).invert())
      expect(local.x).toBeCloseTo(0, 12)
      expect(local.y).toBeCloseTo(0, 12)
      expect(local.z).toBeCloseTo(-1, 12)
    }
    expect(ship).toEqual(original)
    const lock = new Quaternion().copy(view().attitude)
    tree.sample(time + 900000)
    ship.frameId = 'moon'
    ship.position.y += 1234
    Object.assign(ship.attitude, { x: 0, y: 1, z: 0, w: 0 })
    expect(view().attitude).toEqual(lock)
    const pan = camera(ship, 'chase', aspect, 51, 0.3, 0, frame)
    expect(new Quaternion().copy(pan.attitude).angleTo(lock)).toBeCloseTo(0.3, 10)
    expect(camera(ship, 'chase', aspect, 51, 0, 0).attitude).toEqual(baseline)
  })

  it('handles an axial or coincident framing target without corrupting the pose', () => {
    const { ship } = arrive(earth, false)
    const camera = createCamera(createEphemeris(sol), ship)
    const baseline = new Quaternion().copy(camera(ship, 'chase', 1, 51, 0, 0).attitude)
    const frame = { id: 'earth', revision: 1 }
    const down = new Vector3(0, -1, 0).applyQuaternion(baseline)
    Object.assign(ship.position, down.clone().multiplyScalar(7000000))
    const pose = camera(ship, 'chase', 1, 51, 0, 0, frame)
    const forward = new Vector3(0, 0, -1).applyQuaternion(pose.attitude)
    expect(forward.dot(down)).toBeCloseTo(-1, 9)
    Object.assign(ship.position, { x: 0, y: 0, z: 0 })
    frame.revision++
    expect(camera(ship, 'chase', 1, 51, 0, 0, frame).attitude).toEqual(baseline)
  })

  it.each([true, false])(
    'uses a tangent inertial velocity at the right longitude, device=%s',
    (device) => {
      const { ship, time } = arrive(earth, device)
      const pos = new Vector3().copy(ship.position)
      const vel = new Vector3().copy(ship.velocity)
      expect(pos.length() - earth.radius).toBeCloseTo(400_000, 7)
      expect(vel.dot(pos.clone().normalize())).toBeCloseTo(0, 10)
      expect((vel.lengthSq() * pos.length()) / earth.mu).toBeCloseTo(1, 13)
      expect(vel.length()).toBeGreaterThan(7600)
      expect(vel.length()).toBeLessThan(7800)
      const fixed = new Quaternion()
      bodyRotation(earth, time, fixed)
      pos.normalize().applyQuaternion(fixed.invert())
      expect(deg * Math.asin(pos.z)).toBeCloseTo(device ? 10 : 35, 9)
      expect(deg * Math.atan2(pos.y, pos.x)).toBeCloseTo(device ? -30 : -79, 9)
      const tree = createEphemeris(sol)
      tree.sample(time)
      const light = { position: new Vector3(), velocity: new Vector3() }
      relativeState(tree.frame('sun'), tree.frame('earth'), light)
      const dir = light.position.normalize().applyQuaternion(fixed)
      if (device) {
        expect(time).toBe(0)
        expect(dir.dot(pos)).toBeGreaterThan(0.65)
      } else {
        expect(time).toBe(arrivalTime)
        expect(deg * Math.asin(dir.z)).toBeCloseTo(8.1, 0)
        expect(deg * Math.atan2(dir.y, dir.x)).toBeCloseTo(31, 0)
        expect(deg * Math.asin(dir.dot(pos))).toBeGreaterThan(-18)
        expect(dir.dot(pos)).toBeLessThan(0)
      }
    },
  )

  it('has a finite reference azimuth at either pole and rejects invalid orbits', () => {
    for (const lat of [-90, 90]) {
      const ship = circularStart(earth, 0, 10, lat, 175, 0)
      expect(new Quaternion().copy(ship.attitude).length()).toBeCloseTo(1, 14)
    }
    expect(() => circularStart(earth, 0, 0, 30, 0, 0)).toThrow(RangeError)
    expect(() => circularStart(earth, 0, 10, 91, 0, 0)).toThrow(RangeError)
  })

  it('keeps exterior look inertial while the cockpit follows vehicle attitude', () => {
    const { ship } = arrive(earth, false)
    const tree = createEphemeris(sol)
    const camera = createCamera(tree, ship)
    const chase = () => camera(ship, 'chase', 1.6, 51, -0.1, 0.07)
    const before = chase()
    const orientation = new Quaternion().copy(before.attitude)
    const position = new Vector3().copy(before.position)
    const turn = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), 1)
    const { x, y, z, w } = new Quaternion().copy(ship.attitude).multiply(turn)
    Object.assign(ship.attitude, { x, y, z, w })
    const cockpit = camera(ship, 'cockpit', 1.6, 51, 0, 0)
    expect(cockpit.attitude).toMatchObject(ship.attitude)
    expect(new Quaternion().copy(cockpit.attitude).angleTo(orientation)).toBeGreaterThan(0.5)
    expect(chase().attitude).toEqual(orientation)
    expect(chase().position).toEqual(position)
    const photo = camera(ship, 'photo', 1.6, 51, -0.1, 0.07)
    expect(photo.attitude).toEqual(orientation)
    expect(photo.position).toEqual(position)
  })

  it('fits the vehicle below the horizon, keeps the same ship and follows the local frame', () => {
    const { ship } = arrive(earth, false)
    const original = structuredClone(ship)
    const tree = createEphemeris(sol)
    const camera = createCamera(tree, ship)
    const view = camera(ship, 'chase', 1.6, 51, 0, 0)
    const inverse = new Quaternion().copy(view.attitude).invert()
    const centre = new Vector3().subVectors(ship.position, view.position).applyQuaternion(inverse)
    expect(centre.x).toBeCloseTo(0, 7)
    expect(centre.y).toBeCloseTo(-11.8, 7)
    expect(centre.z).toBeCloseTo(-59, 7)
    const up = new Vector3().copy(ship.position).normalize().applyQuaternion(inverse)
    expect(Math.asin(up.z) * deg).toBeCloseTo(15, 7)
    expect(Math.atan2(up.x, up.y) * deg).toBeCloseTo(14, 7)
    expect(camera(ship, 'chase', 390 / 844, 51, 0, 0)).toBe(view)
    centre
      .subVectors(ship.position, view.position)
      .applyQuaternion(inverse.copy(view.attitude).invert())
    expect(centre.z).toBeCloseTo(-162, 0)
    expect(centre.y).toBeCloseTo(-19.44, 1)
    for (const aspect of [0.1, 0.41, 0.6, 1.2, 4]) {
      camera(ship, 'photo', aspect, 180, Math.PI, 0.2)
      expect(view.fov).toBe(120)
      expect(centre.subVectors(view.position, ship.position).length()).toBeGreaterThan(31)
      expect(centre.length()).toBeLessThan(350)
    }
    camera(ship, 'cockpit', 1, 12, 0, 0)
    expect(view.fov).toBe(30)
    expect(view.position).toMatchObject(ship.position)
    expect(view.attitude).toMatchObject(ship.attitude)
    expect(ship).toEqual(original)
    ship.frameId = 'moon'
    expect(camera(ship, 'chase', 1, 51, 0, 0).frame).toBe(tree.frame('moon'))
    expect(() => camera(ship, 'chase', 0, 51, 0, 0)).toThrow(RangeError)
  })
})
