import { expect, it, vi } from 'vitest'
import type { Dynamics, State, StepResult } from '../core/contracts'
import { flightSurface } from '../flight/journeyOrbit'
import { solarSystem } from '../universe'
import * as conics from './conics'
import { createForecast, createOrbitStepper } from './index'
import { capture, departure, epoch } from './lunar.fixture'

const sol = solarSystem()
const surface = flightSurface(1)
// Without a relief bound each body must be sampled, even at a distance.
// All routes in this comparison stay well above the relief envelope.
const full = { height: () => 0 }
const idle = { active: false, accelerationAt() {} }
const earth = sol.bodies.find((b) => b.id === 'earth')!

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
  orbit.inclination += 1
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

it('keeps the original substeps, exact end stamps and fuel cutoffs during rail coasts', () => {
  const control = createOrbitStepper(sol, full)
  const fast = createOrbitStepper(sol, surface)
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
    expect(fast.stats().steps).toBeGreaterThan(4)
  }
  expect(fast.sources).toStrictEqual(control.sources)
  control.dispose()
  fast.dispose()
})

it('restarts the full search when a later rail arc descends into air', () => {
  const r = earth.radius + 600_000
  const initial = { position: { x: r, y: 0, z: 0 }, velocity: { x: 0, y: 7000, z: 0 } }
  function drop(terrain: typeof full | typeof surface) {
    const sim = createOrbitStepper(sol, terrain)
    const ship: State = structuredClone(initial)
    const result: StepResult = { frameId: '', reason: 'normal', seconds: 0, rails: false }
    sim.advance(ship, 'earth', idle, epoch, 100_000 / 60, true, result)
    const stats = sim.stats()
    sim.dispose()
    return { result, ship, stats }
  }
  const actual = drop(surface)
  expect(actual).toStrictEqual(drop(full))
  expect(actual.result.reason).toBe('atmosphere')
  expect(actual.stats.steps).toBeGreaterThan(1)
})
