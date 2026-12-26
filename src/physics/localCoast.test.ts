import { expect, it, vi } from 'vitest'
import type { Dynamics, Propulsion, State, StepResult } from '../core/contracts'
import { flightSurface } from '../flight/journeyOrbit'
import { solarSystem } from '../universe'
import * as conics from './conics'
import { createForecast, createOrbitStepper } from './index'
import * as local from './localCoast'
import { capture, departure, epoch } from './lunar.fixture'

const sol = solarSystem()
const surface = flightSurface(1)
// Without a relief bound each body must be sampled, even at a distance.
// All routes in this comparison stay well above the relief envelope.
const full = { height: () => 0 }
const idle = { active: false, accelerationAt() {} }
const earth = sol.bodies.find((b) => b.id === 'earth')!
const quick = () => createOrbitStepper(sol, surface)
// The same terrain bounds with every shortcut disabled.
function searched() {
  const shortcut = vi.spyOn(local, 'localCoasts').mockReturnValue(() => null)
  const stepper = quick()
  shortcut.mockRestore()
  return stepper
}

it('matches the full forecast at every point and closest approach, including patches', () => {
  const control = createForecast(sol, full)
  const fast = createForecast(sol, surface)
  const moon = sol.bodies.find((b) => b.id === 'moon')!
  const r = moon.radius + 100_000
  const lunar = {
    position: { x: r, y: 0, z: 0 },
    velocity: { x: 0, y: Math.sqrt(moon.mu / r), z: 0 },
  }
  const queries: Parameters<Dynamics['predict']>[] = [
    [departure, 'earth', epoch, 'earth', []],
    [departure, 'earth', epoch, 'moon', []],
    [departure, 'earth', epoch, 'moon', capture.slice(0, 2)],
    [departure, 'earth', epoch, 'moon', capture],
    [departure, 'earth', -epoch, 'io', []],
    [lunar, 'moon', 0, 'earth', []],
    [lunar, 'moon', epoch, 'sun', []],
    [lunar, 'moon', epoch, null, []],
  ]
  for (const query of queries) {
    const expected = control.dynamics.predict(...query)
    expect(fast.dynamics.predict(...query)).toStrictEqual(expected)
    const job = fast.beginPrediction(...query)
    let path = null
    for (let i = 0; i < 2000 && !path; i++) path = job.step(1)
    expect(path).toStrictEqual(expected)
    expect(fast.dynamics.stats().predictionEnd).toEqual(control.dynamics.stats().predictionEnd)
  }
  control.dynamics.dispose()
  fast.dynamics.dispose()
})

it('uses the common ancestor for a lunar range and avoids all unrelated solves', () => {
  const { beginPrediction, dynamics } = createForecast(sol, surface)
  const solve = vi.spyOn(conics, 'propagate')
  try {
    const job = beginPrediction(departure, 'earth', epoch, 'moon', [])
    const path = job.step(1000)!
    expect(path.points.length).toBeGreaterThan(120)
    expect(path.closest).not.toBeNull()
    // Only the Moon at endpoints and bisection times. In particular,
    // no Earth-to-Sun orbit per arc.
    expect(solve.mock.calls.length).toBeLessThan(2 * path.points.length)
    expect(solve.mock.calls.length).toBeGreaterThan(path.points.length)
    for (const [orbit] of solve.mock.calls)
      expect(orbit.periapsis).toBe(sol.bodies.find((b) => b.id === 'moon')!.orbit!.periapsis)
  } finally {
    solve.mockRestore()
    dynamics.dispose()
  }
})

it('accounts for every batched trial, stops exactly on budget and cancels cleanly', () => {
  const { beginPrediction, dynamics } = createForecast(sol, surface)
  const job = beginPrediction(departure, 'earth', epoch, 'earth', [])
  let spent = 0
  for (const budget of [1, 8, 16, 32]) {
    expect(job.step(budget)).toBeNull()
    spent += budget
    expect(dynamics.stats().predictionProbes).toBe(spent)
  }
  job.cancel()
  expect(() => job.step(1)).toThrow(expect.objectContaining({ name: 'AbortError' }))
  const retry = beginPrediction(departure, 'earth', epoch, 'earth', [])
  const path = retry.step(1000)!
  expect(dynamics.stats().predictionProbes).toBe(path.points.length)
  dynamics.dispose()
})

it('keeps the full crossing search and samples only the moving range during bisection', () => {
  const { beginPrediction, dynamics } = createForecast(sol, surface)
  const job = beginPrediction(departure, 'earth', epoch, 'moon', capture)
  for (let i = 0; i < 1000 && dynamics.stats().predictionEnd !== 'crossing'; i++)
    expect(job.step(1)).toBeNull()
  expect(dynamics.stats().predictionEnd).toBe('crossing')
  const solve = vi.spyOn(conics, 'propagate')
  try {
    expect(job.step(8)).toBeNull()
    expect(dynamics.stats().predictionEnd).toBe('crossing')
    expect(solve).toHaveBeenCalledTimes(8)
    const moon = sol.bodies.find((b) => b.id === 'moon')!
    for (const [orbit] of solve.mock.calls) expect(orbit).toEqual(moon.orbit)
  } finally {
    solve.mockRestore()
    job.cancel()
    dynamics.dispose()
  }
})

