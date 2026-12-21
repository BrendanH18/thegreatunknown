import { Quaternion, Vector3 } from 'three/webgpu'
import { expect, it } from 'vitest'
import type { CameraPose, Vec3 } from '../core/contracts'
import { createEphemeris } from '../physics/ephemeris'
import { solarSystem } from '../universe'
import { arrive, createCamera } from './arrival'
import { photoRig } from './photoPose'

const sol = solarSystem()
const earth = sol.bodies.find((body) => body.id === 'earth')!

function framing(pose: CameraPose, centre: Vec3) {
  const local = new Vector3()
    .subVectors(centre, pose.position)
    .applyQuaternion(new Quaternion().copy(pose.attitude).invert())
  const halfHeight = -local.z * Math.tan((pose.fov * Math.PI) / 360)
  return { x: local.x / halfHeight, y: local.y / halfHeight, distance: local.length() }
}

it('carries a framed bearing into the photo view until the pilot changes view', () => {
  const { ship } = arrive(earth, false)
  const camera = createCamera(createEphemeris(sol), ship)
  const rig = photoRig(51)
  const frame = { id: 'earth', revision: 1 }
  const framed = camera(ship, 'chase', 1, 51, 0, 0, frame)
  expect(rig.compose(framed, ship.position).keepDirection).toBe(true)
  const plain = camera(ship, 'chase', 1, 51, 0, 0)
  expect(rig.compose(plain, ship.position).keepDirection).toBe(false)
})

it('orbits a copy of the live chase pose and keeps the ship framed across zoom and resize', () => {
  const { ship } = arrive(earth, false)
  const before = structuredClone(ship)
  const camera = createCamera(createEphemeris(sol), ship)
  const rig = photoRig(61)
  const start = { ...rig.lens }
  for (const aspect of [1.6, 390 / 844]) {
    const base = camera(ship, 'chase', aspect, 61, -0.24, 0.19)
    const attitude = new Quaternion().copy(base.attitude)
    const position = new Vector3().copy(base.position)
    const expected = framing(base, ship.position)
    const pose = rig.compose(base, ship.position)
    expect(pose.position).not.toBe(base.position)
    expect(pose.attitude).not.toBe(base.attitude)
    expect(pose.position).toEqual(position)
    expect(pose.attitude).toEqual(attitude)
    const edit = { yaw: Math.PI / 2, pitch: 0.7, exposureEV: -1.5, hideVehicle: true }
    Object.assign(rig.lens, edit)
    for (const fov of [12, 61, 120]) {
      rig.lens.fov = fov
      expect(rig.compose(base, ship.position)).toBe(pose)
      const actual = framing(pose, ship.position)
      expect(actual.x).toBeCloseTo(expected.x, 7)
      expect(actual.y).toBeCloseTo(expected.y, 7)
      expect(actual.distance).toBeCloseTo(expected.distance, 7)
      expect(position.distanceTo(pose.position)).toBeGreaterThan(20)
      const facing = new Quaternion().copy(pose.attitude)
      expect(attitude.angleTo(facing)).toBeGreaterThan(1.5)
      expect(pose).toMatchObject({ fov, exposureEV: -1.5, hideVehicle: true })
      const preview = new Vector3().copy(pose.position)
      const shutter = rig.compose(base, ship.position)
      expect(shutter.position).toEqual(preview)
      expect(shutter.attitude).toEqual(facing)
    }
    expect(base.position).toEqual(position)
    expect(base.attitude).toEqual(attitude)
    expect(base.fov).toBe(61)
    expect(base.hideVehicle).toBeUndefined()
    expect(base.exposureEV).toBeUndefined()
    Object.assign(rig.lens, start)
    expect(rig.compose(base, ship.position)).toMatchObject({ position, attitude, fov: 61 })
  }
  expect(ship).toEqual(before)
})

it('turns at the pilot eye in the cockpit without changing the flight attitude', () => {
  const { ship } = arrive(earth, false)
  const camera = createCamera(createEphemeris(sol), ship)
  const base = camera(ship, 'cockpit', 1.8, 51, 0, 0)
  const rig = photoRig(base.fov)
  rig.lens.yaw = 0.6
  rig.lens.fov = 15
  const pose = rig.compose(base, ship.position)
  expect(pose.position).toMatchObject(ship.position)
  const before = new Quaternion().copy(ship.attitude)
  expect(before.angleTo(new Quaternion().copy(pose.attitude))).toBeCloseTo(0.6, 10)
  expect(base.attitude).toMatchObject(ship.attitude)
  expect(pose.hideVehicle).toBe(false)
})
