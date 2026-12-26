import { expect, test } from 'vitest'
import type { Surface } from '../core/contracts'
import { solarSystem } from '../universe'
import { createBoundary } from './boundary'
import { createEphemeris, switchFrame } from './ephemeris'

const sol = solarSystem()
const radius = 1e6
const zero = { x: 0, y: 0, z: 0 }
const target = {
  ...sol.bodies.find((b) => b.id === 'earth')!,
  radius,
  pole: { ...zero, z: 1 },
  primeMeridian: 0,
  spinRate: 0,
  mass: 1e12,
  orbit: {
    epoch: 0,
    meanAnomaly: 0,
    eccentricity: 0,
    inclination: 0,
    ascendingNode: 0,
    argumentOfPeriapsis: 0,
    periapsis: 1e9,
  },
}
const system = { ...sol, bodies: [sol.bodies[0]!, target] }
const sphere = { height: () => 0 }
const boundary = () => createBoundary(system, target.id, sphere, 0)

// One pad directly over the south pole.
function pose(gap: number, descent = 0) {
  return {
    position: { x: 3, y: 3, z: -radius - 8 - gap },
    velocity: { ...zero, z: descent },
    attitude: { ...zero, w: 1 },
    angularVelocity: { ...zero },
    frameId: target.id,
  }
}

test('fast polar pass returns the safe side of the first bracket without advancing the trial', () => {
  const trial = boundary()
  const arc = { padAcceleration: 0, sample: (t: number) => pose(2000 - 12000 * t, 12000) }
  const hit = trial.sweep(arc, 0, 1)
  const exact = 1970 / 12000
  expect(hit.outcome).toBe('enter')
  expect(hit.seconds).toBeLessThanOrEqual(exact)
  expect(hit.seconds + hit.bracketSeconds).toBeGreaterThanOrEqual(exact)
  expect(hit.padClearance).toBeGreaterThan(30)
  expect(hit.padClearance).toBeLessThanOrEqual(30.0001)
  expect(hit.altitude).toBeCloseTo(38, 3)
  expect(hit.centreClearance).toBe(hit.altitude)
  expect(hit).toBe(trial.stats())
})

test('a half turn places the opposite pads over the north pole at a nonzero epoch', () => {
  const trial = createBoundary(system, target.id, { height: (_, u) => 20 * u.z }, 20)
  function sample(t: number) {
    const p = pose(100 - 100 * t)
    p.position.z *= -1
    p.velocity.z = -100
    p.attitude = { ...zero, x: 1, w: 0 }
    return p
  }
  const hit = trial.sweep({ sample, padAcceleration: 0 }, 21074220, 1)
  expect(hit.outcome).toBe('enter')
  expect(hit.seconds).toBeCloseTo(0.5, 5)
  expect(hit.altitude).toBeCloseTo(58, 3)
  expect(hit.centreClearance).toBeCloseTo(38, 3)
})

test('two brief grazing passes and a near miss between clear endpoints', () => {
  for (const miss of [false, true]) {
    const sample = (t: number) => {
      const p = pose(miss ? 30.001 : 29.999999)
      p.position.x = 4000 * t - 1100
      p.velocity.x = 4000
      return p
    }
    const hit = boundary().sweep({ padAcceleration: 0, sample }, 0, 1)
    expect(hit.outcome).toBe(miss ? 'clear' : 'enter')
    if (!miss) {
      const offset = Math.sqrt((radius + 30.25) ** 2 - (radius + 30.249999) ** 2)
      const exact = (1100 - 3 - offset) / 4000
      expect(hit.seconds).toBeLessThanOrEqual(exact)
      expect(hit.seconds + hit.bracketSeconds).toBeGreaterThanOrEqual(exact)
    }
  }
})

test('stationary ship intercepted by the first of two retrograde rotating ridges', () => {
  const spinRate = -0.001
  const rotating = { ...system, bodies: [system.bodies[0]!, { ...target, spinRate }] }
  const ridge: Surface = {
    height(_, u) {
      const y = radius * u.y
      return Math.max(0, 22 - Math.abs(y - 170), 60 - Math.abs(y - 730))
    },
  }
  const trial = createBoundary(rotating, target.id, ridge, radius)
  const ship = pose(0)
  ship.position = { x: radius + 45, y: 0, z: 0 }
  const arc = { padAcceleration: 1.01, sample: () => ship }
  const hit = trial.sweep(arc, 0.05, 1)
  expect(hit.outcome).toBe('enter')
  // Leading pad is 3 m ahead and needs 11.75 m of relief at y = 159.75 m.
  expect(hit.seconds).toBeCloseTo(0.10675, 4)
  expect(hit.altitude).toBe(45)
  expect(hit.centreClearance).toBeGreaterThan(33)
  expect(hit.padClearance).toBeCloseTo(30, 3)
})

test('translate a parent-frame arc even when the surface lies outside the SOI', () => {
  const tree = createEphemeris(system)
  expect(tree.sources[1]!.soi).toBeLessThan(radius)
  function sample(t: number) {
    tree.sample(t)
    const ship = pose(100 - 100 * t, 100)
    switchFrame(ship, tree.frame(target.id), tree.frame('sun'), ship)
    ship.frameId = 'sun'
    return ship
  }
  const hit = boundary().sweep({ padAcceleration: 0, sample }, 0, 1)
  expect(hit.outcome).toBe('enter')
  expect(hit.seconds).toBeCloseTo(0.7, 5)
})

