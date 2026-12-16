import { expect, it } from 'vitest'
import type { AirReading, Body, Propulsion, State, StepResult, Vec3 } from '../core/contracts'
import { solarSystem } from '../universe'
import { createOrbitStepper } from './index'

const sol = solarSystem()
const earth = sol.bodies.find((b) => b.id === 'earth')!
const sphere = { height: () => 0 }
const dt = 1 / 60
const warp = 100000 * dt
const vec = (x = 0, y = 0, z = 0) => ({ x, y, z })
const ship = (x: number, vx: number, y = 0, vy = 0): State => ({
  position: vec(x, y),
  velocity: vec(vx, vy),
})
const result = (): StepResult => ({ frameId: '', seconds: 0, rails: false, reason: 'normal' })
const vacuum = (): AirReading => ({
  bodyId: null,
  density: 0,
  speed: 0,
  pressurePa: 0,
  dynamicPa: 0,
  dissipationW: 0,
})
const idle = {
  active: false,
  accelerationAt() {
    throw new Error('inactive')
  },
}
const coast = { ...idle, massAt: () => 6000 }
const star: Body = {
  ...sol.bodies[0]!,
  radius: 10,
  mu: 1e-18,
  mass: 1,
  spinRate: 0,
  pole: vec(0, 0, 1),
  atmosphere: { density: 1, pressure: 1e5, scaleHeight: 1, top: 2, composition: 'test' },
}
function single(body = star) {
  return createOrbitStepper(
    {
      star: { ...sol.star, mass: body.mass, id: body.id },
      bodies: [{ ...body, kind: 'star', parentId: null, orbit: null }],
      companions: [],
    },
    sphere,
  )
}

it('requires mass only on opt-in and leaves caller outputs untouched on bad stage mass', () => {
  const sim = single(),
    state = ship(11, 1),
    out = result(),
    air = vacuum()
  air.speed = 123
  for (const profile of [
    idle,
    ...[0, -1, Infinity, NaN].map((m) => ({ ...idle, massAt: (t: number) => (t > 0 ? m : 6000) })),
  ]) {
    expect(() => sim.advance(state, 'sun', profile, 0, dt, false, out, air)).toThrow(RangeError)
    expect(state).toEqual(ship(11, 1))
    expect(air.speed).toBe(123)
    expect(out).toEqual(result())
  }
  sim.advance(state, 'sun', idle, 0, dt, false, out)
  expect(state.velocity.x).toBe(1)
  sim.advance(state, 'sun', coast, dt, dt, false, out, air)
  expect(state.velocity.x).toBeLessThan(1)
  expect(air.bodyId).toBe('sun')
  sim.advance(ship(10, 1), 'sun', coast, 0, dt, false, out, air)
  expect(out).toMatchObject({ seconds: 0, reason: 'surface' })
  expect(air).toEqual(vacuum())
})

it.each([true, false])(
  'resolves a complete grazing transit before charging any gas, rails=%s',
  (rails) => {
    const sim = single(),
      out = result(),
      air = vacuum()
    const state = ship(-100, 1000, 12 - 1e-6)
    const halfChord = Math.sqrt(144 - state.position.y ** 2)
    sim.advance(state, 'sun', coast, 800000000, warp, rails, out, air)
    expect(out).toMatchObject({ rails, reason: 'atmosphere' })
    expect(out.seconds).toBeCloseTo((100 - halfChord) / 1000, 10)
    expect(state.velocity.x).toBe(1000)
    expect(state.position.x).toBeLessThan(0)
    expect(air).toEqual(vacuum())
    let time = 800000000 + out.seconds
    sim.advance(state, 'sun', coast, time, warp, true, out, air)
    expect(out).toMatchObject({ rails: false, reason: 'atmosphere' })
    expect(out.seconds).toBeCloseTo((2 * halfChord) / 1000, 10)
    expect(time + out.seconds).toBeGreaterThan(time)
    expect(state.position.x).toBeGreaterThan(0)
    expect(air.density).toBeCloseTo(Math.exp(-state.position.y + 10), 11)
    expect(air.speed).toBeGreaterThan(state.velocity.x)
    expect(air.speed).toBeLessThan(1000)
    time += out.seconds
    sim.advance(state, 'sun', coast, time, dt, false, out, air)
    expect(out).toMatchObject({ reason: 'normal', seconds: dt })
    expect(air).toEqual(vacuum())
  },
)

it.each(['earth', 'mars', 'titan', 'io'])(
  'crosses the thin %s top under warp and advances on every rearm',
  (id) => {
    const sim = createOrbitStepper(sol, sphere),
      out = result(),
      air = vacuum()
    const body = sim.sources.find((s) => s.body.id === id)!.body
    const top = body.radius + body.atmosphere!.top
    const state = ship(top + 20, -3000)
    let time = 800000000
    sim.advance(state, id, coast, time, warp, true, out, air)
    expect(out).toMatchObject({ rails: true, reason: 'atmosphere', frameId: id })
    expect(out.seconds).toBeCloseTo(20 / 3000, 6)
    expect(state.position.x).toBeCloseTo(top, 6)
    expect(air).toEqual(vacuum())
    time += out.seconds
    for (let i = 0; i < 5; i++) {
      sim.advance(state, id, coast, time, warp, i % 2 === 0, out, air)
      expect(out).toEqual({ rails: false, reason: 'atmosphere', seconds: dt, frameId: id })
      expect(air.bodyId).toBe(id)
      expect(air.density).toBeGreaterThan(0)
      expect(air.dissipationW).toBeGreaterThan(0)
      time += dt
    }
  },
)

