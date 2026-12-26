import { afterEach, expect, it, vi } from 'vitest'
import { defaultSettings } from '../src/core'
import type { FlightRecord, PortId, PortCommand, Ship, ShipLog } from '../src/core/contracts'
import { dockReading, portPose } from '../src/core/ports'
import { createActions } from '../src/flight/actions'
import { arrive } from '../src/flight/arrival'
import type { Passage } from '../src/flight/journey'
import { flightSurface, restoredShip, sandboxStart } from '../src/flight/journeyOrbit'
import { trackFlight } from '../src/flight/journeyRecord'
import { createLanding } from '../src/flight/landing'
import { createTicks } from '../src/flight/ticks'
import { createProgression } from '../src/game'
import { currentRecord } from '../src/game/flightRecord'
import { createMissionTracker } from '../src/game/missionTracker'
import { createForecast, createOrbitStepper } from '../src/physics'
import { planMeeting } from '../src/physics/meeting'
import { makePort, readDock, seatShip, verifyBerth } from '../src/physics/ports'
import { createPilot } from '../src/ship'
import { createDockPilot } from '../src/ship/dockPilot'
import { solarSystem } from '../src/universe'

const system = solarSystem()
const seed = 1
const dt = 1 / 60
const cleanup: (() => void)[] = []
afterEach(() => {
  for (const fn of cleanup.splice(0)) fn()
  vi.unstubAllGlobals()
})
function flight(id: PortId = 'earth', record?: FlightRecord, visitOmitted = false) {
  vi.stubGlobal('document', { hidden: false })
  const initial = record
    ? { ship: restoredShip(system, record), time: record.voyage.snapshot.time }
    : id === 'earth'
      ? arrive(
          system.bodies.find((b) => b.id === 'earth')!,
          false,
        )
      : sandboxStart(system, 'sandbox', id)
  const { ship, time } = initial
  const missions = createMissionTracker(
    record && 'missions' in record ? record.missions : undefined,
  )
  const game = createProgression('sandbox', seed, record?.voyage.snapshot.journal, missions)
  const surface = flightSurface(seed)
  const sim = createForecast(system, surface)
  const t = createTicks(
    ship,
    time,
    sim.dynamics,
    createOrbitStepper(system, surface),
    createPilot(),
    game.journal.upgrades.engine,
    sim.beginPrediction,
    record && {
      temperatureK: record.temperatureK,
      shieldKg: record.shieldKg,
      integrity: ship.integrity,
    },
    surface,
    system,
    {
      createLanding,
      seed,
      missions,
      journal: visitOmitted ? { ...game.journal, visited: [] } : game.journal,
      ...(record &&
        'shipLog' in record && { shipLog: record.shipLog, expedition: record.expedition }),
    },
  )
  const controls = { read: vi.fn(), rebind: vi.fn(), stats: () => ({}), dispose: vi.fn() }
  const actions = createActions(t, {
    settings: defaultSettings(),
    game,
    isolated: false,
    campaign: { live: true },
    input: controls,
    audio: { update: vi.fn(), cue: vi.fn(), unlock: vi.fn(), stats: () => ({}), dispose: vi.fn() },
    focus: vi.fn(),
    store: () => true,
    diagnostics: () => ({}),
  })
  const log = trackFlight(
    {
      ship,
      system,
      time,
      record,
      voyage: { authority: { seed, mode: 'sandbox', generatorVersion: 1 } },
    } as Passage,
    game,
    t,
    actions,
  )
  log.adopt()
  cleanup.push(() => {
    log.dispose()
    actions.dispose()
  })
  const ports = t.ports!
  function open() {
    expect(t.openPort({ createDockPilot, planMeeting })).toBe('')
  }
  function command(c: PortCommand) {
    const elapsed = t.portCommand(c, game.journal.upgrades.engine, game.journal.upgrades.shield)
    if (elapsed) game.advance(t.current(), 0)
    log.observe()
    return elapsed
  }
  function step(n = 1) {
    for (let i = 0; i < n; i++) actions.step(dt)
    game.advance(t.current(), dt * n)
    log.switched()
  }
  function dock(limit = 9000) {
    command({ type: 'mode', mode: 'approach' })
    command({ type: 'pace' })
    command({ type: 'pace' })
    let i = 0
    while (!ports.display.reading!.ready && i++ < limit) step()
    expect(ports.display.reading!.ready, JSON.stringify(ports.display.reading)).toBe(true)
    step(120)
    expect(ports.pace).toBe(1)
    command({ type: 'capture' })
    expect(ports.attached, ports.display.message).toBe(true)
  }
  return { t, ports, open, step, dock, command, log, controls, actions, ship, time, game }
}

