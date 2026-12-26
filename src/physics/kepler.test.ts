import { expect, it } from 'vitest'
import type { State } from '../core/contracts'
import { createRandom } from '../core/random'
import { describe as elements, propagate } from './conics'
import { coast, empty } from './integration'
import { conic, kepler, nextApoapsis, nextPeriapsis } from './kepler'
import { lambert } from './lambert'
import { cross, inner, norm, sub, times, unit, vec } from './vectors'

const mu = 3.986004418e14
const turn = 2 * Math.PI
const distance = (a: State, b: State) => norm(sub(a.position, b.position))

// The flight solver only runs forwards. Fly the past with the velocity reversed.
function reference(start: State, seconds: number) {
  const sign = Math.sign(seconds)
  let state = { position: { ...start.position }, velocity: times(start.velocity, sign) }
  let left = Math.abs(seconds)
  while (left > 0) {
    const r = norm(state.position)
    const limit = (0.2 * r) / Math.max(norm(state.velocity), Math.sqrt(mu / r))
    const dt = Math.min(left, limit)
    const next = empty()
    coast(state, mu, dt, next)
    state = next
    left -= dt
  }
  return { position: state.position, velocity: times(state.velocity, sign) }
}

const orbits: [string, State][] = [
  ['circle', { position: vec(6.778e6), velocity: vec(0, Math.sqrt(mu / 6.778e6)) }],
  ['transfer ellipse', { position: vec(6.778e6, 1e5), velocity: vec(200, 10_700, 900) }],
  ['hyperbola', { position: vec(7e6, -2e6, 1e6), velocity: vec(3000, 12_500, 400) }],
  ['inbound escape', { position: vec(3e8, 2e7), velocity: vec(-3000, 200, 90) }],
]

it.each(orbits)('matches the flight solver along a whole %s', (_, start) => {
  for (const seconds of [1, 900, 40_000, 260_000, -20_000]) {
    const actual = kepler(start, mu, seconds)
    const expected = reference(start, seconds)
    const scale = norm(expected.position)
    expect(distance(actual, expected) / scale).toBeLessThan(1e-8)
    expect(norm(sub(actual.velocity, expected.velocity))).toBeLessThan(
      1e-7 * norm(expected.velocity),
    )
  }
})

// The element solver shares no formula with the universal one.
it.each([0, 1e-3, 0.3, 0.9, 0.99, 1 - 1e-6, 1 - 1e-12, 1, 1 + 1e-12, 1.01, 1.5, 8])(
  'agrees with the element solver in both directions at eccentricity %d',
  (eccentricity) => {
    const periapsis = 6.8e6
    const period = turn * Math.sqrt((periapsis / Math.max(0, 1 - eccentricity)) ** 3 / mu)
    const past = [4e5, 2e4, 300, 1].map((t) => -t)
    const times = [...past, 0, 1, 300, 2e4, 4e5].filter((t) => Math.abs(t) < period / 2)
    // Prograde and retrograde to the axes.
    for (const inclination of [0.4, 2.7]) {
      const orbit = {
        periapsis,
        eccentricity,
        inclination,
        ascendingNode: 1,
        argumentOfPeriapsis: 2,
        meanAnomaly: 0,
        epoch: 0,
      }
      const states = times.map((time) => {
        const out = empty()
        propagate(orbit, mu, time, out)
        return out
      })
      states.forEach((from, i) => {
        const shape = conic(from, mu)
        expect(shape.periapsis / periapsis).toBeCloseTo(1, 10)
        expect(shape.eccentricity).toBeCloseTo(eccentricity, 9)
        expect(Math.sign(shape.normal.z)).toBe(inclination < 1 ? 1 : -1)
        if (eccentricity) {
          const late = shape.sincePeriapsis - times[i]!
          expect(Math.abs(late)).toBeLessThan(1e-9 * (Math.abs(times[i]!) + 1e3))
        }
        states.forEach((to, j) => {
          const size = Math.max(norm(from.position), norm(to.position))
          const speed = Math.max(norm(from.velocity), norm(to.velocity))
          const seconds = times[j]! - times[i]!
          const end = kepler(from, mu, seconds)
          expect(distance(end, to) / size).toBeLessThan(1e-9)
          expect(norm(sub(end.velocity, to.velocity)) / speed).toBeLessThan(1e-9)
          if (seconds <= 0) return
          const arc = lambert(mu, from.position, to.position, seconds, shape.normal)!
          expect(norm(sub(arc.departure, from.velocity)) / speed).toBeLessThan(1e-8)
          expect(norm(sub(arc.arrival, to.velocity)) / speed).toBeLessThan(1e-8)
        })
      })
    }
  },
)

it('closes thousands of revolutions and rejects an unusable state', () => {
  const start = orbits[1]![1]
  const { period } = conic(start, mu)
  expect(distance(kepler(start, mu, period! * 4000), start)).toBeLessThan(5)
  expect(() => kepler({ position: vec(), velocity: vec(1) }, mu, 1)).toThrow(RangeError)
  expect(() => conic({ position: vec(1e7), velocity: vec(5) }, mu)).toThrow('Radial')
})

