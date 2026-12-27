import { Quaternion, Scene, Vector3 } from 'three/webgpu'
import { expect, test, vi } from 'vitest'
import { bodyRotation } from '../core/frames'
import { createEphemeris } from '../physics/ephemeris'
import { flightGround } from '../planet/flightGround'
import { offsetPoint, siteBearing } from '../planet/footing'
import { createFieldParty } from '../render/fieldParty'
import { sample } from '../render/precision/route'
import { solarSystem } from '../universe'
import { arrivalTime, createGroundCheck } from './arrival'
import { createWalkCamera } from './walkCamera'

const rad = Math.PI / 180
const system = solarSystem()
const surface = flightGround(1)
const protect = createGroundCheck(surface)

function outside(latitude: number, longitude: number, range: number, id = 'moon') {
  const tree = createEphemeris(system)
  tree.sample(arrivalTime)
  const primary = tree.sources.find((source) => source.body.id === id)!
  const { body } = primary
  const { session, pose: original } = sample(8)
  // The precision fixture lends the ship's vectors. A flight camera
  // owns separate output storage, just like the ordinary createCamera.
  const pose = structuredClone(original)
  const spin = new Quaternion()
  bodyRotation(body, arrivalTime, spin)
  function radial(lat: number, lon: number) {
    const p = Math.cos(lat * rad)
    return new Vector3(p * Math.cos(lon * rad), p * Math.sin(lon * rad), Math.sin(lat * rad))
  }
  const axis = radial(latitude, longitude)
  const altitude = surface.height(body, axis)
  const up = axis.clone().applyQuaternion(spin)
  const boots = up.clone().multiplyScalar(body.radius + altitude)
  const site = offsetPoint(body.radius, { latitude, longitude }, 270, range, {
    latitude: 0,
    longitude: 0,
  })
  const from = radial(site.latitude, site.longitude)
  const height = surface.height(body, from) + 8
  const position = from.multiplyScalar(body.radius + height).applyQuaternion(spin)
  const ship = { ...session.flight.ship, position, frameId: id, landed: true }
  const walker = { bodyId: id, latitude, longitude, altitude, heading: 90, distance: 0 }
  const excursion = {
    walker,
    speed: 0,
    shipDistance: range,
    shipBearing: siteBearing(walker, site),
    canBoard: range <= 8.5,
    sites: [],
    stakes: [],
    selected: -1,
    distance: range,
    bearing: siteBearing(walker, site),
    canSample: false,
    message: '',
  }
  const flight = {
    ...session.flight,
    primary,
    time: arrivalTime,
    altitude: height,
    clearance: 8,
    ship,
    excursion,
  }
  const camera = createWalkCamera(surface)
  function draw(aspect: number, yaw = 0, pitch = 0, fov = 51) {
    pose.fov = fov
    pose.keepDirection = true
    camera(pose, flight, aspect, yaw, pitch)
    const lens = new Quaternion().copy(pose.attitude).invert()
    const field = Math.tan((pose.fov * rad) / 2)
    return (point: Vector3) => {
      const relative = point.clone().sub(pose.position).applyQuaternion(lens)
      const span = -2 * relative.z * field
      return {
        x: 0.5 + relative.x / (aspect * span),
        y: 0.5 - relative.y / span,
        depth: -relative.z,
      }
    }
  }
  return { session, pose, flight, up, spin, boots, draw, walker, camera }
}

