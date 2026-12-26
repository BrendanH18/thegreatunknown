import { expect, it } from 'vitest'
import type { Burn, PathPoint, State, Vec3 } from '../core/contracts'
import { solarSystem } from '../universe'
import { createDynamics, propagate } from './index'
import { capture, departure, epoch } from './lunar.fixture'

const sol = solarSystem()
const sphere = { height: () => 0 }
const mu = 3.986004418e14
const single = { star: sol.star, companions: [], bodies: [{ ...sol.bodies[0]!, mu, radius: 6e6 }] }
const norm = ({ x, y, z }: Vec3) => Math.hypot(x, y, z)
const sub = (a: Vec3, b: Vec3) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z })
const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z
const cross = (a: Vec3, b: Vec3) => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
})
const circle: State = {
  position: { x: 7e6, y: 0, z: 0 },
  velocity: { x: 0, y: Math.sqrt(mu / 7e6), z: 0 },
}
const period = (2 * Math.PI * 7e6) / circle.velocity.y
const node: Burn = { time: 800, prograde: 20, normal: 200, radial: 120 }

function density(points: readonly PathPoint[]) {
  expect(points.length).toBeLessThanOrEqual(2048)
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!,
      b = points[i]!
    const roundoff = Number.EPSILON * Math.max(Math.abs(a.time), Math.abs(b.time))
    if (!(b.time >= a.time && b.time - a.time <= 86400 + roundoff))
      throw Error('Invalid time spacing')
    if (a.frameId !== b.frameId) expect(b.time).toBe(a.time)
    else if (norm(sub(b.position, a.position)) > 0.052 * norm(a.position))
      throw Error('Excessive chord length')
  }
}

it('plots one complete circular orbit and extends to a node on a later revolution', () => {
  const d = createDynamics(single, sphere)
  const { points, closest } = d.predict(circle, 'sun', 10, null, [])
  expect(closest).toBeNull()
  expect(points.length).toBeGreaterThan(120)
  density(points)
  expect(points.at(-1)!.time).toBeCloseTo(10 + period, 8)
  expect(norm(sub(points.at(-1)!.position, circle.position))).toBeLessThan(1e-5)
  const later = d.predict(circle, 'sun', 0, 'unknown', [{ ...node, time: period + 200 }])
  expect(later.closest).toBeNull()
  expect(later.points.at(-1)!.time).toBeGreaterThan(2 * period)
  expect(d.stats()).toMatchObject({ predictionEnd: 'horizon', predictionBurns: 1 })
})

it('uses each pre-burn velocity, new plane and perpendicular outward axis', () => {
  const d = createDynamics(single, sphere)
  const nodes = [node, { time: 1550, normal: -50, radial: 35, prograde: -20 }]
  const { points } = d.predict(circle, 'sun', 0, null, nodes)
  density(points)
  for (const burn of nodes) {
    const pair = points.filter((p) => p.time === burn.time)
    expect(pair).toHaveLength(2)
    const { position: r, velocity: v } = pair[0]!
    expect(pair[1]!.position).toEqual(r)
    const dv = sub(pair[1]!.velocity, v)
    const h = cross(r, v)
    const outward = cross(v, h)
    expect(dot(dv, v) / norm(v)).toBeCloseTo(burn.prograde, 9)
    expect(dot(dv, h) / norm(h)).toBeCloseTo(burn.normal, 9)
    expect(dot(dv, outward) / norm(outward)).toBeCloseTo(burn.radial, 9)
  }
  expect(points.find((p) => p.time === 1550)!.position.z).toBeGreaterThan(1e5)
})

it.each([1, 1.8])('resolves periapsis and a long escape, e=%d', (eccentricity) => {
  const d = createDynamics(single, sphere)
  const orbit = {
    periapsis: 7e6,
    eccentricity,
    inclination: 0.5,
    ascendingNode: 1,
    argumentOfPeriapsis: 0.3,
    meanAnomaly: 0,
    epoch: 1234,
  }
  const ship = structuredClone(circle)
  propagate(orbit, mu, 0, ship)
  const { points, closest } = d.predict(ship, 'sun', 0, 'sun', [])
  density(points)
  expect(closest!.time).toBeCloseTo(1234, 7)
  expect(closest!.distance).toBeCloseTo(7e6, 5)
  expect(points.some((p) => p.time === closest!.time)).toBe(true)
  const end = points.at(-1)!
  expect(end.time).toBeGreaterThanOrEqual(30 * 86400)
  propagate(orbit, mu, end.time, ship)
  expect(norm(sub(ship.position, end.position)) / norm(ship.position)).toBeLessThan(1e-10)
})

it('refines against the moving Moon outside its SOI', () => {
  const d = createDynamics(sol, sphere)
  const { points, closest } = d.predict(departure, 'earth', epoch, 'moon', [])
  const nearest = points.find((p) => p.time === closest!.time)!
  expect(nearest.time).toBeGreaterThan(epoch)
  expect(nearest.time).toBeLessThan(points.at(-1)!.time)
  d.sample(nearest.time)
  const moon = d.frame('moon')
  const r = sub(nearest.position, moon.position)
  expect(norm(r)).toBeCloseTo(closest!.distance, 6)
  expect(Math.abs(dot(r, sub(nearest.velocity, moon.velocity)) / norm(r))).toBeLessThan(1e-6)
})

