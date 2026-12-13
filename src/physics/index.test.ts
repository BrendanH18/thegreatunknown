import { expect, it } from 'vitest'
import type { Elements, Orbit, State, Vec3 } from '../core/contracts'
import { describe, propagate } from './index'

const unit: Elements = {
  periapsis: 1,
  eccentricity: 0,
  epoch: 0,
  meanAnomaly: 0,
  inclination: 0,
  ascendingNode: 0,
  argumentOfPeriapsis: 0,
}
const tilted = { ...unit, ascendingNode: 0.8, inclination: 2.1, argumentOfPeriapsis: -0.3 }
const mu = 3.986004418e14
const q = 7e6

function sample(orbit: Elements, gm = 1, time = 0): State {
  const out = { position: { x: NaN, y: NaN, z: NaN }, velocity: { x: NaN, y: NaN, z: NaN } }
  propagate(orbit, gm, time, out)
  return out
}

function inspect(state: State, gm: number) {
  const out: Orbit = { eccentricity: -1, energy: NaN, periapsis: -1, apoapsis: -1, period: -1 }
  describe(state, gm, out)
  return out
}

function vector(v: Vec3, [x, y, z]: readonly [number, number, number], tolerance = 5e-15) {
  expect(Math.hypot(v.x - x, v.y - y, v.z - z)).toBeLessThan(tolerance * Math.hypot(x, y, z))
}

it('maps the circular quarter turn, ascending node and polar periapsis into ecliptic axes', () => {
  const right = Math.PI / 2
  const circle = sample(unit, 1, right)
  vector(circle.position, [0, 1, 0])
  vector(circle.velocity, [-1, 0, 0])
  const polar = { ...unit, inclination: right, ascendingNode: right }
  const north = sample(polar)
  vector(north.position, [0, 1, 0])
  vector(north.velocity, [0, 0, 1])
  const overhead = sample({ ...polar, argumentOfPeriapsis: right })
  vector(overhead.position, [0, 0, 1])
  vector(overhead.velocity, [0, -1, 0])
})

it('reaches exact apses and preserves tiny nonzero eccentricity in diagnostics', () => {
  const apo = sample({ ...unit, eccentricity: 0.5, meanAnomaly: Math.PI })
  vector(apo.position, [-3, 0, 0])
  vector(apo.velocity, [0, -1 / Math.sqrt(6), 0])
  const tiny = inspect(
    { position: { x: 1, y: 0, z: 0 }, velocity: { x: 0, y: Math.sqrt(1 + 1e-10), z: 0 } },
    1,
  )
  expect(tiny.eccentricity).toBeCloseTo(1e-10, 15)
})

it('uses Barker time and never wraps either type of escape', () => {
  // q=1, mu=2 gives unit Barker rate. D=3, so D+D³/3=12.
  const parabolic = sample({ ...unit, eccentricity: 1, epoch: 1, meanAnomaly: 2 }, 2, 11)
  vector(parabolic.position, [-8, 6, 0])
  vector(parabolic.velocity, [-0.6, 0.2, 0])
  // H=ln(16) gives sinh(H)=255/32 and cosh(H)=257/32.
  const hyperbolic = sample({ ...unit, eccentricity: 2 }, 1, Math.log(16) - 255 / 16)
  vector(hyperbolic.position, [2 - 257 / 32, (-Math.sqrt(3) * 255) / 32, 0])
  vector(hyperbolic.velocity, [255 / 482, (Math.sqrt(3) * 257) / 482, 0])
})

// Offline independent oracle. 88-digit Decimal bisection on the original
// Kepler/Barker equations, direct conic coordinates, velocity via true
// anomaly, then three successive rotations. Full inputs and generator in
// src/physics/oracle.py. These fixtures include nonzero anomaly and epoch.
it.each([
  [
    0.61,
    -13000,
    [-15521504.56929988, -22900198.691632055, 8241932.649644432],
    [-1400.9991504934587, 112.98425184351149, -1853.015687657532],
  ],
  [
    1,
    14000,
    [-6207139.252884373, -45159743.70420819, 46183583.11800253],
    [-1213.8691911988242, -2755.6896067726016, 1793.8529793010075],
  ],
  [
    1.3,
    50000,
    [-5195952.350433301, -168000701.41573143, 193759584.1741727],
    [-335.9515775873138, -3078.807311580336, 3255.5970618443835],
  ],
] as const)('matches the independently rotated state for e=%d', (eccentricity, time, p, v) => {
  const orbit = { ...tilted, periapsis: q, eccentricity, epoch: 37, meanAnomaly: 0.16 }
  const state = sample(orbit, mu, time)
  vector(state.position, p)
  vector(state.velocity, v)
})

