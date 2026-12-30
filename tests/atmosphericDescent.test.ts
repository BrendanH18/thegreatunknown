import { afterEach, expect, it, vi } from 'vitest'
import { arrivalTime, circularStart } from '../src/flight/arrival'
import { telemetry, zeroControls } from '../src/flight/telemetry'
import { flightWarning } from '../src/game/guide'
import { createEphemeris } from '../src/physics'
import { inner, norm } from '../src/physics/vectors'
import { createShip } from '../src/ship'
import { inLandingRange, trimRisk, unassistedRisk } from '../src/ui/landingRisk'
import { solarSystem } from '../src/universe'
import { openJourney } from './fixtures/journey'

const system = solarSystem()
const mars = system.bodies.find((body) => body.id === 'mars')!
const hz = 60
afterEach(() => vi.unstubAllGlobals())

it.each([
  [60_000, 'retrograde'],
  [104_000, 'retrograde'],
  [104_000, 'level'],
] as const)(
  'allows three seconds to react after deorbiting from %i m over Mars with %s',
  (height, hold) => {
    const ship = circularStart(mars, arrivalTime, height, 0, 0, 90)
    const { play, t, close } = openJourney(system, 1, 'sandbox', { ship, time: arrivalTime })
    const landing = t.landing!
    const throttle = (value: number) => play.dispatch({ type: 'control', axis: 'throttle', value })
    try {
      play.dispatch({ type: 'hold', hold: 'retrograde' })
      let released = false
      let alertTime: number | undefined
      let braking = false
      let recovered = false
      for (let tick = 1; tick <= 600 * hz && !t.endCause; tick++) {
        play.step(1 / hz)
        const flight = t.current()
        const down = -inner(ship.position, ship.velocity) / norm(ship.position)
        const side2 = inner(ship.velocity, ship.velocity) - down * down
        const instruments = landing.instruments()
        const gap = instruments?.reading.gap ?? (flight.clearance ?? flight.altitude) - 8
        const danger = instruments
          ? trimRisk(
              instruments.reading,
              instruments.throttle,
              instruments.hover,
              Math.cos((instruments.reading.tilt * Math.PI) / 180),
            ) && inLandingRange(flight, instruments)
          : unassistedRisk(flight)
        // Let the ship turn, then burn down to near the speed of the spinning surface.
        if (tick === 30 * hz) throttle(1)
        if (!released && side2 < 230 ** 2) {
          throttle(0)
          if (hold === 'level') {
            landing.command({ type: 'mode', mode: 'level' })
            landing.command({ type: 'throttle', value: 0.03 })
          }
          released = true
        }
        if (alertTime === undefined) {
          if (!danger) continue
          expect(released).toBe(true)
          expect(landing.active).toBe(false)
          expect(instruments?.mode ?? ship.hold).toBe(hold)
          expect(flightWarning(flight)).toMatch(/^In atmosphere/)
          expect(gap).toBeGreaterThan(5000)
          alertTime = flight.time
        }
        if (!braking) {
          expect(danger).toBe(true)
          if (flight.time - alertTime < 3) continue
          throttle(1)
          braking = true
        } else if (down <= 0) {
          expect(flight.controls.throttle).toBe(1)
          expect(danger).toBe(false)
          expect(gap).toBeGreaterThan(1000)
          recovered = true
          break
        }
      }
      expect(t.endCause).toBe('')
      expect(recovered).toBe(true)
    } finally {
      close()
    }
  },
  30_000,
)

function approach(id: string, altitude: number, down: number, across = 0, throttle = 0) {
  const body = system.bodies.find((b) => b.id === id)!
  const ship = createShip(id, {
    position: { x: 0, y: 0, z: -(body.radius + altitude) },
    velocity: { x: across, y: 0, z: down },
  })
  const nav = {
    controls: { ...zeroControls(), throttle },
    target: null,
    warp: 1,
    paused: false,
    rails: false,
    trajectory: null,
    nodes: [],
  }
  return telemetry(createEphemeris(system), nav, ship).read(ship, arrivalTime)
}

it('keeps a heavy Earth ship quiet when drifting, climbing or well above the fall', () => {
  for (const down of [-50, 0, 1, 20])
    expect(unassistedRisk(approach('earth', 8000, down))).toBe(false)
  expect(unassistedRisk(approach('earth', 80_000, 300))).toBe(false)
  expect(unassistedRisk(approach('earth', 8000, 300))).toBe(true)
})

it('leaves a low orbit, a clearing pass, gas giants and distant vacuum forecasts alone', () => {
  const circular = Math.sqrt(mars.mu / (mars.radius + 6000))
  expect(unassistedRisk(approach('mars', 6000, 0, circular))).toBe(false)
  const pass = approach('mars', 6000, 150, 5000)
  expect(pass.orbit.periapsis).toBeGreaterThan(mars.radius)
  expect(unassistedRisk(pass)).toBe(false)
  expect(unassistedRisk(approach('jupiter', 8000, 500))).toBe(false)
  expect(unassistedRisk(approach('moon', 8000, 500))).toBe(false)
  expect(unassistedRisk(approach('mars', 140_000, 1500))).toBe(false)
})

it('waits for the braking horizon and clears when present thrust can stop the fall', () => {
  expect(unassistedRisk(approach('mars', 10_000, 200))).toBe(false)
  expect(unassistedRisk(approach('mars', 10_000, 300))).toBe(true)
  expect(unassistedRisk(approach('mars', 10_000, 300, 0, 1))).toBe(false)
  // Even a minute's travel isn't enough room for a heavy ship at this speed.
  expect(unassistedRisk(approach('mars', 80_000, 1000))).toBe(true)
})