test('a missed handoff holds in place, departures need every pad above 40 m and separating', () => {
  const trial = boundary()
  for (const gap of [-1, 0, 29, 30]) {
    const ship = pose(gap, 10)
    const initial = structuredClone(ship)
    const arc = { padAcceleration: 0, sample: () => ship }
    expect(trial.sweep(arc, 0, 1)).toMatchObject({ outcome: 'hold', seconds: 0 })
    expect(trial.departure(ship, 0).outcome).toBe('hold')
    expect(ship).toEqual(initial)
  }
  for (const gap of [30, 35, 40, 40.001]) {
    for (const speed of [1, 0, -0.0001]) {
      const ship = pose(gap, speed)
      const result = trial.departure(ship, 0)
      expect(result.outcome).toBe(gap > 40 && speed < 0 ? 'release' : 'hold')
      ship.angularVelocity.x = 1
      expect(trial.departure(ship, 0).outcome).toBe('hold')
    }
  }
})

test('a shallow climb over rising terrain is insufficient for release', () => {
  const trial = createBoundary(
    system,
    target.id,
    { height: (_, u) => (radius * u.x) / 2 },
    radius / 2,
  )
  const ship = pose(50, -0.01)
  ship.velocity.x = 1
  expect(trial.departure(ship, 0).outcome).toBe('hold')
  ship.velocity.z = -1
  expect(trial.departure(ship, 0).outcome).toBe('release')
})

test('do not release a suspended co-rotating craft or advance through an unresolved cliff', () => {
  const spinRate = 0.001
  const rotating = { ...system, bodies: [system.bodies[0]!, { ...target, spinRate }] }
  const ship = pose(0)
  ship.position = { x: radius + 60, y: 0, z: 0 }
  ship.velocity.y = spinRate * ship.position.x
  ship.angularVelocity.z = spinRate
  const trial = createBoundary(rotating, target.id, sphere, radius / 2)
  expect(trial.departure(ship, 0).outcome).toBe('hold')
  ship.velocity.x = 0.01
  expect(trial.departure(ship, 0).outcome).toBe('release')

  // A 2 m wide peak directly under the ship, missed by all four pad rays.
  const cliff = createBoundary(
    system,
    target.id,
    {
      height: (_, u) => Math.max(0, 61 - 61 * radius * Math.abs(u.y)),
    },
    61 * radius,
  )
  ship.velocity = { ...zero, x: 0.01 }
  ship.angularVelocity = { ...zero }
  expect(boundary().departure(ship, 0).outcome).toBe('release')
  expect(cliff.departure(ship, 0).outcome).toBe('hold')
  ship.velocity.x = 0
  expect(cliff.sweep({ padAcceleration: 0, sample: () => ship }, 0, 1)).toMatchObject({
    outcome: 'incomplete',
    reason: 'envelope',
    seconds: 0,
  })
})

test('the first handoff changes ownership once, then a full climb permits another descent', () => {
  const trial = boundary()
  const arc = { padAcceleration: 0, sample: (t: number) => pose(50 - 30 * t, 30) }
  const first = trial.sweep(arc, 0, 1)
  expect(first.outcome).toBe('enter')
  const t = first.seconds
  expect(trial.departure(arc.sample(t), t).outcome).toBe('hold')
  expect(trial.departure(pose(39, -5), t + 2).outcome).toBe('hold')
  expect(trial.departure(pose(50, -5), t + 5).outcome).toBe('release')
  expect(trial.sweep(arc, t + 10, 1)).toMatchObject({ outcome: 'enter', seconds: t })
})

test('reject missing data, absent bounds, failed refinement and exhausted work without a partial commit', () => {
  const trial = boundary()
  const ship = pose(50, 100)
  const initial = structuredClone(ship)
  const sample = (t: number) => (t === 0 ? ship : pose(50 - t * 100, 100))
  const arc = { padAcceleration: 0, sample }
  const rejected = { outcome: 'incomplete', seconds: 0 }
  expect(trial.sweep(arc, 0, 1, 2)).toMatchObject({ ...rejected, probes: 2, reason: 'budget' })
  expect(
    trial.sweep({ ...arc, sample: (t) => (t === 0.5 ? null : sample(t)) }, 0, 1),
  ).toMatchObject(rejected)
  expect(trial.sweep({ ...arc, padAcceleration: NaN }, 0, 1)).toMatchObject(rejected)
  for (const unknown of [
    createBoundary(system, target.id, sphere),
    createBoundary(system, target.id, { height: () => NaN }, 1),
  ])
    expect(unknown.sweep(arc, 0, 1)).toMatchObject(rejected)
  const barelyClear = pose(30 + 1e-9)
  expect(trial.sweep({ ...arc, sample: () => barelyClear }, 0, 1)).toMatchObject({
    ...rejected,
    reason: 'precision',
  })
  // A valid but uselessly loose bound cannot certify even the smallest leaf.
  expect(trial.sweep({ ...arc, padAcceleration: 1e34 }, 0, 1)).toMatchObject({
    ...rejected,
    reason: 'refinement',
  })
  expect(ship).toEqual(initial)
  expect(trial.sweep(arc, 0, 1).outcome).toBe('enter')
  expect(() => trial.departure({ ...ship, frameId: 'unknown' }, 0)).toThrow(RangeError)
  expect(trial.stats()).toMatchObject(rejected)
})