it('retains tiny mean anomaly on both adjacent doubles around one', () => {
  const orbit = { ...unit, meanAnomaly: 1e-24 }
  const lower = sample({ ...orbit, eccentricity: 1 - Number.EPSILON / 2 })
  vector(lower.position, [0.698340351683089, 1.098471025228997, 0])
  vector(lower.velocity, [-0.5967276560203035, 1.0864695423275355, 0])
  const upper = sample({ ...orbit, eccentricity: 1 + Number.EPSILON })
  vector(upper.position, [0.9556491017623212, 0.4211930590011129, 0])
  vector(upper.velocity, [-0.28518045870499287, 1.3541555474884468, 0])
})

it('matches a common near-parabolic passage before and after periapsis', () => {
  for (const eccentricity of [
    1 - 1e-12,
    1 - Number.EPSILON / 2,
    1,
    1 + Number.EPSILON,
    1 + 1e-12,
  ]) {
    const orbit = { ...unit, periapsis: q, eccentricity }
    for (const sign of [-1, 1]) {
      const state = sample(orbit, mu, ((sign * 4) / 3) * Math.sqrt((2 * q ** 3) / mu))
      // D=±1. The parabolic radius is 2q and the velocity is at 45 degrees.
      vector(state.position, [0, sign * 2 * q, 0], 2e-12)
      const speed = Math.sqrt(mu / (2 * q))
      vector(state.velocity, [-sign * speed, speed, 0], 2e-12)
    }
  }
})

it('tracks absolute time across 56 million orbits and resolves a long-period return', () => {
  const state = sample({ ...tilted, eccentricity: 0.5, meanAnomaly: 0.56, epoch: -4000 }, 1, 1e9)
  vector(state.position, [-0.49041716388975837, 0.44805713580279943, -1.1352836497792205], 1e-7)
  vector(state.velocity, [0.7895365781786758, 0.5394390716714094, 0.3258079293833683], 1e-7)
  // Exact power-of-two mean motion. A tiny anomaly would vanish if
  // added before removing whole turns from the elapsed time.
  const slow = { ...unit, eccentricity: 1 - 2 ** -32, meanAnomaly: 2 ** -48 }
  const period = 2 * Math.PI * 2 ** 48
  for (const t of [-period, period]) {
    const back = sample(slow, 1, t)
    const start = sample(slow)
    vector(back.position, [start.position.x, start.position.y, 0])
    vector(back.velocity, [start.velocity.x, start.velocity.y, 0])
    expect(back.position.y).toBeGreaterThan(1)
  }
})

it('conserves specific energy and the full angular momentum vector in three dimensions', () => {
  const sinI = Math.sin(tilted.inclination)
  for (const e of [0, 0.0167, 0.73, 1 - 1e-10, 1, 1 + 1e-10, 1.7, 10]) {
    const orbit = { ...tilted, periapsis: q, eccentricity: e }
    const h = Math.sqrt(mu * q * (1 + e))
    const energy = (mu * (e - 1)) / (2 * q)
    for (const t of [-1e6, -19, 0, 400, 20000, 1e6]) {
      const state = sample(orbit, mu, t)
      const { position: r, velocity: v } = state
      const actual = (v.x ** 2 + v.y ** 2 + v.z ** 2) / 2 - mu / Math.hypot(r.x, r.y, r.z)
      expect(Math.abs(actual - energy) / (mu / q)).toBeLessThan(2e-14)
      vector(
        { x: r.y * v.z - r.z * v.y, y: r.z * v.x - r.x * v.z, z: r.x * v.y - r.y * v.x },
        [
          h * sinI * Math.sin(tilted.ascendingNode),
          -h * sinI * Math.cos(tilted.ascendingNode),
          h * Math.cos(tilted.inclination),
        ],
        2e-12,
      )
      const info = inspect(state, mu)
      expect(Math.abs(info.energy - energy) / (mu / q)).toBeLessThan(2e-14)
      expect(Math.abs(info.periapsis / q - 1)).toBeLessThan(4e-12)
      expect(Math.abs(info.eccentricity - e)).toBeLessThan(2e-11)
      if (e >= 1) {
        expect(info.apoapsis).toBeNull()
        expect(info.period).toBeNull()
        if (e === 1) expect(info.energy).toBe(0)
      } else {
        const a = q / (1 - e)
        const tolerance = e > 0.99 ? 5e-5 : 1e-13
        expect(Math.abs(Number(info.apoapsis) / (a * (1 + e)) - 1)).toBeLessThan(tolerance)
        expect(
          Math.abs(Number(info.period) / (2 * Math.PI * Math.sqrt(a ** 3 / mu)) - 1),
        ).toBeLessThan(tolerance)
      }
    }
  }
})

