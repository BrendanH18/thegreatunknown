import { afterEach, expect, it, onTestFinished, vi } from 'vitest'
import type { Ship } from '../src/core/contracts'
import { arrivalTime, circularStart } from '../src/flight/arrival'
import { createGroundGuard } from '../src/flight/groundGuard'
import { flightSurface } from '../src/flight/journeyOrbit'
import { createEphemeris } from '../src/physics'
import { inner, norm } from '../src/physics/vectors'
import { solarSystem } from '../src/universe'
import { openJourney } from './fixtures/journey'

const system = solarSystem()
const dt = 1 / 60
const rates = [2, 5, 10, 100, 1000, 10000, 100000]
afterEach(() => vi.unstubAllGlobals())

/** On a circular orbit, with its speed scaled and an upward speed added. */
function above(id: string, height: number, factor = 1, rise = 0) {
  const body = system.bodies.find((b) => b.id === id)!
  const ship = circularStart(body, arrivalTime, height, 20, 40, 70)
  const r = norm(ship.position)
  for (const axis of ['x', 'y', 'z'] as const)
    ship.velocity[axis] = factor * ship.velocity[axis] + (rise * ship.position[axis]) / r
  return ship
}

function fly(ship: Ship) {
  const { t, play, close } = openJourney(system, 1, 'sandbox', { ship, time: arrivalTime })
  onTestFinished(close)
  const said: string[] = []
  function step(ticks = 1) {
    for (let i = 0; i < ticks && !t.endCause; i++) {
      play.step(dt)
      const { message } = play.present(1, dt)
      if (message && message !== said.at(-1)) said.push(message)
    }
  }
  function warp(factor: number) {
    play.dispatch({ type: 'warp', factor })
    return t.nav.warp
  }
  function climbTo(cap: number) {
    for (const rate of rates) if (rate <= cap) expect(warp(rate)).toBe(rate)
  }
  /** Coast at the selected rate until something slows the flight. */
  function coast(seconds = Infinity) {
    const end = t.current().time + seconds
    while (t.nav.warp > 1 && !t.endCause && t.current().time < end) step()
  }
  return { t, play, ship, said, step, warp, climbTo, coast }
}

it.each([
  ['moon', 10, 200_000],
  ['moon', 100_000, 200_000],
  ['mercury', 1000, 200_000],
  ['callisto', 100, 200_000],
  ['rhea', 1000, 200_000],
  ['rhea', 10_000, 200_000],
  ['miranda', 100_000, 100_000],
] as const)(
  'slows a fall towards %s from %i× with time to turn and brake',
  (id, cap, height) => {
    const { t, play, ship, said, climbTo, coast, step } = fly(above(id, height, 0.8))
    climbTo(cap)
    coast()
    expect(t.endCause).toBe('')
    expect(said.at(-1)).toBe('Back to 1× · ground ahead')
    // A person needs a while to notice. Then use the standard controls.
    step(15 / dt)
    play.dispatch({ type: 'hold', hold: 'retrograde' })
    step(25 / dt)
    play.dispatch({ type: 'control', axis: 'throttle', value: 1 })
    let slowest = Infinity
    for (let i = 0; i < 600 / dt && slowest > 15 && !t.endCause; i++) {
      step()
      slowest = Math.min(slowest, norm(ship.velocity))
    }
    expect(t.endCause).toBe('')
    expect(slowest).toBeLessThan(15)
    expect(t.current().clearance ?? t.current().altitude).toBeGreaterThan(100)
  },
  30_000,
)

it('slows a straight fall after a vertical climb', () => {
  const { t, climbTo, coast, said } = fly(above('moon', 60_000, 0, 200))
  climbTo(1000)
  coast()
  expect(t.endCause).toBe('')
  expect(said.at(-1)).toContain('ground ahead')
  expect(inner(t.ship.position, t.ship.velocity)).toBeLessThan(0)
})

it('lets the pilot warp on after the slowdown, up to 100×', () => {
  const { t, climbTo, coast, warp, step, said } = fly(above('rhea', 200_000, 0.8))
  climbTo(1000)
  coast()
  expect(warp(100)).toBe(100)
  step()
  expect(t.nav.warp).toBe(100)
  expect(warp(1000)).toBe(100)
  step()
  expect(said.at(-1)).toBe('Ground ahead · Warp limit 100×')
  coast()
  expect(t.endCause).toBe('Surface impact')
})

it('asks once when warp is first requested too close to the ground', () => {
  const { t, play, step, warp } = fly(above('moon', 20_000, 0, -300))
  step()
  expect(warp(5)).toBe(1)
  expect(play.read().message).toBe('Ground ahead · Press again to warp')
  // The landing deck hides the flight log, so it needs the reason too.
  expect(play.landingHint()).toBe('Ground ahead · Press again to warp')
  expect(warp(5)).toBe(5)
  expect(play.read().message).toBe('')
  step(10)
  expect(t.nav.warp).toBe(5)
})

it.each([
  ['a low orbit below the highest peaks', 'moon', 11_500, 1, 0],
  ['a flyby', 'moon', 300_000, 1.45, -900],
  ['an escape from close to the ground', 'rhea', 5000, 0.2, 900],
] as const)(
  'does not slow %s that clears the ground',
  (_, id, height, factor, rise) => {
    const { t, climbTo, coast } = fly(above(id, height, factor, rise))
    climbTo(1000)
    let reason = ''
    for (let i = 0; i < 40 && !t.endCause && reason !== 'approach'; i++) {
      coast(1000)
      if (t.nav.warp > 1) continue
      reason = String(t.stats().reason)
      expect(reason).not.toBe('ground ahead')
      expect(t.endCause).toBe('')
      climbTo(1000)
    }
  },
  30_000,
)

it('keeps the impact warning in view on Kepler orbits', () => {
  const falling = fly(above('moon', 200_000, 0.8))
  falling.climbTo(1000)
  expect(falling.play.read().message).toBe('')
  const clear = fly(above('moon', 200_000))
  clear.climbTo(1000)
  expect(clear.play.read().message).toContain('Kepler')
})

it('agrees with the flight about where a grazing pass meets the ground', () => {
  // Compare the prediction with an unassisted coast into the same terrain.
  const { t, step } = fly(above('moon', 100_000, 0.95))
  const guard = createGroundGuard(flightSurface(1))
  const source = createEphemeris(system).sources.find((s) => s.body.id === 'moon')!
  const start = t.current().time
  const left = guard.left(t.ship, source, start, 1e5)
  expect(left).toBeGreaterThan(0)
  expect(left).toBeLessThan(1e5)
  t.acceptGround()
  for (let i = 0; i < 1e5 && !t.endCause; i++) {
    t.acceptGround()
    if (t.nav.warp < 100) t.warp(100)
    step()
  }
  const lead = t.current().time - start - left
  expect(lead).toBeGreaterThan(100)
  expect(lead).toBeLessThan(400)
})
