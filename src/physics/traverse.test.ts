import { readFileSync } from 'node:fs'
import { expect, test, vi } from 'vitest'
import type { Coordinates, Surface, WalkPose } from '../core/contracts'
import { boardingRadius, gearRadius, radioRange, samplingRadius } from '../core/field'
import { practiceApproach } from '../flight/practiceApproach'
import { flightGround } from '../planet/flightGround'
import { offsetPoint, siteBearing, siteDistance } from '../planet/footing'
import { createLandingMap } from '../planet/landingMap'
import { solarSystem } from '../universe/sol'
import { createTraverse } from './traverse'

const system = solarSystem()
const moon = system.bodies.find((body) => body.id === 'moon')!
const deimos = system.bodies.find((body) => body.id === 'deimos')!
const ship = { bodyId: moon.id, latitude: 0, longitude: 0, altitude: 8 }
const flat = { height: () => 0 }
const idle = { forward: 0, turn: 0, strafe: 0, brisk: false }
const forward = { ...idle, forward: 1 }
const brisk = { ...forward, brisk: true }

function offset(from: Coordinates, bearing: number, metres: number, radius = moon.radius) {
  return offsetPoint(radius, from, bearing, metres, { latitude: 0, longitude: 0 })
}

function at(range: number): WalkPose {
  return { ...ship, ...offset(ship, 90, range), altitude: 0, heading: 90, distance: 42 }
}

test('walks from the sunlit Moon approach, restores in the field and returns by ship bearing', async () => {
  const surface = flightGround(1)
  const map = createLandingMap(surface)
  const start = await practiceApproach(
    system,
    { bodyId: moon.id, site: null },
    map,
    new AbortController().signal,
  )
  const { latitude, longitude } = map.read(moon, start.ship, start.time)
  const { height, hazard } = map.inspect(moon, { latitude, longitude })
  expect(hazard).toBe('')
  const lander = { bodyId: moon.id, latitude, longitude, altitude: height + 8 }
  const walk = createTraverse(moon, surface, map, lander)
  expect(walk.shipDistance).toBeCloseTo(6.8, 6)
  expect(siteBearing(lander, walk.pose)).toBeCloseTo(90, 5)
  expect(walk.canBoard).toBe(true)
  expect(walk.speed).toBe(0)
  const live = walk.pose
  for (let tick = 0; tick < 300; tick++) walk.step(1 / 60, forward)
  expect(walk.pose).toBe(live)
  expect(walk.blocked).toBe('')
  expect(walk.canBoard).toBe(false)
  expect(walk.pose.distance).toBeCloseTo(10, 1)
  expect(walk.pose.altitude).toBe(map.inspect(moon, walk.pose).height)
  expect(walk.pose.altitude).not.toBe(height)
  expect(siteDistance(moon.radius, walk.pose, offset(lander, 90, 17))).toBeLessThan(samplingRadius)
  const saved = Object.freeze({ ...walk.pose })
  walk.dispose()

  const back = createTraverse(moon, surface, map, lander, saved)
  expect(back.pose).toEqual(saved)
  expect(back.speed).toBe(0)
  back.face(back.shipBearing)
  expect(back.pose).toEqual({ ...saved, heading: back.shipBearing })
  for (let tick = 0; tick < 150; tick++) back.step(1 / 60, brisk)
  expect(back.canBoard).toBe(true)
  expect(back.shipDistance).toBeCloseTo(6.8, 1)
  expect(back.pose.distance).toBeCloseTo(20, 1)
  expect(back.stats()).toMatchObject({ steps: 150, distance: back.pose.distance })
  const stopped = { ...back.pose }
  back.step(1 / 60, idle)
  expect(back.speed).toBe(0)
  expect(back.pose).toEqual(stopped)
  back.dispose()
  map.dispose()
})

test('turn, face, strafe, reverse and analog input preserve an idle pose and cap diagonal speed', () => {
  const map = createLandingMap(flat)
  const walk = createTraverse(moon, flat, map, ship)
  const start = { ...walk.pose }
  walk.step(0.75, { ...idle, turn: 1 })
  expect(walk.pose.heading).toBeCloseTo(180)
  expect(walk.pose.distance).toBe(0)
  walk.face(-360)
  walk.step(1, { ...idle, strafe: 1 })
  expect(walk.shipDistance).toBeCloseTo(8.8, 5)
  expect(walk.speed).toBeCloseTo(2, 5)
  walk.step(1, { ...idle, strafe: -0.5 })
  expect(walk.speed).toBeCloseTo(1, 5)
  walk.face(450)
  walk.step(0.5, { ...idle, forward: -1 })
  expect(siteDistance(moon.radius, start, walk.pose)).toBeLessThan(1e-5)
  walk.step(1, { ...brisk, strafe: 1 })
  expect(walk.speed).toBeCloseTo(4, 5)
  expect(walk.pose.distance).toBeCloseTo(8, 5)
  expect(walk.pose.latitude).toBeLessThan(0)
  const rest = { ...walk.pose }
  walk.step(1, idle)
  walk.face(NaN)
  walk.step(Infinity, forward)
  walk.step(1, { ...forward, turn: NaN })
  expect(walk.pose).toEqual(rest)
  expect(walk.speed).toBe(0)
  walk.dispose()
  walk.step(1, brisk)
  walk.face(180)
  expect(walk.pose).toEqual(rest)
  expect(walk.stats().disposed).toBe(true)
  expect(map.inspect(moon, ship).hazard).toBe('')
  map.dispose()
})