// Test constants only. JPL DE440 GM and AU, DE405/LE405 lunar mean elements.
// https://ssd.jpl.nasa.gov/astro_par.html and https://ssd.jpl.nasa.gov/sats/elem/
const earthGM = 398600.435507e9
it.each([
  ['Earth', 149597870700, 0.0167, 1.3271244004127942e20 + earthGM, 365.256, 0.001],
  ['Moon', 384400000, 0.0554, earthGM + 4902.800118e9, 27.322, 0.005],
] as const)('matches the %s sidereal period with combined GM', (_, a, e, gm, days, limit) => {
  const orbit = { ...unit, periapsis: a * (1 - e), eccentricity: e }
  const state = sample(orbit, gm)
  const period = Number(inspect(state, gm).period)
  expect(Math.abs(period / 86400 / days - 1)).toBeLessThan(limit)
  vector(sample(orbit, gm, period / 2).position, [-a * (1 + e), 0, 0], 1e-14)
})

it('writes in place, clears stale bound fields and leaves inputs untouched', () => {
  const state = sample(unit)
  const { position, velocity } = state
  const out = inspect(state, 1)
  expect(out).toEqual({
    eccentricity: 0,
    energy: -0.5,
    periapsis: 1,
    apoapsis: 1,
    period: 2 * Math.PI,
  })
  propagate(Object.freeze({ ...unit, eccentricity: 1 }), 1, 0, state)
  expect(state.position).toBe(position)
  expect(state.velocity).toBe(velocity)
  Object.freeze(position)
  Object.freeze(velocity)
  describe(Object.freeze(state), 1, out)
  expect(out.apoapsis).toBeNull()
  expect(out.period).toBeNull()
  expect(out.energy).toBe(0)
})

it('rejects invalid, degenerate and unrepresentable inputs before changing outputs', () => {
  const state = sample(unit)
  const out = inspect(state, 1)
  for (const key of Object.keys(unit)) {
    for (const invalid of [NaN, Infinity, -Infinity]) {
      expect(() => propagate({ ...unit, [key]: invalid }, 1, 0, state)).toThrow(RangeError)
    }
  }
  for (const bad of [0, -1, NaN, Infinity]) {
    expect(() => propagate(unit, bad, 0, state)).toThrow(RangeError)
    expect(() => describe(state, bad, out)).toThrow(RangeError)
    expect(() => propagate({ ...unit, periapsis: bad }, 1, 0, state)).toThrow(RangeError)
  }
  expect(() => propagate({ ...unit, eccentricity: -1 }, 1, 0, state)).toThrow(RangeError)
  expect(() => propagate(unit, 1, NaN, state)).toThrow(RangeError)
  expect(() => propagate(unit, 1, 0, { ...state, velocity: state.position })).toThrow(RangeError)
  expect(() => propagate({ ...unit, periapsis: 1e260 }, 1, 0, state)).toThrow(RangeError)
  for (const v of [
    { x: 0, y: 0, z: 0 },
    { x: 1, y: 0, z: 0 },
    { x: 0, y: Infinity, z: 0 },
    { x: 0, y: 0, z: NaN },
  ]) {
    expect(() => describe({ ...state, velocity: v }, 1, out)).toThrow(RangeError)
  }
  expect(() => describe({ ...state, position: { x: 0, y: 0, z: 0 } }, 1, out)).toThrow(RangeError)
  expect(state).toEqual(sample(unit))
  expect(out).toEqual(inspect(state, 1))
})

