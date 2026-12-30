import { expect, it, onTestFinished } from 'vitest'
import type { StepResult, Vec3 } from '../core/contracts'
import { telemetry, zeroControls } from '../flight/telemetry'
import { flightReliefBound } from '../planet/flightGround'
import { createShip } from '../ship'
import { burnVector } from '../ship/burn'
import { solarSystem } from '../universe'
import { bearingPlan, bearingSite } from './bearingPlan'
import { conic, kepler } from './kepler'
import { createOrbitStepper } from './stepper'
import { add, inner, norm, times, unit, vec } from './vectors'

// Seed 1 controller flights after the first bearing. Mimas Cut at Up 40
// (then 60 s reading the gauges) and Up 60. Deimos Cut from Rate +3.
const climbs = [
  ['mimas', 21074434.717, vec(69018.817, 168796.75, -89996.273), vec(-3.417, 31.364, -15.81)],
  ['mimas', 21074347.617, vec(69607.917, 166752.088, -88986.479), vec(5.368, 52.205, -26.943)],
  ['deimos', 21074527.417, vec(-4451.349, -1917.79, 4041.175), vec(-2.025, -1.242, 1.852)],
] as const

function launch([id, time, position, velocity]: readonly [string, number, Vec3, Vec3]) {
  const ground = { height: flightReliefBound, reliefBound: flightReliefBound }
  const solver = createOrbitStepper(solarSystem(), ground)
  onTestFinished(() => solver.dispose())
  const ship = createShip(id, { position, velocity })
  const nav = {
    controls: zeroControls(),
    target: id,
    warp: 1,
    paused: true,
    rails: false,
    nodes: [],
    trajectory: null,
  }
  const flight = telemetry(solver, nav, ship, ground).read(ship, time)
  return { solver, ship, flight }
}

it.each(climbs)('clears the second bearing and a revolution from %s at %f', (...start) => {
  const { solver, ship, flight } = launch(start)
  const { time, primary } = flight
  const { body, soi } = primary
  const node = bearingPlan(flight)!
  expect(node).toEqual(bearingPlan(flight))
  expect(node.time).toBeGreaterThan(time + 40)
  if (body.id === 'deimos') {
    expect(flight.orbit.apoapsis).toBeGreaterThan(soi)
    expect(node.prograde).toBeLessThan(0)
  }

  // Use the chart's impulse basis, but coast numerically with the real tides
  // and the entire terrain envelope solid. Controller tests cover finite thrust.
  const delay = node.time - time
  const delta = burnVector(node, kepler(ship, body.mu, delay))
  const initial = unit(ship.position)
  const idle = { active: false, accelerationAt() {} }
  const out: StepResult = { frameId: '', seconds: 0, rails: false, reason: 'normal' }
  function coast(t: number, seconds: number) {
    solver.advance(ship, body.id, idle, t, seconds, false, out)
    expect(out).toMatchObject({ frameId: body.id, seconds, reason: 'normal' })
  }
  coast(time, delay)
  ship.velocity = add(ship.velocity, delta)
  const period = conic(ship, body.mu).period!
  let elapsed = 0
  while (inner(initial, unit(ship.position)) > Math.cos((46 * Math.PI) / 180)) {
    expect(elapsed).toBeLessThan(period / 2)
    coast(node.time + elapsed, 30)
    elapsed += 30
  }
  const scan = conic(ship, body.mu)
  expect(scan.periapsis).toBeGreaterThan(body.radius + flightReliefBound(body))
  expect(scan.apoapsis).toBeLessThan(soi)
  coast(node.time + elapsed, period - elapsed)
})

it('checks the site before launch, but only proposes a free, rising coast with fuel', () => {
  const { flight, ship } = launch(climbs[0])
  const node = bearingPlan(flight)!
  const parked = { ...flight, ship: { ...ship, landed: true } }
  expect(bearingSite(parked)).toBe(true)
  expect(bearingPlan(parked)).toBeUndefined()
  expect(bearingPlan({ ...flight, nodes: [node] })).toBeUndefined()
  const controls = { ...flight.controls, throttle: 0.1 }
  expect(bearingPlan({ ...flight, controls })).toBeUndefined()
  expect(bearingPlan({ ...flight, clearance: 0 })).toBeUndefined()
  expect(bearingPlan({ ...flight, time: NaN })).toBeUndefined()
  expect(bearingPlan({ ...flight, ship: { ...ship, fuel: 10 } })).toBeUndefined()
  expect(bearingPlan({ ...flight, ship: { ...ship, deltaV: 1 } })).toBeUndefined()
  const falling = { ...ship, velocity: times(ship.velocity, -1) }
  expect(bearingPlan({ ...flight, ship: falling })).toBeUndefined()
  // A rising arc that barely reaches scanner height has too little room.
  ship.velocity = times(ship.velocity, 0.1)
  expect(bearingPlan(flight)).toBeUndefined()
  ship.velocity = times(ship.position, 0.001)
  expect(bearingPlan(flight)).toBeUndefined()
  ship.position = times(flight.primary.body.pole, norm(ship.position))
  expect(bearingSite(flight)).toBe(false)
  expect(bearingPlan(flight)).toBeUndefined()
})