it('keeps the one-sided force up to exit and measures the accepted midpoint across a cutoff', () => {
  const sim = single(),
    out = result(),
    air = vacuum()
  const state = ship(11.5, 100)
  const cutoffSeconds = 0.001
  const times: number[] = []
  const profile: Propulsion = {
    active: true,
    cutoffSeconds,
    massAt: (t) => {
      times.push(t)
      return 6000 - 10000 * Math.min(t, cutoffSeconds)
    },
    accelerationAt(t, a) {
      expect(t).toBeLessThan(cutoffSeconds)
      a.x = 100
      a.y = a.z = 0
    },
  }
  sim.advance(state, 'sun', profile, 0, dt, false, out, air)
  expect(out.reason).toBe('atmosphere')
  expect(out.seconds).toBeCloseTo(0.005, 4)
  expect(state.position.x).toBeCloseTo(12, 11)
  expect(Math.max(...times)).toBeGreaterThan(out.seconds)
  expect(times.at(-1)).toBe(out.seconds / 2)
  const half = ship(11.5, 100)
  sim.advance(half, 'sun', profile, 0, out.seconds / 2, false, result(), vacuum())
  expect(air.speed).toBeCloseTo(half.velocity.x, 9)
  expect(air.pressurePa).toBeCloseTo(1e5 * Math.exp(10 - half.position.x), 6)
  // The analytic impulse of exponential gas in straight radial motion
  // satisfies d(log v)/dr = -6 rho/m for the entire unpowered arc.
  const exit = ship(11, 100)
  sim.advance(exit, 'sun', coast, 0, dt, false, out, air)
  expect(exit.velocity.x).toBeCloseTo(100 * Math.exp(-0.001 * (Math.exp(-1) - Math.exp(-2))), 8)
  sim.advance(exit, 'sun', coast, out.seconds, dt, false, out, air)
  expect(air).toEqual(vacuum())
})

it('cuts dense steep entry at terrain after retries and returns the earlier midpoint', () => {
  const sim = single(earth),
    out = result(),
    air = vacuum()
  const state = ship(earth.radius + 55, -12000, 0, 500)
  const half = structuredClone(state)
  sim.advance(state, 'earth', coast, 0, dt, false, out, air)
  expect(sim.stats().retries).toBeGreaterThan(0)
  expect(out.reason).toBe('surface')
  expect(out.seconds).toBeGreaterThan(55 / 12000)
  expect(out.seconds).toBeLessThan(dt)
  const norm = (v: Vec3) => Math.hypot(v.x, v.y, v.z)
  expect(norm(state.position)).toBeCloseTo(earth.radius, 6)
  sim.advance(half, 'earth', coast, 0, out.seconds / 2, false, result(), vacuum())
  expect(air.density).toBeCloseTo(1.225 * Math.exp((earth.radius - norm(half.position)) / 8500), 10)
  expect(air.dynamicPa).toBeCloseTo(0.5 * air.density * air.speed ** 2, 6)
  expect(air.dissipationW / (12 * air.dynamicPa * air.speed)).toBeCloseTo(1, 12)
})

it('uses the moving atmosphere even when the SOI lies below the surface', () => {
  const child: Body = {
    ...star,
    id: 'child',
    parentId: 'sun',
    kind: 'rocky',
    mass: 1e-10,
    spinRate: -2,
    orbit: {
      periapsis: 10000,
      eccentricity: 0,
      argumentOfPeriapsis: 0,
      ascendingNode: 0,
      inclination: 0,
      meanAnomaly: 0,
      epoch: 0,
    },
  }
  const sim = createOrbitStepper(
    { star: { ...sol.star, mass: 1 }, bodies: [{ ...star, mu: 1e8 }, child], companions: [] },
    sphere,
  )
  const out = result(),
    air = vacuum(),
    state = ship(10011, 0, 0, 110)
  sim.advance(state, 'sun', coast, 0, 1e-6, false, out, air)
  expect(out.frameId).toBe('sun')
  expect(air.bodyId).toBe('child')
  expect(air.speed).toBeCloseTo(32, 5)
  expect((state.velocity.y - 110) / 1e-6).toBeCloseTo((-0.001 * 32 ** 2) / Math.E, 5)
  expect(sim.frame('child').position.y).toBeCloseTo(1e-4, 12)

  const moon = { ...child, mass: (11 / 10000) ** 2.5 }
  const entry = createOrbitStepper(
    { star: { ...sol.star, mass: 1 }, bodies: [{ ...star, mu: 1e8 }, moon], companions: [] },
    sphere,
  )
  const crossing = ship(10011.5, -100, 0, 100)
  entry.advance(crossing, 'sun', coast, 0, dt, false, out, air)
  expect(out).toMatchObject({ reason: 'approach', frameId: 'child' })
  expect(out.seconds).toBeCloseTo(0.005, 5)
  expect(air.bodyId).toBe('child')
  expect(air.density).toBeCloseTo(Math.exp(-1.25), 3)
  expect(crossing.position.x).toBeCloseTo(11, 6)
  expect(crossing.velocity.x).toBeCloseTo(-100, 1)
  entry.advance(crossing, 'child', coast, out.seconds, dt, false, out, air)
  expect(out.reason).toBe('surface')
  expect(out.seconds).toBeCloseTo(0.01, 4)
  expect(air.bodyId).toBe('child')
})