test('the suit slows on small moons and in strong gravity', () => {
  const map = createLandingMap(flat)
  for (const body of [deimos, { ...moon, mu: 25 * moon.radius ** 2 }]) {
    const walk = createTraverse(body, flat, map, { ...ship, bodyId: body.id })
    walk.step(1, forward)
    const speed = walk.speed
    expect(speed).toBeGreaterThan(0)
    expect(speed).toBeLessThan(2)
    walk.step(1, brisk)
    expect(walk.speed).toBeCloseTo(2 * speed, 5)
    expect(walk.speed).toBeLessThan(Math.sqrt(body.mu / body.radius))
    walk.dispose()
  }
  map.dispose()
})

test('climbs a moderate grade, stops short of a drop and can backtrack', () => {
  const surface: Surface = {
    height: (body, p) => {
      const east = body.radius * p.y
      return Math.max(0, east - 8) * 0.25 - (east >= 22 ? 1 : 0)
    },
  }
  const map = createLandingMap(surface)
  const walk = createTraverse(moon, surface, map, ship)
  walk.step(8, brisk)
  expect(walk.blocked).toMatch(/steep/)
  expect(walk.speed).toBe(0)
  expect(walk.shipDistance).toBeGreaterThan(20)
  expect(walk.shipDistance).toBeLessThan(22)
  expect(walk.pose.altitude).toBeCloseTo((walk.shipDistance - 8) * 0.25, 5)
  expect(walk.pose.distance).toBeGreaterThan(walk.shipDistance - 6.8)
  const edge = at(22)
  const unsafe = { ...edge, altitude: map.inspect(moon, edge).height }
  expect(() => createTraverse(moon, surface, map, ship, unsafe)).toThrow(RangeError)
  walk.step(4, { ...brisk, forward: -1 })
  expect(walk.canBoard).toBe(true)
  expect(walk.pose.altitude).toBe(0)
  walk.dispose()
  map.dispose()
})

test('stops at the dry edge of the real Earth mask and rejects a restore beyond it', async () => {
  const earth = system.bodies.find((body) => body.id === 'earth')!
  const map = createLandingMap(flat)
  vi.stubGlobal(
    'fetch',
    async () => new Response(new Uint8Array(readFileSync('public/approach.bin'))),
  )
  try {
    await map.prepare(earth)
    // Follow a parallel from inland North Carolina towards the Atlantic.
    const latitude = 35
    let dry = -79
    let sea = -60
    for (let i = 0; i < 32; i++) {
      const longitude = (dry + sea) / 2
      if (map.inspect(earth, { latitude, longitude }).hazard) sea = longitude
      else dry = longitude
    }
    const coast = { latitude, longitude: dry }
    const lander = { ...ship, bodyId: earth.id, ...offset(coast, 270, 20, earth.radius) }
    const walk = createTraverse(earth, flat, map, lander)
    walk.step(10, brisk)
    expect(walk.blocked).toMatch(/shoreline/)
    expect(walk.shipDistance).toBeCloseTo(20, 0)
    expect(map.inspect(earth, walk.pose).hazard).toBe('')
    const offshore = { ...walk.pose, latitude, longitude: sea }
    expect(() => createTraverse(earth, flat, map, lander, offshore)).toThrow(RangeError)
    const back = createTraverse(earth, flat, map, lander, walk.pose)
    back.face(back.shipBearing)
    back.step(3, brisk)
    expect(back.canBoard).toBe(true)
    walk.dispose()
    back.dispose()
  } finally {
    vi.unstubAllGlobals()
    map.dispose()
  }
})

