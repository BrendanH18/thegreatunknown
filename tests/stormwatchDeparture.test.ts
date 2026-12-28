import { afterEach, expect, it, vi } from 'vitest'
import type { FlightRecord, Meeting, PlanMeeting, PortCommand } from '../src/core/contracts'
import { highOrbitAltitude, highOrbitFeeKg, portPose } from '../src/core/ports'
import { circularStart } from '../src/flight/arrival'
import { restoredShip, sandboxStart } from '../src/flight/journeyOrbit'
import { currentRecord } from '../src/game/flightRecord'
import { makePort, seatShip, verifyBerth } from '../src/physics/ports'
import { createDockPilot } from '../src/ship/dockPilot'
import { solarSystem } from '../src/universe'
import { openJourney } from './fixtures/journey'

const system = solarSystem()
const jupiter = system.bodies.find((body) => body.id === 'jupiter')!
const cleanup: (() => void)[] = []
afterEach(() => {
  for (const close of cleanup.splice(0)) close()
  vi.unstubAllGlobals()
})

// Substitute only the tug's trajectory. Fly the quoted endpoint with the real
// clock, presentation, pilot, station constraint and flight record.
function flight(record?: FlightRecord, id: 'jupiter' | 'mars' = 'jupiter') {
  const start = record
    ? { ship: restoredShip(system, record), time: record.voyage.snapshot.time }
    : sandboxStart(system, 'sandbox', id)
  const { ship, time } = start
  const port = makePort(system, id)!
  if (!record) {
    const pose = portPose()
    port.sample(time, pose)
    seatShip(ship, pose)
  }
  const { t, game, log, close } = openJourney(system, 1, 'sol', start, record)
  cleanup.push(close)
  const arrival = time + 1_500_000
  const { position, velocity } = circularStart(jupiter, arrival, highOrbitAltitude, 0, 0, 90)
  const trip: Meeting = {
    position,
    velocity,
    departure: time,
    arrival,
    highOrbit: true,
    fuel: highOrbitFeeKg,
    deltaV: 12_000,
    periapsis: port.radius,
  }
  const planMeeting = vi.fn<PlanMeeting>(() => ({ ok: true, trip }))
  expect(t.openPort({ createDockPilot, planMeeting })).toBe('')
  function command(c: PortCommand, level = game.journal.upgrades.engine) {
    const elapsed = t.portCommand(c, level, game.journal.upgrades.shield)
    // Refresh the same live advice that a tick at the berth would, without
    // moving the ship or running down the cooldown.
    if (elapsed || c.type === 'capture') game.advance(t.current(), 0)
    log.observe()
    return elapsed
  }
  return { ship, time, ports: t.ports!, t, log, trip, planMeeting, command }
}

it('holds a serviced berth until separate consent, then hands control back in high orbit', () => {
  const { ship, time, ports, t, log, trip, planMeeting, command } = flight()
  command({ type: 'quoteHigh' })
  expect(ports.frozen).toBe(false)
  ship.fuel -= 1
  command({ type: 'capture' })
  command({ type: 'quoteHigh' })
  expect(ports.frozen).toBe(false)
  expect(ports.display.message).toContain('Service')
  expect(planMeeting).not.toHaveBeenCalled()
  command({ type: 'service' })
  command({ type: 'fit', outfit: { finish: 'graphite', payload: 'relay' } })
  const before = currentRecord(log.snapshot())
  command({ type: 'quoteHigh' })
  expect(ports.display).toMatchObject({ quote: trip, berth: true, canDepart: false })
  expect(ports.frozen).toBe(true)
  for (const type of ['quoteHigh', 'confirm', 'confirmTow', 'depart', 'service'] as const)
    expect(command({ type })).toBe(0)
  t.tick(1 / 60, 0)
  expect(t.present(0.5).time).toBe(time)
  expect(t.current().station?.docked).toBe(true)
  expect(log.snapshot()).toEqual(before)
  expect(planMeeting).toHaveBeenCalledTimes(1)

  expect(command({ type: 'confirmHigh' })).toBe(trip.arrival - time)
  expect(planMeeting).toHaveBeenCalledTimes(2)
  for (const call of planMeeting.mock.calls)
    expect(call).toEqual([system, ports.display.port, ship, time, 0, 'highOrbit'])
  expect(ports.active).toBe(false)
  expect(ports.attached).toBe(false)
  expect(ports.frozen).toBe(false)
  expect(ports.stats().berth).toBe(false)
  expect(command({ type: 'confirmHigh' })).toBe(0)
  expect(ship).toMatchObject({
    position: trip.position,
    velocity: trip.velocity,
    attitude: before.voyage.snapshot.ship.attitude,
    angularVelocity: before.voyage.snapshot.ship.angularVelocity,
    hold: 'damp',
    fuel: 17_500,
  })
  expect(ship.deltaV).toBeLessThan(before.voyage.snapshot.ship.deltaV)
  expect(t.current().altitude).toBeCloseTo(highOrbitAltitude, 3)
  expect(t.present(0)).toMatchObject({ time: trip.arrival, station: null, ship })
  const after = currentRecord(log.snapshot())
  expect(after.shipLog).toEqual({ ...before.shipLog, berth: null })
  expect(before.voyage.snapshot.journal.objective).toBe('Service ship → Depart → Move clear')
  expect(after.voyage.snapshot.journal).toEqual({
    ...before.voyage.snapshot.journal,
    objective: 'Check Autopilot → Fly to… → Callisto',
  })
  expect(after.missions).toEqual(before.missions)
  expect(restoredShip(system, after)).toEqual(ship)
  expect(t.hold('prograde')).toBe(true)
  t.tick(1 / 60, 0)
  expect(t.current().time).toBeGreaterThan(trip.arrival)
})