it.each(['earth', 'moon', 'mars', 'jupiter', 'saturn'] as const)(
  'flies, saves, restores, services and releases a moving %s berth',
  (id) => {
    const a = flight(id)
    const { t, ports, command, ship } = a
    ship.fuel -= 100
    const kg = ship.fuel
    expect(t.current().station?.range).toBeCloseTo(160, 1)
    a.open()
    expect(t.hold('prograde')).toBe(false)
    expect(t.warp(10)).toBe(false)
    expect(a.log.problem()).toContain('Close station')
    command({ type: 'capture' })
    expect(ports.attached).toBe(false)
    command({ type: 'service' })
    expect(ship.fuel).toBe(kg)
    a.dock()
    expect(a.controls.read).not.toHaveBeenCalled()
    expect(ship.fuel).toBeLessThan(kg - 20)
    expect(t.present(0).station?.docked).toBe(true)
    const captured = t.current().time
    const pos = { ...ship.position }
    const reserve = ship.fuel
    command({ type: 'close' })
    expect(ports.active).toBe(true)
    const outfit = { finish: 'cobalt', payload: 'spectrometer' } as const
    command({ type: 'fit', outfit })
    expect(ports.display.message).toBe('Fitted · Cobalt · Spectrometer')
    expect(t.present(0.5).outfit).toEqual(outfit)
    a.actions.dispatch({ type: 'control', axis: 'throttle', value: 1 })
    a.step(600)
    expect(t.current().time - captured).toBeCloseTo(10, 5)
    expect(ship.fuel).toBe(reserve)
    expect(ship.position).not.toEqual(pos)
    expect(a.log.problem()).toBe('')
    a.log.observe()
    const record = currentRecord(a.log.snapshot())
    expect(record.shipLog).toEqual({
      outfit,
      berth: { bodyId: id, time: captured },
      calls: [{ bodyId: id, count: 1, first: captured, last: captured }],
    })
    const b = flight(id, record)
    b.open()
    expect(b.ship).toEqual(ship)
    b.step(30)
    verifyBerth(system, b.ship, b.t.current().time, b.ports.log)
    b.command({ type: 'service' })
    expect(b.ship).toMatchObject({ fuel: 18000, dryMass: 6000, integrity: 1, heat: 0 })
    expect(b.t.entry.read()).toMatchObject({ temperatureK: 300, shieldKg: 24 })
    b.actions.pause(true)
    b.command({ type: 'depart' })
    expect(b.ports.attached).toBe(true)
    b.actions.pause(false)
    b.command({ type: 'depart' })
    expect(b.ports.attached).toBe(false)
    expect(b.ports.display.reading!.closing).toBeCloseTo(-0.55, 4)
    b.step(60)
    expect(b.ports.display.reading!.gap).toBeGreaterThan(0.5)
    expect(b.ports.stats().fenderContacts).toBe(0)
    expect(b.ports.display.message).toContain('Released')
    b.command({ type: 'close' })
    expect(b.ports.active).toBe(false)
    expect(b.t.hold('damp')).toBe(true)
    b.log.observe()
    const departed = currentRecord(b.log.snapshot())
    expect(departed.shipLog).toEqual({ ...record.shipLog, berth: null })
    expect(record.shipLog.berth).not.toBeNull()
    b.open()
    b.dock()
    expect(b.ports.log.calls[0]!.count).toBe(2)
    expect(b.ports.log.calls[0]!.first).toBe(captured)
    expect(b.ports.log.calls[0]!.last).toBeGreaterThan(captured)
  },
  20000,
)

