import { expect, it } from 'vitest'
import { arrivalTime, circularStart } from '../../src/flight/arrival'
import { flightSurface } from '../../src/flight/journeyOrbit'
import { createTicks } from '../../src/flight/ticks'
import { createForecast, createOrbitStepper } from '../../src/physics'
import { createPilot } from '../../src/ship'
import { solarSystem } from '../../src/universe'

const sol = solarSystem()
const ice = sol.bodies.find((body) => body.id === 'ganymede')!
const surface = flightSurface(1)

it('backs off a 100,000× coast over Ganymede without consuming the unchecked interval', () => {
  // The equatorial high point near 0.368 rad reaches ~471 m on this arc.
  const ship = circularStart(ice, arrivalTime, 477, 0, 0, 90)
  const fuel = ship.fuel
  const live = createOrbitStepper(sol, surface)
  const ticks = createTicks(
    ship,
    arrivalTime,
    live,
    createOrbitStepper(sol, surface),
    createPilot(),
    0,
  )
  try {
    expect(ticks.warp(100_000)).toBe(true)
    ticks.tick(1 / 60, 0)
    const { accepted } = ticks.stats()
    expect(accepted).toBeGreaterThan(0)
    expect(accepted).toBeLessThan(100_000 / 60)
    expect(ticks.stats()).toMatchObject({ reason: 'approach', warpDrops: 1 })
    expect(ticks.current()).toMatchObject({ time: arrivalTime + accepted, warp: 1, paused: false })
    expect(ticks.present(0.9).time).toBeCloseTo(arrivalTime + 0.9 * accepted, 6)
    expect(ticks.current().altitude).toBeCloseTo(477, 4)
    expect(ticks.contact).toBe(false)
    expect(ship.fuel).toBe(fuel)
    console.info({ accepted, probes: live.stats().probes })
    ticks.tick(1 / 60, 0)
    expect(ticks.stats().accepted).toBe(1 / 60)
  } finally {
    ticks.dispose()
  }
})

it('continues a dense forecast in checked arcs through the first ridge', () => {
  // At 5 m clearance a single 0.05-rad arc would exhaust 16,384 probes.
  const { dynamics, beginPrediction } = createForecast(sol, {
    ...surface,
    height: (_, d) => 472 + Math.max(0, Math.min(10, (d.y - 0.04) * 10000)),
  })
  const ship = circularStart(ice, arrivalTime, 477, 0, 0, 90)
  const path = dynamics.predict(ship, ice.id, arrivalTime, null, [])
  expect(dynamics.stats().predictionEnd).toBe('surface')
  expect(path.points.length).toBeGreaterThan(2)
  const request = beginPrediction(ship, ice.id, arrivalTime, null, [])
  let result = null
  for (let i = 0; !result && i < 1000; i++) result = request.step(64)
  expect(result).toEqual(path)
  const r = ice.radius + 477
  const rate = Math.sqrt(ice.mu / r ** 3) - ice.spinRate
  expect(path.points.at(-1)!.time - arrivalTime).toBeCloseTo(Math.asin(0.0405) / rate, 5)
  dynamics.dispose()
})