it('recovers all three conics directly from Cartesian states away from the apses', () => {
  // r = p = 3 at true anomaly π/2 and h = 6, so radial speed is 2e.
  const state = { position: { x: 0, y: 3, z: 0 }, velocity: { x: -2, y: 1, z: 0 } }
  const bound = inspect(state, 12)
  expect(bound.periapsis).toBe(2)
  expect(bound.apoapsis).toBe(6)
  expect(bound.eccentricity).toBe(0.5)
  expect(bound.energy).toBe(-1.5)
  expect(bound.period).toBeCloseTo((8 * Math.PI) / Math.sqrt(3), 13)
  state.velocity.y = 2
  expect(inspect(state, 12)).toEqual({
    periapsis: 1.5,
    apoapsis: null,
    period: null,
    eccentricity: 1,
    energy: 0,
  })
  state.velocity.y = 4
  expect(inspect(state, 12)).toEqual({
    periapsis: 1,
    apoapsis: null,
    period: null,
    eccentricity: 2,
    energy: 6,
  })
})

it('handles distant unbound states without folding or overflowing the time variable', () => {
  const distant = sample({ ...unit, eccentricity: 2, meanAnomaly: 1e20 })
  // a = 1, v∞ = 1, cos(f∞) = -1/e. Logarithmic corrections are sub-ulp here.
  vector(distant.position, [-5e19, Math.sqrt(3) * 5e19, 0], 1e-14)
  vector(distant.velocity, [-0.5, Math.sqrt(3) / 2, 0])
  const large = sample({ ...unit, eccentricity: 1, meanAnomaly: -1.5e308 })
  expect(Number.isFinite(large.position.x)).toBe(true)
  expect(large.position.y).toBeLessThan(0)
  expect(large.velocity.x).toBeGreaterThan(0)
  expect(large.velocity.y).toBeGreaterThan(0)
})

it('resolves both signs of a subnormal hyperbolic mean anomaly', () => {
  // At this scale H = M/(e-1) within one subnormal ulp. The old Newton
  // update oscillated between neighbouring doubles instead of converging.
  for (const sign of [-1, 1]) {
    const state = sample({
      ...unit,
      eccentricity: 2.745913070736886,
      meanAnomaly: sign * 4.2750024447e-314,
    })
    expect(state.position.x).toBe(1)
    expect(Math.abs(state.position.y - sign * 3.586586342e-314)).toBeLessThanOrEqual(
      2 * Number.MIN_VALUE,
    )
    expect(Math.abs(state.velocity.x + sign * 1.853115305e-314)).toBeLessThanOrEqual(
      Number.MIN_VALUE,
    )
    expect(state.velocity.y).toBeCloseTo(1.9354361448358057, 14)
  }
})

it('retains the small radial velocity on either side of a high-e apoapsis', () => {
  const slow = { ...unit, eccentricity: 1 - Number.EPSILON / 2 }
  for (const sign of [-1, 1]) {
    const state = sample({ ...slow, meanAnomaly: sign * (Math.PI - 2 ** -30) })
    vector(state.velocity, [-sign * 2.4532697892871682e-18, -7.850462293418876e-17, 0])
    expect(state.position.y).toBeCloseTo(sign * 0.06250000821846555, 15)
  }
  const apo = sample({ ...slow, meanAnomaly: Math.PI })
  vector(apo.velocity, [0, -7.850462293418876e-17, 0])
})

it('retains the energy classification when eccentricity rounds to one', () => {
  const position = { x: 1, y: 0, z: 0 }
  for (const x of [1, 2]) {
    const orbit = inspect({ position, velocity: { x, y: 1e-10, z: 0 } }, 1)
    expect(orbit.eccentricity).toBe(1)
    expect(orbit.energy < 0).toBe(x === 1)
    expect(orbit.period !== null).toBe(x === 1)
    expect(orbit.apoapsis !== null).toBe(x === 1)
  }
})

it('distinguishes the combined lunar GM from Earth alone', () => {
  const moon = { ...unit, eccentricity: 0.0554, periapsis: 384400000 * (1 - 0.0554) }
  const combined = earthGM + 4902.800118e9
  // Independent two-body reference in seconds. Both periods fall inside
  // the broader observational tolerance, so test absolute values too.
  const seconds = 2357389.940933382
  expect(inspect(sample(moon, combined), combined).period).toBeCloseTo(seconds, 6)
  expect(inspect(sample(moon, earthGM), earthGM).period).toBeCloseTo(2371843.623348489, 6)
  vector(sample(moon, combined, seconds / 2).position, [-384400000 * (1 + 0.0554), 0, 0], 1e-14)
  expect(Math.abs(sample(moon, earthGM, seconds / 2).position.y)).toBeGreaterThan(6e6)
})