it('carries Sea trials through a saved berth and credits exactly one fitted departure', () => {
  const a = flight()
  const order = { kind: 'shakedown', bodyId: 'earth', systemId: 'sun' } as const
  const tracker = a.t.missions!
  tracker.accept(order, a.t.current(), a.game.journal, a.ports.log, [])
  expect(tracker.ledger.active).toMatchObject({ ...order, proofs: [] })
  a.open()
  a.dock()
  const docked = currentRecord(a.log.snapshot())
  expect(docked.missions.active?.proofs).toMatchObject([{ type: 'dock', call: 1 }])
  const b = flight('earth', docked)
  b.open()
  b.command({ type: 'fit', outfit: { finish: 'cobalt', payload: 'relay' } })
  b.command({ type: 'depart' })
  b.command({ type: 'close' })
  const resumed = b.t.missions!
  expect(resumed.ledger.active?.proofs).toMatchObject([
    { type: 'dock', call: 1 },
    { type: 'depart', payload: 'relay' },
  ])
  b.step()
  resumed.file(b.t.current().time)
  resumed.file(b.t.current().time)
  expect(b.t.current().merit).toBe(2)
  expect(b.t.present(0.5).merit).toBe(2)
  expect(b.log.stats().missionCount).toBe(1)
  const filed = currentRecord(b.log.snapshot())
  expect(filed.missions.reports).toHaveLength(1)
  expect(filed.missions.active).toBeNull()
  expect(docked.missions.active?.proofs).toHaveLength(1)
  expect(flight('earth', filed).t.current().merit).toBe(2)
}, 20000)

function intercept(ship: Ship, time: number, offset: number, gap: number, speed: number) {
  const pose = portPose()
  makePort(system, 'earth')!.sample(time, pose)
  seatShip(ship, pose)
  for (const k of ['x', 'y', 'z'] as const) {
    ship.position[k] += gap * pose.out[k] + offset * pose.right[k]
    ship.velocity[k] -= speed * pose.out[k]
  }
}

it.each([true, false])('keeps a fast off-centre ship clear with controls open = %s', (active) => {
  const a = flight()
  intercept(a.ship, a.time, 12, 0.2, 40)
  a.t.synchronize()
  if (active) a.open()
  a.step()
  expect(a.ports.stats().fenderContacts).toBe(1)
  expect(a.ports.attached).toBe(false)
  const read = dockReading()
  readDock(a.ship, a.t.current().station!.pose, read)
  expect(read.gap).toBeGreaterThan(0)
  expect(read.closing).toBeLessThan(-0.3)
  expect(a.t.contact).toBe(false)
  if (!active) a.open()
  else {
    a.step(60)
    expect(a.ports.display.message).toContain('Safety fender')
  }
  a.command({ type: 'mode', mode: 'retreat' })
  a.step(60 * 50)
  expect(a.ports.display.reading!.gap).toBeGreaterThan(24)
  expect(a.ports.stats().fenderContacts).toBe(1)
})

it('stops a retrograde burn into Far Lantern on first contact and returns control', () => {
  const a = flight('moon')
  a.open()
  a.dock()
  a.command({ type: 'depart' })
  a.command({ type: 'close' })
  const before = a.ship.fuel
  a.t.autopilot!.engage({ program: 'altitude', altitude: 104000 }, a.t.current().time)
  expect(a.t.autopilot!.engaged).toBe(true)
  for (let i = 0; i < 120 * 60 && a.t.autopilot!.engaged; i++) a.step()
  expect(a.ports.stats().fenderContacts).toBe(1)
  expect(a.actions.read().message).toContain('Move clear')
  expect(a.t.autopilot!.engaged).toBe(false)
  expect(a.t.planning.display.guidance).toBeNull()
  expect(a.t.nav.controls.throttle).toBe(0)
  expect(a.ship.fuel).toBeGreaterThan(before - 500)
  const fuel = a.ship.fuel
  a.step(120)
  expect(a.ship.fuel).toBeCloseTo(fuel, 1)
  expect(a.ports.stats().fenderContacts).toBe(1)
}, 15000)

it.each(['earth', 'moon', 'mars', 'jupiter', 'saturn'] as const)(
  'clears the %s lane under jet power before a retrograde burn',
  (id) => {
    const a = flight(id)
    a.open()
    a.command({ type: 'mode', mode: 'clear' })
    a.step(60 * 150)
    const d = a.ports.display
    expect(d.message).toBe('Clear of arrays · speed matched')
    expect(d.reading!.offset).toBeGreaterThan(120)
    expect(d.reading!.drift).toBeLessThan(0.02)
    expect(a.ports.stats().fenderContacts).toBe(0)
    expect(a.ship.fuel).toBeLessThan(18000)
    expect(a.ship.fuel).toBeGreaterThan(17700)
    a.command({ type: 'mode', mode: 'manual' })
    a.step()
    expect(d.mode).toBe('manual')
  },
  15000,
)