test.each([390 / 844, 1440 / 900])(
  'looks under the vane at the first Moon site and leaves the diamond clear at aspect %s',
  (aspect) => {
    const { session, pose, flight, up, spin, boots, draw, walker } = outside(15, 112, 6.8)
    const east = new Vector3(-Math.sin(112 * rad), Math.cos(112 * rad), 0).applyQuaternion(spin)
    const north = up.clone().cross(east)
    // Lowest corner of the port navigation light on the upright practice
    // ship. The swept array extends beyond the pilot's starting position.
    const tip = flight.ship.position
      .clone()
      .addScaledVector(east, 8.565)
      .addScaledVector(north, 0.7)
      .addScaledVector(up, -5.665)
    const field = flight.excursion
    field.selected = 0
    field.distance = 8.7
    field.bearing = 90
    const site = {
      ...offsetPoint(flight.primary.body.radius, walker, 90, field.distance, {
        latitude: 0,
        longitude: 0,
      }),
      altitude: walker.altitude,
      kind: 'core' as const,
      sampled: false,
      name: 'Regolith core',
      finding: '',
    }
    const project = draw(aspect)
    expect(project(tip).y).toBeLessThan(0)
    const helmet = project(boots.clone().addScaledVector(up, 2.03))
    const eye = { id: 'eye', parent: pose.frame, position: pose.position, velocity: new Vector3() }
    const scene = new Scene()
    const party = createFieldParty(scene)
    try {
      const excursion = { ...field, sites: [site] }
      party.update({ ...session, flight: { ...flight, excursion } }, eye, up)
      const pin = scene.getObjectByName('Guide · site')!
      const marker = project(pin.position.clone().add(pose.position))
      const rock = project(boots.clone().addScaledVector(east, field.distance))
      expect(marker.y).toBeGreaterThan(0.075)
      expect(marker.y).toBeLessThan(rock.y - 0.04)
      expect(marker.x).toBeGreaterThan(0.2)
      expect(rock.x).toBeLessThan(helmet.x - 0.06)
      expect(draw(aspect, 0, 0.95)(tip).y).toBeGreaterThan(0)
      expect(draw(aspect)(tip).y).toBeLessThan(0)
    } finally {
      party.dispose()
    }
  },
)

test.each([390 / 844, 1440 / 900])(
  'releases the boom gradually on the first walk to the core at aspect %s',
  (aspect) => {
    const { boots, flight, up, pose, draw } = outside(15, 112, 6.8)
    const helmet = boots.clone().addScaledVector(up, 2.03)
    const field = flight.excursion
    field.selected = 0
    field.bearing = 90
    // Quarter-metre steps through the transition from under the vane
    // to looking down on the nearby rock. Avoid a jump within one stride.
    let previous
    for (let range = 9; range <= 14; range += 0.25) {
      field.shipDistance = range
      field.distance = 15.5 - range
      const { y } = draw(aspect)(helmet)
      if (previous) {
        expect(Math.abs(y - previous.y)).toBeLessThan(0.08)
        expect(Math.abs(pose.fov - previous.fov)).toBeLessThan(7)
      }
      previous = { y, fov: pose.fov }
    }
  },
)

test('tracks the rotating boots and signed look, preserving the ship and a stable paused pose', () => {
  const { pose, flight, spin, boots, up, draw, camera } = outside(31, 179.999, 728)
  const initial = structuredClone(flight)
  const east = new Vector3(-Math.sin(179.999 * rad), Math.cos(179.999 * rad), 0).applyQuaternion(
    spin,
  )
  const view = () => new Vector3(0, 0, -1).applyQuaternion(new Quaternion().copy(pose.attitude))
  draw(1.6)
  expect(pose.frame).toBe(flight.primary.frame)
  expect(pose.keepDirection).toBe(false)
  expect(view().projectOnPlane(up).normalize().dot(east)).toBeCloseTo(1, 10)
  expect(new Vector3().copy(pose.position).distanceTo(boots)).toBeLessThan(8)
  const first = structuredClone(pose)
  draw(1.6)
  expect(pose).toEqual(first)
  draw(1.6, Math.PI / 2)
  expect(view().projectOnPlane(up).normalize().dot(up.clone().cross(east))).toBeCloseTo(1, 10)
  const original = view().dot(up)
  draw(1.6, Math.PI / 2, -0.55)
  expect(view().dot(up)).toBeLessThan(original)
  expect(flight).toEqual(initial)
  const held = structuredClone(pose)
  expect(camera(pose, { ...flight, excursion: null }, 1, 0, 0)).toBe(pose)
  expect(pose).toEqual(held)
})

test.each([390 / 844, 568 / 320, 1440 / 900])(
  'reveals the guided specimen above the helmet on approach at aspect %s',
  (aspect) => {
    const { boots, up, spin, flight, draw } = outside(18, 102, 56)
    const east = new Vector3(-Math.sin(102 * rad), Math.cos(102 * rad), 0).applyQuaternion(spin)
    flight.excursion.selected = 0
    flight.excursion.bearing = 90
    for (const range of [2.25, 2.5, 3.5, 5]) {
      flight.excursion.distance = range
      const project = draw(aspect)
      const target = boots.clone().addScaledVector(east, range)
      const helmet = boots.clone().addScaledVector(up, 2.03)
      const rock = project(target.clone().addScaledVector(up, 0.25))
      expect(rock.y).toBeLessThan(project(helmet).y - 0.025)
      expect(project(target.addScaledVector(up, 2.15)).y).toBeGreaterThan(0.065)
      expect(project(boots).y).toBeLessThan(aspect < 1 ? 0.58 : 0.8)
    }
  },
)