test('a long input stops at radio range, accepts a return course and never penetrates the gear', () => {
  const map = createLandingMap(flat)
  const walk = createTraverse(moon, flat, map, ship)
  walk.step(260, brisk)
  expect(walk.shipDistance).toBeLessThanOrEqual(radioRange)
  expect(walk.shipDistance).toBeGreaterThan(radioRange - 0.21)
  expect(walk.blocked).toMatch(/Radio/)
  expect(walk.speed).toBe(0)
  const end = { ...walk.pose }
  walk.step(1, brisk)
  expect(walk.pose).toEqual(end)
  walk.face(walk.shipBearing)
  walk.step(260, brisk)
  expect(walk.shipDistance).toBeGreaterThanOrEqual(gearRadius)
  expect(walk.shipDistance).toBeLessThan(gearRadius + 0.21)
  expect(walk.canBoard).toBe(true)
  expect(walk.blocked).toMatch(/gear/)
  expect(walk.speed).toBe(0)
  walk.step(1.5, { ...idle, turn: -1 })
  walk.step(1, brisk)
  expect(walk.blocked).toBe('')
  expect(walk.canBoard).toBe(false)
  walk.dispose()
  map.dispose()
})

test('the swept step cannot skim through a gear foot between valid endpoints', () => {
  const map = createLandingMap(flat)
  const middle = offset(ship, 0, gearRadius - 0.0005)
  const start = { ...at(10), ...offset(middle, 270, 0.1) }
  const walk = createTraverse(moon, flat, map, ship, start)
  expect(walk.shipDistance).toBeGreaterThan(gearRadius)
  expect(siteDistance(moon.radius, ship, offset(start, 90, 0.2))).toBeGreaterThan(gearRadius)
  walk.step(0.05, brisk)
  expect(walk.blocked).toMatch(/gear/)
  expect(walk.pose).toEqual(start)
  walk.dispose()
  map.dispose()
})

test('egress on a large world faces outward at a polar ship and across the date line', () => {
  const body = { ...moon, radius: 1e8, mu: 2e16 }
  const map = createLandingMap(flat)
  for (const latitude of [-90, 0, 90]) {
    const anchor = { ...ship, latitude, longitude: 179.9999999 }
    const walk = createTraverse(body, flat, map, anchor)
    expect(walk.shipDistance).toBeCloseTo(6.8, 5)
    expect(walk.pose.heading).toBe((walk.shipBearing + 180) % 360)
    walk.step(2, brisk)
    expect(walk.shipDistance).toBeCloseTo(14.8, 4)
    walk.face(walk.shipBearing)
    walk.step(2, brisk)
    expect(walk.canBoard).toBe(true)
    walk.dispose()
  }
  map.dispose()
})

test.each([-90, -89.9999999, 0, 89.9999999, 90])(
  'restores exact coordinates at latitude %s, follows a great circle and returns',
  (latitude) => {
    const map = createLandingMap(flat)
    const saved = { ...at(10), latitude, longitude: latitude < 0 ? -180 : 180, heading: 37.5 }
    const anchor = { ...ship, ...offset(saved, saved.heading + 180, 12) }
    const walk = createTraverse(moon, flat, map, anchor, saved)
    walk.step(1, idle)
    expect(walk.pose).toEqual(saved)
    const target = offset(saved, saved.heading, 40)
    for (let i = 0; i < 600; i++) walk.step(1 / 60, brisk)
    expect(siteDistance(moon.radius, walk.pose, target)).toBeLessThan(0.0001)
    expect(walk.shipDistance).toBeCloseTo(52, 4)
    expect(walk.pose.longitude).toBeGreaterThanOrEqual(-180)
    expect(walk.pose.longitude).toBeLessThan(180)
    walk.face(walk.shipBearing)
    walk.step(11.5, brisk)
    expect(walk.shipDistance).toBeCloseTo(6, 4)
    expect(walk.canBoard).toBe(true)
    walk.dispose()
    map.dispose()
  },
)

test('accepts inclusive limits, rejects unsafe or corrupted saved poses without relocating them', () => {
  const map = createLandingMap(flat)
  const resume = (saved: WalkPose) => createTraverse(moon, flat, map, ship, saved)
  for (const range of [gearRadius, boardingRadius, radioRange]) {
    const saved = { ...at(range), latitude: -0, heading: -0 }
    const walk = resume(saved)
    expect(walk.pose).toEqual(saved)
    expect(walk.canBoard).toBe(range <= boardingRadius)
    walk.dispose()
  }
  for (const invalid of [
    { bodyId: 'mars' },
    { latitude: 91 },
    { latitude: NaN },
    { longitude: -181 },
    { longitude: Infinity },
    { altitude: 1 },
    { altitude: NaN },
    { heading: -1 },
    { heading: 360 },
    { heading: NaN },
    { distance: -1 },
    { distance: Infinity },
    at(gearRadius - 0.01),
    at(radioRange + 0.01),
  ])
    expect(() => resume({ ...at(10), ...invalid })).toThrow(RangeError)
  expect(() => createTraverse(deimos, flat, map, ship)).toThrow(RangeError)
  map.dispose()
  expect(() => resume(at(10))).toThrow(RangeError)
  expect(() => createTraverse(moon, flat, map, ship)).toThrow(/No safe ground/)
})