it.each([0, 40, -49, 100])(
  'flies around the station from behind at %i m lateral offset',
  (offset) => {
    const a = flight()
    intercept(a.ship, a.time, offset, -300, 0)
    a.open()
    a.dock(60 * 550)
    expect(a.ports.stats().fenderContacts).toBe(0)
    expect(a.ship.fuel).toBeLessThan(18000)
  },
  20000,
)

it('aborts away from the rear face and never crosses the station', () => {
  const a = flight()
  intercept(a.ship, a.time, 0, -74, 0)
  a.open()
  a.command({ type: 'mode', mode: 'retreat' })
  a.step(60 * 70)
  expect(a.ports.display.reading!.gap).toBeLessThan(-100)
  expect(a.ports.stats().fenderContacts).toBe(0)
})

it('sweeps a full hull crossing between two ticks without capturing', () => {
  const a = flight()
  intercept(a.ship, a.time, 0, 2, 6000)
  a.open()
  a.step()
  expect(a.ports.stats().fenderContacts).toBe(1)
  expect(a.ports.display.reading!.gap).toBeGreaterThan(0)
  expect(a.ports.attached).toBe(false)
})

it('does not allow a new call without the corresponding primary visit', () => {
  const a = flight('earth', undefined, true)
  intercept(a.ship, a.time, 0, 0.4, 0)
  a.open()
  a.command({ type: 'capture' })
  expect(a.ports.display.message).toContain('Visit log full')
  expect(a.ports.attached).toBe(false)
  expect(a.ports.log.calls).toHaveLength(0)
})

function missed() {
  const a = flight()
  const port = makePort(system, 'earth')!
  const pose = portPose()
  port.sample(a.time + 3, pose)
  Object.assign(a.ship.position, pose.position)
  Object.assign(a.ship.velocity, pose.velocity)
  a.t.synchronize()
  a.open()
  return a
}

it('holds motion and the fuel debit at a quote, including cancel and stale confirmation', () => {
  const a = missed()
  const saved = structuredClone(a.ship)
  a.command({ type: 'quote' })
  expect(a.ports.frozen, a.ports.display.message).toBe(true)
  a.step(200)
  expect(a.t.stats().accepted).toBe(0)
  expect(a.t.current().time).toBe(a.time)
  expect(a.ship).toEqual(saved)
  a.command({ type: 'cancel' })
  expect(a.ports.frozen).toBe(false)
  expect(a.ship).toEqual(saved)
  a.command({ type: 'quote' })
  a.ship.fuel = 0
  a.command({ type: 'confirm' })
  expect(a.t.current().time).toBe(a.time)
  expect(a.ship).toEqual({ ...saved, fuel: 0 })
  expect(a.ports.display.message).toContain('changed')
  a.command({ type: 'quote' })
  expect(a.ports.frozen).toBe(false)
  expect(a.ports.display.message).toContain('fuel')
})

it('charges exactly one transfer and then flies the last 160 m on the standard pilot', () => {
  const a = missed()
  const tank = a.ship.fuel
  a.command({ type: 'quote' })
  const trip = structuredClone(a.ports.display.quote!)
  a.command({ type: 'confirm' })
  a.command({ type: 'confirm' })
  expect(a.t.current().time).toBe(trip.arrival)
  expect(a.t.present(0).time).toBe(trip.arrival)
  expect(a.ship.fuel).toBe(tank - trip.fuel)
  expect(a.ship.position).toEqual(trip.position)
  expect(a.ports.display.reading!.range).toBeCloseTo(160, 3)
  expect(a.ports.attached).toBe(false)
  a.dock()
  expect(a.ship.fuel).toBeLessThan(tank - trip.fuel)
  expect(a.t.current().time).toBeGreaterThan(trip.arrival + 50)
})

it('rejects a misplaced ship before carrying it to a stored berth', () => {
  const a = flight()
  const record = currentRecord(a.log.snapshot())
  const berth = { bodyId: 'earth', time: a.time } as const
  const shipLog: ShipLog = {
    ...record.shipLog,
    berth,
    calls: [{ bodyId: 'earth', first: a.time, last: a.time, count: 1 }],
  }
  a.ship.hold = 'damp'
  expect(() => verifyBerth(system, a.ship, a.time, shipLog)).toThrow(/moving berth/)
  expect(a.t.current().station!.range).toBeCloseTo(160, 1)
})
