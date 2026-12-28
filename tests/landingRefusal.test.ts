import { afterEach, expect, it, onTestFinished, vi } from 'vitest'
import type { Ship } from '../src/core/contracts'
import { arrivalTime, circularStart } from '../src/flight/arrival'
import { nearSurfaceStart } from '../src/flight/landingStart'
import { solarSystem } from '../src/universe'
import { openJourney } from './fixtures/journey'

const system = solarSystem()
const dt = 1 / 60
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function practice(bodyId: string) {
  return nearSurfaceStart(
    system,
    1,
    { bodyId, site: null },
    undefined,
    new AbortController().signal,
  )
}

function fly(start: { ship: Ship; time: number }) {
  const { t, ship, play, close } = openJourney(system, 1, 'sandbox', start)
  onTestFinished(close)
  const deck = t.landing!
  function step(ticks = 1) {
    for (let i = 0; i < ticks; i++) play.step(dt)
    expect(t.endCause).toBe('')
    return deck.view()!
  }
  return { deck, t, ship, play, step }
}

it.each([
  ['moon', 1500, 'Δv'],
  ['mars', 5000, 'Δv'],
  ['titan', 18000, 'Air too dense'],
  ['venus', 18000, 'Δv'],
] as const)('keeps a 25 m hover when To orbit refuses on %s', async (body, fuel, reason) => {
  const start = await practice(body)
  start.ship.fuel = fuel
  const { deck, t, ship, step } = fly(start)
  const { throttle } = step(300)
  expect(throttle).toBeGreaterThan(0)
  const before = ship.fuel
  deck.command({ type: 'mode', mode: 'ascent' })
  expect(deck.hovering).toBe(true)
  expect(t.nav.controls.throttle).toBe(throttle)
  expect(ship.hold).toBe('target')
  const first = step()
  expect(first.refused).toBe(true)
  expect(first.message).toContain(reason)
  expect(first.throttle).toBeCloseTo(throttle, 3)
  // Without lift the pads hit within six seconds on all four worlds.
  const held = step(60 * 15)
  expect(held.mode).toBe('rate')
  expect(held.reading.gap).toBeCloseTo(25, 0)
  expect(Math.abs(held.reading.vertical)).toBeLessThan(0.05)
  expect(ship.fuel).toBeLessThan(before)
  expect(ship.integrity).toBe(1)
})

it.each(['level', 'manual'] as const)(
  'keeps full %s braking until the Mars fall stops after a refused Approach',
  async (mode) => {
    const start = await practice('mars')
    const { position, velocity } = start.ship
    const radius = Math.hypot(position.x, position.y, position.z)
    for (const axis of ['x', 'y', 'z'] as const) {
      const up = position[axis] / radius
      position[axis] += (7000 - 25) * up
      velocity[axis] -= 212 * up
    }
    const { deck, ship, step } = fly(start)
    deck.command({ type: 'mode', mode })
    deck.command({ type: 'throttle', value: 1 })
    const { reading } = step()
    expect(reading.gap).toBeGreaterThan(6900)
    expect(reading.vertical).toBeLessThan(-210)
    const { hold } = ship
    deck.command({ type: 'mode', mode: 'approach' })
    expect(ship.hold).toBe(hold)
    expect(step()).toMatchObject({
      mode,
      throttle: 1,
      message: expect.stringMatching(/Approach.*5 km/),
    })
    for (let i = 0; i < 60 && reading.vertical < -1; i++) step(60)
    expect(reading.vertical).toBeGreaterThanOrEqual(-1)
    expect(reading.gap).toBeGreaterThan(100)
    expect(ship.integrity).toBe(1)
    deck.command({ type: 'cut' })
    expect(step()).toMatchObject({ mode: 'manual', throttle: 0, message: 'Engines off' })
  },
)