it('patches entry and exit continuously, then captures on a third impulse', () => {
  const d = createDynamics(sol, sphere)
  const flyby = d.predict(departure, 'earth', epoch, 'moon', capture.slice(0, 2))
  density(flyby.points)
  const patches = flyby.points.filter((p, i, all) => i > 0 && p.frameId !== all[i - 1]!.frameId)
  expect(patches.map((p) => p.frameId)).toEqual(['moon', 'earth'])
  for (const after of patches) {
    const before = flyby.points[flyby.points.indexOf(after) - 1]!
    const [earth, moon] = after.frameId === 'earth' ? [after, before] : [before, after]
    d.sample(after.time)
    const offset = d.frame('moon')
    expect(norm(sub(sub(earth.position, offset.position), moon.position))).toBeLessThan(1e-6)
    expect(norm(sub(sub(earth.velocity, offset.velocity), moon.velocity))).toBeLessThan(1e-9)
    expect(norm(moon.position)).toBeCloseTo(d.sources.find((s) => s.body.id === 'moon')!.soi, 4)
  }
  expect(flyby.closest!.time - epoch).toBeCloseTo(300949.259, 2)
  expect(flyby.closest!.distance).toBeCloseTo(7992113, -1)
  const path = d.predict(departure, 'earth', epoch, 'moon', capture)
  density(path.points)
  expect(d.stats()).toMatchObject({
    predictionEnd: 'horizon',
    predictionPoints: path.points.length,
    predictionBurns: 3,
  })
  const lunar = path.points.filter((p) => p.time >= capture[2]!.time)
  expect(lunar.length).toBeGreaterThan(120)
  expect(
    lunar.every((p) => p.frameId === 'moon' && norm(p.position) > 5e6 && norm(p.position) < 12e6),
  ).toBe(true)
  expect(norm(sub(lunar.at(-1)!.position, lunar[0]!.position))).toBeLessThan(0.01)
})

it('stops at body-fixed relief through atmosphere before a later burn', () => {
  const d = createDynamics(sol, { height: () => 500 })
  const state = { position: { x: 6.6e6, y: 0, z: 0 }, velocity: { x: -4000, y: 0, z: 0 } }
  const path = d.predict(state, 'earth', 0, 'earth', [node])
  const hit = path.points.at(-1)!
  expect(hit.time).toBeLessThan(60)
  expect(hit.position.x).toBeCloseTo(6371008.4 + 500, 5)
  expect(path.closest).toEqual({ time: hit.time, distance: hit.position.x })
  expect(d.stats()).toMatchObject({ predictionEnd: 'surface', predictionBurns: 0 })
  expect(d.predict(hit, 'earth', hit.time, null, []).points).toHaveLength(1)
})

it('bounds work even for distant nodes', () => {
  const d = createDynamics(single, sphere)
  const future = { ...node, time: 1e9 }
  const path = d.predict(circle, 'sun', 0, 'sun', [future])
  density(path.points)
  expect(path.points.length).toBeGreaterThanOrEqual(2044)
  expect(d.stats()).toMatchObject({
    predictionEnd: 'pointLimit',
    predictionPoints: path.points.length,
    predictionBurns: 0,
  })
  const distant = d.predict({ ...circle, velocity: { x: 0, y: 15000, z: 0 } }, 'sun', 0, null, [
    future,
  ])
  expect(distant.points.at(-1)!.time).toBe(730 * 86400)
  expect(d.stats().predictionEnd).toBe('timeLimit')
})

it('isolates both flight trees, inputs and past trajectories on success, error and disposal', () => {
  const d = createDynamics(sol, sphere)
  d.sample(123)
  d.presentation.sample(456)
  const before = structuredClone([d.sources, d.presentation.sources, departure, capture])
  const path = d.predict(departure, 'earth', epoch, 'moon', capture)
  const saved = structuredClone(path)
  d.predict(departure, 'earth', 0, null, [])
  const radial = { position: { x: 7e6, y: 0, z: 0 }, velocity: { x: -1, y: 0, z: 0 } }
  expect(() => d.predict(radial, 'earth', 0, null, [{ ...node, time: 10 }])).toThrow(RangeError)
  expect(d.stats().predictionEnd).toBe('error')
  for (const nodes of [
    [node, node],
    [node, { ...node, time: 5 }],
    [{ ...node, time: 0 }],
    [{ ...node, time: NaN }],
    [{ ...node, normal: Infinity }],
    [{ ...node, radial: NaN }],
    [{ ...node, prograde: -Infinity }],
  ]) {
    expect(() => d.predict(departure, 'earth', 0, null, nodes)).toThrow(RangeError)
  }
  expect([d.sources, d.presentation.sources, departure, capture]).toEqual(before)
  expect(path).toEqual(saved)
  d.dispose()
  expect(() => d.predict(departure, 'earth', 0, null, [])).toThrow(RangeError)
})