test.each([390 / 844, 568 / 320, 1440 / 900])(
  'frames boots, helmet and return ship outside the controls at aspect %s',
  (aspect) => {
    for (const distance of [5.1, 6.8, 35, 950]) {
      const { pose, flight, up, boots, draw, walker } = outside(18, 102, distance)
      for (const heading of [90, 180, 270]) {
        walker.heading = heading
        const project = draw(aspect)
        const foot = project(boots)
        const helmet = project(boots.clone().addScaledVector(up, 2.03))
        expect(foot.depth).toBeGreaterThan(1)
        expect(foot.y).toBeLessThan(aspect < 1 ? 0.56 : 0.8)
        expect(foot.x).toBeGreaterThan(0.44)
        expect(foot.x).toBeLessThan(0.59)
        expect(helmet.y).toBeGreaterThan(0.1)
        expect(helmet.y).toBeLessThan(foot.y - 0.07)
        if (heading !== 270) continue
        const ship = project(flight.ship.position)
        expect(ship.x).toBeGreaterThan(0.45)
        expect(ship.x).toBeLessThan(0.56)
        expect(ship.y).toBeGreaterThan(0.09)
        expect(ship.y).toBeLessThan(helmet.y)
        const mast = flight.ship.position.clone().addScaledVector(up, 8.6)
        expect(project(mast).y).toBeGreaterThan(0)
        const framed = structuredClone(pose)
        protect(pose, flight)
        expect(pose).toEqual(framed)
      }
    }
  },
)

test.each([
  [390, 844],
  [568, 320],
  [1440, 900],
])(
  'leaves the moving boots and pack clear at %i × %i, including the closest permitted stance',
  (width, height) => {
    vi.stubGlobal('window', { innerWidth: width })
    try {
      const { boots, spin, up, pose, draw } = outside(18, 102, 5.1)
      const east = new Vector3(-Math.sin(102 * rad), Math.cos(102 * rad), 0).applyQuaternion(spin)
      const right = east.clone().cross(up)
      for (const pitch of [-1.4, 0, 1.4]) {
        const project = draw(width / height, 0, pitch, 120)
        expect(pose.fov).toBeLessThanOrEqual(120)
        for (const side of [-1, 1])
          for (const [h, x, z] of [
            [0, 0.24, -0.46],
            [1.2, 0.48, -0.32],
            [2.03, 0.19, -0.25],
          ] as const) {
            const point = boots
              .clone()
              .addScaledVector(up, h)
              .addScaledVector(right, side * x)
              .addScaledVector(east, z)
            const screen = project(point)
            expect(screen.depth).toBeGreaterThan(0)
            expect(screen.y).toBeGreaterThan(0.1)
            expect(screen.y).toBeLessThan(width < height ? 0.62 : 0.9)
            const left = width < height ? 0 : Math.min(0.39, 344 / width)
            const pad = width < height ? 0 : Math.min(0.39, 244 / width)
            expect(screen.x).toBeGreaterThan(left)
            expect(screen.x).toBeLessThan(1 - pad)
          }
      }
    } finally {
      vi.unstubAllGlobals()
    }
  },
)

test('clears the real surface on slopes, across the seam and at the poles, even at the look limits', () => {
  for (const [lat, lon, id] of [
    [-90, 0, 'earth'],
    [90, 180, 'moon'],
    [13, 136, 'mars'],
    [23, -179.999, 'moon'],
  ] as const) {
    const { pose, flight, spin, draw } = outside(lat, lon, 62, id)
    const { body } = flight.primary
    for (const yaw of [-1.7, 0, 2.8])
      for (const pitch of [-1.55, 0, 1.55])
        for (const fov of [30, 120]) {
          draw(390 / 844, yaw, pitch, fov)
          const eye = new Vector3().copy(pose.position).applyQuaternion(spin.clone().invert())
          const height = eye.length() - body.radius - surface.height(body, eye.normalize())
          expect(height).toBeGreaterThan(2)
          expect(new Quaternion().copy(pose.attitude).length()).toBeCloseTo(1, 10)
        }
  }
})
