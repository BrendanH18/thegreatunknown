import { expect, it } from 'vitest'
import type { Burn, State, Vec3 } from '../core/contracts'
import { conic, kepler } from '../physics/kepler'
import { add, cross, inner, norm, sub, times, unit, vec } from '../physics/vectors'
import { createPilot, createShip } from '../ship'
import { engineExhaust, scheduleBurn } from '../ship/burn'
import { createBurnGuidance } from '../ship/guidance'
import { flyBurn, shapeBurn } from './finiteBurn'
import { burnNode, type Engine } from './legs'

const mu = 3.986004418e14
const low: State = {
  position: vec(6.778e6),
  velocity: vec(0, Math.sqrt(mu / 6.778e6) * 0.8, Math.sqrt(mu / 6.778e6) * 0.6),
}

function engine(level: number, mass = 24_000): Engine {
  return { mass, exhaust: engineExhaust(level), thrust: 240_000 }
}

/** Vector reference for the four RK stages. */
function advance(
  { position: p, velocity: v }: State,
  h: number,
  pull: (at: Vec3, t: number) => Vec3,
) {
  const a1 = pull(p, 0)
  const v2 = add(v, a1, h / 2)
  const a2 = pull(add(p, v, h / 2), h / 2)
  const v3 = add(v, a2, h / 2)
  const a3 = pull(add(p, v2, h / 2), h / 2)
  const v4 = add(v, a3, h)
  const a4 = pull(add(p, v3, h), h)
  return {
    position: add(p, add(add(v, v4), add(v2, v3), 2), h / 6),
    velocity: add(v, add(add(a1, a4), add(a2, a3), 2), h / 6),
  }
}

/** Real guidance and pilot, with gravity integrated tick by tick. */
function flown(start: State, node: Burn, before: State, level: number) {
  const pilot = createPilot()
  const ship = createShip('earth', start)
  ship.hold = 'target'
  const guide = createBurnGuidance(ship, node, before, level)
  let time = 0
  let state = start
  const push = vec()
  for (let i = 0; i < 200_000; i++) {
    const trial = guide.plan(time, 1 / 60, level)
    if (!trial) break
    const force = pilot.plan(ship, trial.controls, trial.target, level, null)
    const h = trial.seconds
    const pull = (at: Vec3, t: number) => {
      // The last tick can run dry of demand just before its end.
      force.accelerationAt(Math.min(t, (force.cutoffSeconds ?? Infinity) * (1 - 1e-12)), push)
      return add(push, at, -mu / norm(at) ** 3)
    }
    state = advance(state, h, pull)
    guide.accept(force, h)
    pilot.commit(ship, h)
    time += h
  }
  expect(guide.stats().phase).toBe('complete')
  return { state, time, mass: ship.dryMass + ship.fuel }
}

it.each([vec(3, 10, -7), vec(450, -2800, -1000), vec(-1600, 3200, 1800)])(
  'preserves every component of the vector RK4 burn for %o',
  (deltaV) => {
    const time = 300
    const ship = createShip('earth', low)
    const settings = engine(2, ship.dryMass + ship.fuel)
    const { mass, exhaust, thrust } = settings
    const schedule = { ignition: 0, duration: 0, mainKg: 0 }
    scheduleBurn(ship, time, norm(deltaV), exhaust, 1, schedule)
    const { ignition, duration } = schedule
    const axis = unit(deltaV)
    const flow = thrust / exhaust
    let state = kepler(low, mu, ignition)
    const turn = duration * Math.sqrt(mu / norm(state.position) ** 3)
    const steps = Math.max(8, Math.ceil(turn / 0.02))
    const h = duration / steps
    for (let i = 0; i < steps; i++)
      state = advance(state, h, (at, dt) =>
        add(times(axis, thrust / (mass - flow * (i * h + dt))), at, -mu / norm(at) ** 3),
      )
    const actual = flyBurn(low, 0, mu, time, deltaV, settings)
    expect(actual.time).toBe(ignition + duration)
    expect(actual.state).toEqual(state)
  },
)

