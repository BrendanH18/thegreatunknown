import { afterEach, expect, it, onTestFinished, vi } from 'vitest'
import { nearSurfaceStart } from '../src/flight/landingStart'
import { practiceGap } from '../src/flight/practiceWorlds'
import { transferWorlds } from '../src/flight/transferWorld'
import { assembler, authorize, pieces } from '../src/game/chunkedCodec'
import { landingRuntime } from '../src/physics/landingContact'
import { norm, times } from '../src/physics/vectors'
import { engineExhaust } from '../src/ship/burn'
import { solarSystem } from '../src/universe'
import { openJourney } from './fixtures/journey'

const seed = 1
const system = solarSystem()
const signal = new AbortController().signal
type Journey = ReturnType<typeof openJourney>

afterEach(() => vi.unstubAllGlobals())

async function marsHover() {
  const body = system.bodies.find((b) => b.id === 'mars')!
  const site = { latitude: -20.205171955749393, longitude: 163.43553895130754 }
  const start = await nearSurfaceStart(system, seed, { bodyId: body.id, site }, undefined, signal)
  const { ship } = start
  // Start at the recorded pad gap, still at rest relative to rotating Mars.
  const scale = 1 + (4.110228648455814 - practiceGap) / norm(ship.position)
  ship.position = times(ship.position, scale)
  ship.velocity = times(ship.velocity, scale)
  const gravity = body.mu / body.radius ** 2
  ship.fuel = ship.dryMass * Math.expm1((42.01722345231101 * gravity) / engineExhaust(3))
  return start
}

function advance(flight: Journey, ticks: number) {
  for (let i = 0; i < ticks; i++) {
    flight.play.step(1 / 60)
    flight.log.switched()
  }
}

async function reload(flight: Journey) {
  expect(flight.log.saveProblem()).toBe('')
  const { record, approach } = flight.log.checkpoint()
  expect(approach).toBe(false)
  expect(record).toMatchObject({ surface: { bodyId: 'mars' } })
  expect(record.voyage.events.filter((event) => event.kind === 'landing')).toHaveLength(1)

  // The account transfer checks the resting footprint without a running solver.
  // Ordinary reload must independently verify support in a fresh contact world.
  const open = transferWorlds({
    async submit() {
      throw Error('Unexpected star request in Sol')
    },
    stats: () => ({}),
    dispose() {},
  })
  const world = await open('sandbox', seed, signal)
  onTestFinished(() => world.dispose())
  const header = { mode: 'sandbox', seed, time: record.voyage.snapshot.time, revision: 1 } as const
  const archive = assembler()
  for (const part of pieces(header, record)) archive.append(part)
  const saved = await authorize('sandbox', archive.finish(header), world.authority, signal)
  await world.verifyStart(saved)
  const start = await nearSurfaceStart(system, seed, undefined, saved, signal)
  const resumed = openJourney(system, seed, 'sandbox', start, saved)
  onTestFinished(resumed.close)
  return resumed
}

it('lands after braking westward on Mars, restores the landing and lifts off under power', async () => {
  await landingRuntime()
  const flight = openJourney(system, seed, 'sandbox', await marsHover())
  onTestFinished(flight.close)
  const { t, ship, log } = flight
  const deck = t.landing!
  const rate = (vertical: number, east = 0) =>
    deck.command({ type: 'rate', vertical, east, north: 0 })
  function drift() {
    const { east, north } = deck.view()!.reading
    return Math.hypot(east, north)
  }

  // Read the deck at 10 Hz and take three seconds per tap. The original pilot
  // chose Zero rates at 3.1 s, regained hover at 8.4 s and tapped Settle at 11.4 s.
  rate(0, -1)
  advance(flight, 6)
  expect(deck.view()).toMatchObject({ active: true, mode: 'rate', east: -1, siteHazard: '' })
  advance(flight, 3 * 60)
  expect(deck.view()!.reading.east).toBeLessThan(-0.5)
  rate(0)
  for (let i = 0; i < 100 && drift() >= 0.08; i++) advance(flight, 6)
  expect(drift()).toBeLessThan(0.08)
  advance(flight, 3 * 60)
  expect(deck.view()).toMatchObject({
    phase: 'free',
    mode: 'rate',
    siteHazard: '',
    reading: { hazard: '' },
  })
  rate(-0.5)
  for (let i = 0; i < 15 * 60 && !deck.view()!.settling; i++) {
    if (deck.view()!.phase === 'preparing')
      await new Promise<void>((resolve) => setImmediate(resolve))
    advance(flight, 1)
  }
  expect(deck.view()).toMatchObject({ phase: 'contact', settling: true, throttle: 0 })
  expect(log.saveProblem()).not.toBe('')
  const fuel = ship.fuel
  expect(fuel).toBeGreaterThan(0)

  // The original landing stayed balanced on two diagonal pads for over two minutes.
  for (let i = 0; i < 20 * 60 && !ship.landed; i++) advance(flight, 1)
  const gear = deck.diagnostics().gear
  expect(deck.view(), JSON.stringify(gear)).toMatchObject({ phase: 'supported', settling: false })
  expect(gear.nearPads).toBeGreaterThanOrEqual(3)
  expect(gear.streak).toBeGreaterThanOrEqual(120)
  advance(flight, 5 * 60)
  expect(ship).toMatchObject({ landed: true, integrity: 1, hold: 'manual', fuel })

  const resumed = await reload(flight)
  const launch = resumed.t.landing!
  expect(resumed.ship).toEqual(ship)
  expect(resumed.t.current().time).toBe(t.current().time)
  expect(launch.view()).toMatchObject({ phase: 'supported', throttle: 0 })
  advance(resumed, 60)
  expect(resumed.ship).toMatchObject({ landed: true, fuel })
  launch.command({ type: 'launch' })
  advance(resumed, 1)
  expect(launch.view()!.phase).toBe('lifting')
  expect(launch.view()!.throttle).toBeGreaterThan(0)
  advance(resumed, 4 * 60)
  expect(launch.view()).toMatchObject({ phase: 'free', mode: 'rate', vertical: 3 })
  expect(launch.diagnostics().gear.releaseGap).toBeGreaterThan(4)
  expect(launch.view()!.reading.gap).toBeGreaterThan(4)
  expect(launch.view()!.reading.vertical).toBeGreaterThan(0)
  expect(resumed.ship).toMatchObject({ landed: false, integrity: 1 })
  expect(resumed.ship.fuel).toBeLessThan(fuel)
  expect(resumed.ship.fuel).toBeGreaterThan(0)
}, 15_000)