it('reuses only coefficients of the prepared elements and the matching GM', () => {
  const mu = earth.mu + sol.bodies[0]!.mu
  const orbit = { ...earth.orbit! }
  const fixed = conics.fixedOrbit(orbit, mu)
  const input = structuredClone(orbit)
  const cosine = vi.spyOn(Math, 'cos')
  const cost = (elements: typeof orbit, gm: number) => {
    cosine.mockClear()
    conics.propagate(elements, gm, epoch, structuredClone(departure))
    return cosine.mock.calls.length
  }
  expect(cost(fixed, mu)).toBe(cost(input, mu) - 3)
  expect(cost(fixed, mu / 2)).toBe(cost(input, mu / 2))
  cosine.mockRestore()
  orbit.inclination += 1
  const inherited: typeof fixed = Object.create(fixed)
  Object.defineProperty(inherited, 'inclination', { value: NaN })
  expect(() => conics.propagate(inherited, mu, epoch, structuredClone(departure))).toThrow(
    RangeError,
  )
  for (const gm of [mu, mu / 2]) {
    for (const t of [-epoch, 0, epoch, 1e12]) {
      const expected = structuredClone(departure)
      const actual = structuredClone(departure)
      conics.propagate(input, gm, t, expected)
      conics.propagate(fixed, gm, t, actual)
      expect(actual).toStrictEqual(expected)
      conics.propagate(orbit, gm, t, actual)
      expect(actual).not.toStrictEqual(expected)
    }
  }
})

it.each(['earth', 'mars', 'moon'])(
  'preserves every numerical force stage and end stamp in a powered %s orbit',
  (id) => {
    const body = sol.bodies.find((b) => b.id === id)!
    const r = body.radius + 400_000
    const initial = {
      position: { x: r, y: 0, z: 0 },
      velocity: { x: 0, y: Math.sqrt(body.mu / r), z: 0 },
    }
    const bound = vi.fn(surface.reliefBound)
    const measured = { ...surface, reliefBound: bound }
    const fast = createOrbitStepper(sol, measured)
    const control = createOrbitStepper(sol, full)
    const a = structuredClone(initial)
    const b = structuredClone(initial)
    const dt = 1 / 60
    function advance(stepper: typeof fast, ship: State, i: number) {
      const stages: number[] = []
      const force: Propulsion = {
        active: i % 3 !== 0,
        cutoffSeconds: i === 17 ? dt / 2 : Infinity,
        massAt: () => 24000,
        accelerationAt(t, out) {
          stages.push(t)
          out.x = -0.5
          out.y = 25 + t
          out.z = 1
        },
      }
      const air = {
        bodyId: null,
        density: 1,
        speed: 1,
        pressurePa: 1,
        dynamicPa: 1,
        dissipationW: 1,
      }
      const result: StepResult = { frameId: '', reason: 'normal', seconds: 0, rails: false }
      stepper.advance(ship, id, force, epoch + i * dt, dt, false, result, air)
      return { result, air, stages, ship, stats: stepper.stats() }
    }
    for (let i = 0; i < 32; i++) {
      bound.mockClear()
      const expected = advance(control, a, i)
      const actual = advance(fast, b, i)
      expect(actual).toStrictEqual(expected)
      if (i === 17) {
        expect(actual.stats.steps).toBe(2)
        expect(bound).toHaveBeenCalled()
      } else if (i > 0) {
        expect(actual.stats.evaluations).toBe(11)
        expect(bound).not.toHaveBeenCalled()
      }
    }
    expect(fast.sources).toStrictEqual(control.sources)
    control.dispose()
    fast.dispose()
  },
)

it('rejects a speculative numerical endpoint that crossed the atmospheric guard', () => {
  const r = earth.radius + 400_000
  function plunge(stepper: ReturnType<typeof quick>) {
    const ship = { position: { x: r, y: 0, z: 0 }, velocity: { x: -180_000, y: 1, z: 0 } }
    const result: StepResult = { frameId: '', reason: 'normal', seconds: 0, rails: false }
    stepper.advance(ship, 'earth', idle, epoch, 2, false, result)
    const stats = stepper.stats()
    stepper.dispose()
    return { ship, result, stats }
  }
  const actual = plunge(quick())
  expect(actual.result.reason).toBe('atmosphere')
  expect(actual.result.seconds).toBeLessThan(2)
  expect(actual).toStrictEqual(plunge(searched()))
})

it('keeps the original substeps, exact end stamps and fuel cutoffs during rail coasts', () => {
  const control = searched()
  const fast = quick()
  const ship = structuredClone(departure)
  const reference = structuredClone(departure)
  const interval = 100_000 / 60
  const result = (): StepResult => ({ frameId: '', reason: 'normal', seconds: 0, rails: false })
  const a = result()
  const b = result()
  for (let i = 0; i < 10; i++) {
    const time = epoch + i * interval
    const force = i === 3 ? { ...idle, cutoffSeconds: 11.25 } : idle
    control.advance(reference, 'earth', force, time, interval, true, a)
    fast.advance(ship, 'earth', force, time, interval, true, b)
    expect(b).toStrictEqual(a)
    expect(b.rails).toBe(true)
    expect(ship).toStrictEqual(reference)
    expect(fast.stats()).toStrictEqual(control.stats())
    expect(fast.stats().steps).toBe(i === 3 ? 8 : 6)
  }
  expect(fast.sources).toStrictEqual(control.sources)
  control.dispose()
  fast.dispose()
})

it('restarts the full search when a later rail arc descends into air', () => {
  const r = earth.radius + 600_000
  const initial = { position: { x: r, y: 0, z: 0 }, velocity: { x: 0, y: 7000, z: 0 } }
  function drop(sim: ReturnType<typeof quick>) {
    const ship: State = structuredClone(initial)
    const result: StepResult = { frameId: '', reason: 'normal', seconds: 0, rails: false }
    sim.advance(ship, 'earth', idle, epoch, 100_000 / 60, true, result)
    const stats = sim.stats()
    sim.dispose()
    return { result, ship, stats }
  }
  const actual = drop(quick())
  expect(actual).toStrictEqual(drop(searched()))
  expect(actual.result.reason).toBe('atmosphere')
  expect(actual.stats.steps).toBeGreaterThan(1)
})