it('cancels or reloads the berth without retaining consent to depart', () => {
  const a = flight()
  a.command({ type: 'capture' })
  const saved = a.log.snapshot()
  expect(saved.voyage.snapshot.journal.objective).toBe('Service ship → Depart → Move clear')
  for (const type of ['cancel', 'close'] as const) {
    a.command({ type: 'quoteHigh' })
    a.command({ type })
    a.command({ type: 'confirmHigh' })
    expect(a.ports.frozen).toBe(false)
    expect(a.log.snapshot()).toEqual(saved)
  }
  a.command({ type: 'quoteHigh' })
  const b = flight(a.log.snapshot())
  expect(b.ports.display.quote).toBeNull()
  b.command({ type: 'confirmHigh' })
  expect(b.log.snapshot()).toEqual(saved)
  b.t.tick(1 / 60, 0)
  verifyBerth(system, b.ship, b.t.current().time, b.ports.log)
})

it('rejects other ports and a ship that has moved off the collar', () => {
  const mars = flight(undefined, 'mars')
  mars.command({ type: 'capture' })
  mars.command({ type: 'quoteHigh' })
  expect(mars.planMeeting).not.toHaveBeenCalled()
  const a = flight()
  a.command({ type: 'capture' })
  a.command({ type: 'quoteHigh' })
  a.ship.position.x += 1
  a.command({ type: 'confirmHigh' })
  a.command({ type: 'quoteHigh' })
  expect(a.planMeeting).toHaveBeenCalledTimes(1)
  expect(a.ports.attached).toBe(true)
  expect(a.ports.frozen).toBe(false)
  expect(a.ship.fuel).toBe(18_000)
})

it('refuses a changed route, ship or engine even if the tug fee stays the same', () => {
  const a = flight()
  a.command({ type: 'capture' })
  const saved = structuredClone(a.ship)
  const original = structuredClone(a.trip)
  for (const change of [
    () => a.trip.velocity.x++,
    () => a.trip.arrival++,
    () => (a.ship.integrity = 0.9),
    () => a.ship.fuel--,
  ]) {
    a.command({ type: 'quoteHigh' })
    expect(a.ports.frozen).toBe(true)
    change()
    const before = structuredClone(a.ship)
    expect(a.command({ type: 'confirmHigh' })).toBe(0)
    expect(a.ports.display.message).toContain('changed')
    expect(a.ports.attached).toBe(true)
    expect(a.ports.frozen).toBe(false)
    expect(a.ship).toEqual(before)
    a.ship.fuel = saved.fuel
    a.ship.integrity = saved.integrity
    Object.assign(a.trip, structuredClone(original))
  }
  a.command({ type: 'quoteHigh' })
  expect(a.command({ type: 'confirmHigh' }, 1)).toBe(0)
  expect(a.ports.attached).toBe(true)
})

it('rejects the wrong transfer type, fee or epoch at both quote and confirmation', () => {
  const a = flight()
  a.command({ type: 'capture' })
  const saved = a.log.snapshot()
  const ordinary = { ...a.trip }
  delete ordinary.highOrbit
  for (const invalid of [
    ordinary,
    { ...a.trip, tow: { required: 10, available: 0, supply: 0 } },
    { ...a.trip, fuel: 499 },
    { ...a.trip, departure: a.time + 1 },
    { ...a.trip, arrival: Infinity },
  ]) {
    a.planMeeting.mockReturnValueOnce({ ok: true, trip: invalid })
    a.command({ type: 'quoteHigh' })
    expect(a.ports.frozen).toBe(false)
    a.command({ type: 'quoteHigh' })
    expect(a.ports.frozen).toBe(true)
    a.planMeeting.mockReturnValueOnce({ ok: true, trip: invalid })
    a.command({ type: 'confirmHigh' })
    expect(a.ports.frozen).toBe(false)
    expect(a.log.snapshot()).toEqual(saved)
  }
})
