import { Quaternion, Vector3 } from 'three/webgpu'
import { afterEach, expect, test, vi } from 'vitest'
import type { CameraPose, Flight } from '../core/contracts'
import { collarOffset, pilotRange, portPose, stagingRange } from '../core/ports'
import { sample } from '../render/precision/route'
import { createPortCamera } from './portCamera'

afterEach(() => vi.unstubAllGlobals())

function encounter(z: number, x = 0, y = 0, docked = false) {
  const { flight } = sample(400_000).session
  const position = new Vector3(x, y, z)
  return {
    ...flight,
    ship: {
      ...flight.ship,
      frameId: flight.primary.frame.id,
      position,
      attitude: new Quaternion(),
    },
    station: {
      pose: portPose(),
      id: 'earth',
      selected: true,
      range: position.length(),
      ready: docked,
      docked,
    },
  } satisfies Flight
}

function projection(camera: CameraPose, width: number, height: number) {
  const right = width > height ? width - Math.min(340, 0.4 * width) : width
  const bottom = width > height ? height : 0.6 * height
  const lens = new Quaternion().copy(camera.attitude).invert()
  const focal = height / (2 * Math.tan((camera.fov * Math.PI) / 360))
  return (point: Vector3) => {
    const relative = point.clone().sub(camera.position).applyQuaternion(lens)
    const x = width / 2 - (focal * relative.x) / relative.z
    const y = height / 2 + (focal * relative.y) / relative.z
    expect(relative.z).toBeLessThan(0)
    expect(Math.min(x, right - x, y - 70, bottom - y)).toBeGreaterThan(0)
    return { x, y }
  }
}

test.each([
  [390, 844],
  [568, 320],
  [768, 768],
  [1440, 900],
])('keeps the approach and fitting bay clear of the deck at %i × %i', (width, height) => {
  vi.stubGlobal('window', { innerWidth: width })
  const camera = createPortCamera()
  for (const z of [pilotRange, stagingRange, 75, 35, 16, collarOffset]) {
    const flight = encounter(z, 0, 0, z === collarOffset)
    const pose = camera.read(flight, width / height)
    const project = projection(pose, width, height)
    const eye = new Vector3().copy(pose.position)
    expect(eye.z).toBeGreaterThan(z)
    project(new Vector3())
    for (const sign of [-1, 1]) {
      project(new Vector3(13 * sign, 0, -4))
      project(new Vector3(0, 13 * sign, 0))
      project(new Vector3(8.6 * sign, 1, z + 5.6))
      project(new Vector3(4 * sign, 1.6, z - 0.8))
      if (z === stagingRange) {
        project(new Vector3(52 * sign, 0, -42))
        project(new Vector3(0, 42 * sign, 0))
      }
    }
    const nose = project(new Vector3(0, 0, z - 8.6))
    const tail = project(new Vector3(0, 0, z + 5.7))
    const top = project(new Vector3(0, 3, 0))
    const base = project(new Vector3(0, -3, 0))
    if (z === stagingRange) expect(top.y).toBeLessThan(base.y - 8)
    if (z >= 35) {
      // Even mid-turn, the ray to the lip clears the swept wing tips.
      const sight = eye.clone().normalize().cross(flight.ship.position)
      expect(sight.length()).toBeGreaterThan(10.6)
    }
    if (flight.station.docked) {
      const shoulder = eye.sub(flight.ship.position).normalize()
      expect(shoulder.y).toBeGreaterThan(Math.sin(Math.PI / 12))
      expect(shoulder.y).toBeLessThan(Math.sin(Math.PI / 6))
      const usableHeight = (width > height ? height : height * 0.6) - 70
      expect(nose.x - tail.x).toBeGreaterThan(0.3 * Math.min(width, usableHeight))
    }
  }
})

test('holds the frame through capture, roll correction and release without changing the inputs', () => {
  const camera = createPortCamera()
  const approach = encounter(collarOffset + 0.85, 0.65)
  approach.ship.attitude.setFromAxisAngle(new Vector3(0, 0, 1), 2.8)
  const before = structuredClone(approach)
  const pose = camera.read(approach, 1.6)
  const original = structuredClone(pose)
  expect(structuredClone(approach)).toEqual(before)
  for (const docked of [true, false]) {
    const flight = encounter(collarOffset, 0, 0, docked)
    expect(camera.read(flight, 1.6)).toBe(pose)
    expect(pose.frame).toBe(flight.primary.frame)
    expect(structuredClone(pose)).toEqual(original)
  }
  camera.dispose()
  expect(camera.stats().distance).toBe(0)
})

test('uses the presented station rotation and translation after a clock change', () => {
  const camera = createPortCamera()
  const flight = encounter(46, 3, -9)
  const first = camera.read(flight, 0.5)
  const localEye = new Vector3().copy(first.position)
  const localLens = new Quaternion().copy(first.attitude)
  const port = flight.station.pose
  const spin = new Quaternion().setFromAxisAngle(new Vector3(3, 4, 0).normalize(), 2.7)
  port.position = { x: -7e7, y: 6e6, z: 4e7 }
  port.attitude = { x: spin.x, y: spin.y, z: spin.z, w: spin.w }
  port.right = new Vector3(1, 0, 0).applyQuaternion(spin)
  port.up = new Vector3(0, 1, 0).applyQuaternion(spin)
  port.out = new Vector3(0, 0, 1).applyQuaternion(spin)
  flight.ship.position.applyQuaternion(spin).add(port.position)
  const moved = camera.read({ ...flight, time: 3800 }, 0.5)
  const eye = localEye.applyQuaternion(spin).add(port.position)
  expect(eye.distanceTo(moved.position)).toBeLessThan(1e-6)
  expect(localLens.premultiply(spin).angleTo(new Quaternion().copy(moved.attitude))).toBeLessThan(
    1e-6,
  )
})

test('keeps an external eye and both centres in frame on a missed pass and retreat', () => {
  const camera = createPortCamera()
  vi.stubGlobal('window', { innerWidth: 390 })
  for (const flight of [encounter(-85), encounter(-26, 74), encounter(0, 70), encounter(42, 9)]) {
    const pose = camera.read(flight, 390 / 844)
    const { x, y, z } = pose.position
    expect(z > 0 || z < -42 || Math.hypot(x, y) > 55).toBe(true)
    const project = projection(pose, 390, 844)
    project(new Vector3())
    project(flight.ship.position)
  }
})

test('tracks a continuous approach and retraces it on retreat', () => {
  const camera = createPortCamera()
  const aspect = 390 / 844
  const pose = camera.read(encounter(stagingRange), aspect)
  const eye = new Vector3()
  const lens = new Quaternion()
  const inbound: [number, typeof pose][] = []
  for (let z = stagingRange; z > collarOffset; z -= 0.25) {
    eye.copy(pose.position)
    lens.copy(pose.attitude)
    inbound.push([z, structuredClone(camera.read(encounter(z), aspect))])
    expect(eye.distanceTo(pose.position)).toBeLessThan(1.5)
    expect(lens.angleTo(new Quaternion().copy(pose.attitude))).toBeLessThan(Math.PI / 180)
  }
  camera.read(encounter(collarOffset, 0, 0, true), aspect)
  for (const [z, seen] of inbound.reverse())
    expect(structuredClone(camera.read(encounter(z), aspect))).toEqual(seen)
})