it('applies the sea level floor in a depression and clears underflowed gas', () => {
  const sim = createOrbitStepper(
    { star: { ...sol.star, mass: 1 }, bodies: [star], companions: [] },
    { height: () => -1 },
  )
  const air = vacuum()
  sim.advance(ship(9.5, 1), 'sun', coast, 0, dt, false, result(), air)
  expect(air.density).toBe(1)
  expect(air.pressurePa).toBe(1e5)
  const thin = single({ ...star, atmosphere: { ...star.atmosphere!, scaleHeight: 0.001 } })
  thin.advance(ship(11, 1), 'sun', coast, 0, dt, false, result(), air)
  expect(air).toEqual(vacuum())
})

it.each(['graze', 'flyby'])(
  'matches legacy vacuum motion through the compensated lunar %s',
  (kind) => {
    const sim = createOrbitStepper(sol, sphere),
      baseline = createOrbitStepper(sol, sphere)
    const out = result(),
      legacy = result(),
      air = vacuum()
    let time = 800000000,
      carry = 0,
      frame = 'earth'
    sim.sample(time)
    const moon = sim.sources.find((s) => s.body.id === 'moon')!
    const state = structuredClone({ position: moon.frame.position, velocity: moon.frame.velocity })
    const grazing = kind === 'graze'
    state.position.x += grazing ? 1.25 * moon.soi - 0.2734375 : -1.3 * moon.soi
    state.position.y += grazing ? -15000 : 0.75 * moon.soi
    if (grazing) state.velocity.y += 500
    else state.velocity.x += 10000
    const reference = structuredClone(state)
    const events = []
    for (let i = 0; i < (grazing ? 2111 : 16); i++) {
      const h = grazing ? dt : warp
      baseline.advance(reference, frame, idle, time, h, !grazing, legacy)
      sim.advance(state, frame, coast, time, h, !grazing, out, air)
      expect(out).toEqual(legacy)
      expect(state).toEqual(reference)
      expect(air).toEqual(vacuum())
      if (out.reason !== 'normal') {
        events.push([out.reason, out.frameId, out.rails])
        if (grazing) {
          const p = moon.frame.position,
            v = moon.frame.velocity,
            r = state.position,
            u = state.velocity
          expect(
            (r.x - p.x) * (u.x - v.x) + (r.y - p.y) * (u.y - v.y) + (r.z - p.z) * (u.z - v.z),
          ).toBeLessThan(0)
        }
      }
      const corrected = out.seconds - carry
      const end = time + corrected
      expect(end).toBeGreaterThan(time)
      carry = end - time - corrected
      time = end
      frame = out.frameId
      sim.sample(time)
      baseline.sample(time)
    }
    expect(events).toEqual(
      grazing
        ? [['approach', 'earth', false]]
        : [
            ['approach', 'earth', true],
            ['approach', 'moon', false],
            ['approach', 'earth', true],
          ],
    )
  },
)

it.each([dt, warp])('finds the inbound side of a sub-tick Earth graze requested for %d s', (h) => {
  const sim = createOrbitStepper(sol, sphere),
    out = result(),
    air = vacuum()
  const top = earth.radius + earth.atmosphere!.top
  const state = ship(top + 0.0002, -0.08, 0, 11000)
  const radial = () =>
    state.position.x * state.velocity.x +
    state.position.y * state.velocity.y +
    state.position.z * state.velocity.z
  let time = 800000000
  sim.advance(state, 'earth', coast, time, h, h === warp, out, air)
  expect(out.reason).toBe('atmosphere')
  expect(out.seconds).toBeGreaterThan(0.002)
  expect(out.seconds).toBeLessThan(0.005)
  expect(radial()).toBeLessThan(0)
  expect(air).toEqual(vacuum())
  time += out.seconds
  sim.advance(state, 'earth', coast, time, dt, false, out, air)
  expect(out.reason).toBe('atmosphere')
  expect(out.seconds).toBeGreaterThan(0.009)
  expect(out.seconds).toBeLessThan(dt)
  expect(radial()).toBeGreaterThan(0)
  expect(air.bodyId).toBe('earth')
  time += out.seconds
  sim.advance(state, 'earth', coast, time, dt, false, out, air)
  expect(out).toMatchObject({ reason: 'normal', seconds: dt })
  expect(air).toEqual(vacuum())
})