it.each([
  [0, 12],
  [3, 12],
  [0, 3000],
  [3, 3000],
])('matches the flown guidance at level %i over %i m/s', (level, size) => {
  const time = 300
  const before = kepler(low, mu, time)
  // Mostly prograde, with a part across the orbit.
  const deltaV = times(unit(add(before.velocity, before.position, 1e-4)), size)
  const actual = flown(low, burnNode(time, deltaV, before), before, level)
  // Turning costs the real ship a few kilograms. Predict from its lighter mass.
  const spent = actual.mass / Math.exp(-size / engineExhaust(level))
  expect(24_000 - spent).toBeGreaterThan(0)
  expect(24_000 - spent).toBeLessThan(8)
  const exact = flyBurn(low, 0, mu, time, deltaV, engine(level, spent))
  // The last tick is throttled down rather than cut short.
  expect(Math.abs(exact.time - actual.time)).toBeLessThan(1 / 60)
  const drift = kepler(exact.state, mu, actual.time - exact.time)
  expect(norm(sub(drift.position, actual.state.position))).toBeLessThan(0.5)
  expect(norm(sub(drift.velocity, actual.state.velocity))).toBeLessThan(1e-3)
  // A plan only knows the mass before the turn.
  const plan = flyBurn(low, 0, mu, time, deltaV, engine(level))
  const end = kepler(plan.state, mu, actual.time - plan.time)
  expect(norm(sub(end.position, actual.state.position))).toBeLessThan(30)
  expect(norm(sub(end.velocity, actual.state.velocity))).toBeLessThan(0.1)
  expect(Math.abs(plan.mass - actual.mass)).toBeLessThan(8)
})

it('coasts exactly when there is nothing to burn and starts from any earlier epoch', () => {
  const still = flyBurn(low, 100, mu, 900, vec(), engine(0))
  expect(still).toMatchObject({ state: kepler(low, mu, 800), time: 900, mass: 24_000 })
  const push = vec(0, 400, 900)
  const a = flyBurn(low, 0, mu, 900, push, engine(1))
  const b = flyBurn(kepler(low, mu, 500), 500, mu, 900, push, engine(1))
  expect(norm(sub(a.state.position, b.state.position))).toBeLessThan(1e-4)
  expect(b.time).toBe(a.time)
})

it('shapes a long capture into a circle where the impulse alone would miss', () => {
  // 3.2 km/s of braking at the low point of an escape.
  const fast: State = { position: vec(6.778e6), velocity: vec(0, 10_900) }
  const start = kepler(fast, mu, -2000)
  const ship = engine(0)
  const impulse = vec(0, Math.sqrt(mu / 6.778e6) - 10_900)
  const raw = flyBurn(start, 0, mu, 2000, impulse, ship)
  expect(conic(raw.state, mu).eccentricity).toBeGreaterThan(0.002)
  const residual = (deltaV: Vec3): [number, number, number] => {
    const { position: p, velocity: v } = flyBurn(start, 0, mu, 2000, deltaV, ship).state
    const up = unit(p)
    return [
      inner(v, up),
      inner(v, cross(vec(0, 0, 1), up)) - Math.sqrt(mu / norm(p)),
      inner(v, vec(0, 0, 1)),
    ]
  }
  const shaped = shapeBurn(impulse, residual, 1e-6)!
  const end = flyBurn(start, 0, mu, 2000, shaped, ship)
  expect(conic(end.state, mu).eccentricity).toBeLessThan(1e-9)
  expect(norm(shaped) / norm(impulse)).toBeCloseTo(1, 1)
  // A poor guess still lands on the same burn.
  const again = shapeBurn(vec(300, -2000, 200), residual, 1e-6)!
  expect(norm(sub(again, shaped))).toBeLessThan(1e-4)
})

it('gives up on a goal no burn can reach', () => {
  expect(shapeBurn(vec(1), ({ x }) => [x * x + 100, 0, 0])).toBeNull()
  expect(shapeBurn(vec(1), () => [NaN, 0, 0])).toBeNull()
  expect(shapeBurn(vec(1), ({ x, y }) => [x - 400, y, x - 300])).toBeNull()
})