it('times both apsides from either side of the orbit', () => {
  const start = orbits[1]![1]
  const out = { periapsis: 0, apoapsis: null, period: null, eccentricity: 0, energy: 0 }
  elements(start, mu, out)
  for (const seconds of [0, 30_000, 200_000]) {
    const state = kepler(start, mu, seconds)
    const orbit = conic(state, mu)
    expect(orbit.periapsis).toBeCloseTo(out.periapsis, -1)
    expect(orbit.apoapsis! / out.apoapsis!).toBeCloseTo(1, 9)
    const low = kepler(state, mu, nextPeriapsis(orbit)!)
    const high = kepler(state, mu, nextApoapsis(orbit)!)
    expect(norm(low.position)).toBeCloseTo(orbit.periapsis, 0)
    expect(norm(high.position) / orbit.apoapsis!).toBeCloseTo(1, 9)
    expect(nextPeriapsis(orbit, orbit.period!)! - nextPeriapsis(orbit)!).toBeGreaterThan(0)
  }
  const escape = conic(orbits[3]![1], mu)
  const low = kepler(orbits[3]![1], mu, nextPeriapsis(escape)!)
  expect(norm(low.position) / escape.periapsis).toBeCloseTo(1, 8)
  expect(nextApoapsis(escape)).toBeNull()
  expect(nextPeriapsis(conic(orbits[2]![1], mu), 1e6)).toBeNull()
})

it('counts passages strictly after the delay, at an apsis and on a circle', () => {
  const { velocity } = orbits[1]![1]
  const low = { position: vec(6.778e6), velocity: vec(0, velocity.y, velocity.z) }
  const orbit = conic(low, mu)
  const period = orbit.period!
  expect(orbit.sincePeriapsis).toBe(0)
  expect(nextPeriapsis(orbit)).toBe(period)
  expect(nextPeriapsis(orbit, -1)).toBeCloseTo(0, 9)
  expect(nextApoapsis(orbit)).toBe(period / 2)
  expect(nextApoapsis(orbit, period / 2)).toBe(1.5 * period)
  const high = conic(kepler(low, mu, period / 2), mu)
  expect(Math.abs(high.sincePeriapsis) / period).toBeCloseTo(0.5, 9)
  expect(nextPeriapsis(high)! / period).toBeCloseTo(0.5, 9)
  // No apse line exists here. Take the present radius as periapsis.
  const round = conic(orbits[0]![1], mu)
  expect(round.sincePeriapsis).toBe(0)
  expect(round.apse).toEqual(vec(1))
  expect(nextApoapsis(round)).toBe(round.period! / 2)
})

it('never returns the excluded instant and finds passages before now', () => {
  const orbit = conic({ position: vec(6.778e6), velocity: vec(0, 7700) }, mu)
  const period = orbit.period!
  for (let n = 1; n < 50; n++) {
    const passage = n * period
    const ulp = 2 ** (Math.floor(Math.log2(passage)) - 52)
    expect(nextPeriapsis(orbit, passage)).toBe((n + 1) * period)
    expect(nextPeriapsis(orbit, passage - ulp)).toBe(passage)
    expect(nextPeriapsis(orbit, passage + ulp)).toBe((n + 1) * period)
  }
  const falling = conic(kepler(orbits[1]![1], mu, period / 2 + 10), mu)
  const last = nextApoapsis(falling)! - falling.period!
  expect(last).toBeLessThan(0)
  expect(nextApoapsis(falling, last - 1)).toBeCloseTo(last, 6)
  expect(nextPeriapsis(falling, -3 * falling.period!)).toBeLessThan(-2 * falling.period!)
})

it('solves Lambert arcs that arrive on time in both directions', () => {
  const random = createRandom(7)
  const spread = (scale: number) =>
    vec(random.next() - 0.5, random.next() - 0.5, random.next() - 0.5 + 1e-3).x * scale
  let solved = 0
  for (let i = 0; i < 400; i++) {
    const from = vec(spread(4e7) + 1e7, spread(4e7), spread(1e7))
    const to = vec(spread(8e8), spread(8e8), spread(1e8))
    const normal = unit(cross(from, to))
    const reference = i % 2 ? normal : vec(-normal.x, -normal.y, -normal.z)
    const seconds = 2e4 + 8e5 * random.next()
    const arc = lambert(mu, from, to, seconds, reference)
    if (!arc) continue
    const end = kepler({ position: from, velocity: arc.departure }, mu, seconds)
    expect(norm(sub(end.position, to)) / norm(to)).toBeLessThan(1e-6)
    expect(norm(sub(end.velocity, arc.arrival)) / norm(arc.arrival)).toBeLessThan(1e-5)
    expect(inner(cross(from, arc.departure), reference)).toBeGreaterThan(0)
    solved++
  }
  expect(solved).toBeGreaterThan(395)
  expect(lambert(mu, vec(1e7), vec(-4e8), 1e5, vec(0, 0, 1))).toBeNull()
  expect(lambert(mu, vec(1e7), vec(0, 1e8), 0, vec(0, 0, 1))).toBeNull()
})