it('preserves requested rates and pace, then honours Disengage during the refusal', async () => {
  const start = await practice('moon')
  start.ship.fuel = 1500
  const { deck, step, play } = fly(start)
  const rates = { vertical: 2, east: 1, north: -1 }
  deck.command({ type: 'rate', ...rates })
  deck.command({ type: 'pace' })
  step(60)
  deck.command({ type: 'mode', mode: 'ascent' })
  expect(step()).toMatchObject({
    mode: 'rate',
    ...rates,
    pace: 4,
    message: expect.stringContaining('Δv'),
  })
  play.dispatch({ type: 'disengage' })
  expect(step()).toMatchObject({ mode: 'manual', throttle: 0, pace: 1, message: 'Engines off' })
})

it('preserves a held throttle without latching it into manual trim', async () => {
  const start = await practice('moon')
  start.ship.fuel = 1500
  const { deck, play, step } = fly(start)
  play.dispatch({ type: 'control', axis: 'throttle', value: 1 })
  step()
  deck.command({ type: 'mode', mode: 'ascent' })
  expect(deck.view()).toMatchObject({ mode: 'manual', throttle: 1 })
  expect(step()).toMatchObject({ mode: 'manual', throttle: 1 })
  play.dispatch({ type: 'control', axis: 'throttle', value: 0 })
  expect(step().throttle).toBe(0)
})

it('returns to the live Approach message and still cuts on a subsequent loss of fuel', async () => {
  const start = await practice('moon')
  start.ship.fuel = 1500
  const { deck, step, ship } = fly(start)
  deck.command({ type: 'mode', mode: 'approach' })
  expect(step(60 * 25).message).toContain('Hover')
  const clock = vi.spyOn(performance, 'now').mockReturnValue(1000)
  deck.command({ type: 'mode', mode: 'ascent' })
  expect(step().message).toContain('Δv')
  clock.mockReturnValue(6100)
  expect(step()).toMatchObject({
    mode: 'approach',
    refused: false,
    message: expect.stringContaining('Hover'),
  })
  ship.fuel = 0
  expect(step()).toMatchObject({ mode: 'manual', throttle: 0, message: 'Out of propellant' })
})

it('does not mask an urgent braking warning with a refusal', async () => {
  const start = await practice('moon')
  const { deck, step, ship } = fly(start)
  const { up } = step().reading
  for (const axis of ['x', 'y', 'z'] as const) ship.velocity[axis] -= 70 * up[axis]
  deck.command({ type: 'mode', mode: 'ascent' })
  expect(step()).toMatchObject({
    mode: 'rate',
    throttle: 1,
    refused: false,
    message: expect.stringMatching(/^Impact risk/),
  })
})

it('leaves an orbital descent running on refusal, but releases it on Cut', () => {
  const moon = system.bodies.find((b) => b.id === 'moon')!
  const ship = circularStart(moon, arrivalTime, 104_000, 0, 0, 90)
  const { t, deck, step } = fly({ ship, time: arrivalTime })
  deck.command({ type: 'toggle' })
  deck.command({ type: 'mode', mode: 'approach' })
  expect(t.autopilot?.engaged).toBe(true)
  step()
  deck.command({ type: 'mode', mode: 'ascent' })
  expect(step()).toMatchObject({ mode: 'approach', message: expect.stringContaining('low hover') })
  expect(t.autopilot?.engaged).toBe(true)
  deck.command({ type: 'cut' })
  expect(t.autopilot?.engaged).toBe(false)
  expect(step()).toMatchObject({ mode: 'manual', throttle: 0 })
})

it('checks the lunar orbit before giving up thrust to orbital Approach', () => {
  const moon = system.bodies.find((b) => b.id === 'moon')!
  const ship = circularStart(moon, arrivalTime, 500_000, 0, 0, 90)
  const { t, deck, step } = fly({ ship, time: arrivalTime })
  deck.command({ type: 'toggle' })
  deck.command({ type: 'throttle', value: 0.4 })
  step()
  deck.command({ type: 'mode', mode: 'approach' })
  expect(t.autopilot?.engaged).toBe(false)
  expect(step()).toMatchObject({
    mode: 'manual',
    throttle: 0.4,
    message: expect.stringContaining('Lower the orbit first'),
  })
})
