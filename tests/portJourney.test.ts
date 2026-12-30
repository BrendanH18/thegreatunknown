import { afterEach, expect, it, vi } from 'vitest'
import type { FlightRecord, PortId, PortCommand, Ship, ShipLog } from '../src/core/contracts'
import { dockReading, portPose } from '../src/core/ports'
import { arrive } from '../src/flight/arrival'
import { restoredShip, sandboxStart } from '../src/flight/journeyOrbit'
import { currentRecord } from '../src/game/flightRecord'
import { planMeeting } from '../src/physics/meeting'
import { makePort, readDock, seatShip, verifyBerth } from '../src/physics/ports'
import { createShip } from '../src/ship'
import { createDockPilot } from '../src/ship/dockPilot'
import { stationDeparture } from '../src/ui/autopilotPrograms'
import { solarSystem } from '../src/universe'
import { openJourney } from './fixtures/journey'

const system = solarSystem()
const seed = 1
const dt = 1 / 60
const cleanup: (() => void)[] = []
afterEach(() => {
  for (const fn of cleanup.splice(0)) fn()
  vi.unstubAllGlobals()
})
function flight(id: PortId = 'earth', record?: FlightRecord, visitOmitted = false) {
  const initial = record
    ? { ship: restoredShip(system, record), time: record.voyage.snapshot.time }
    : id === 'earth'
      ? arrive(
          system.bodies.find((b) => b.id === 'earth')!,
          false,
        )
      : sandboxStart(system, 'sandbox', id)
  const {
    t,
    ship,
    time,
    game,
    controls,
    play: actions,
    log,
    close,
  } = openJourney(
    system,
    seed,
    record?.voyage.snapshot.journal.mode ?? 'sandbox',
    initial,
    record,
    visitOmitted,
  )
  cleanup.push(close)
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

it.each([
  ['moon', 104, 'back', 10, 'block'],
  ['moon', 104, 'back', 20, 'caution'],
  ['moon', 104, 'back', 30, 'caution'],
  ['moon', 104, 'back', 40, 'caution'],
  ['moon', 104, 'back', 60, 'caution'],
  ['moon', 104, 'right', 13, 'caution'],
  ['moon', 104, 'right', 16, 'clear'],
  ['moon', 104, 'in', 40, 'caution'],
  ['mars', 250, 'back', 32, 'caution'],
  ['saturn', 100_000, 'back', 24, 'caution'],
] as const)(
  'checks the %s departure to %i km after holding %s for %i s (%s)',
  (id, km, direction, seconds, verdict) => {
    const a = flight(id)
    a.open()
    a.command({ type: 'mode', mode: 'manual' })
    const forward = direction === 'in' ? 1 : direction === 'back' ? -1 : 0
    const right = direction === 'right' ? 1 : 0
    a.command({ type: 'move', forward, right, up: 0 })
    a.step(seconds * 60)
    a.command({ type: 'close' })
    checkDeparture(a, id, km, verdict)
  },
  15000,
)

it.each([
  // Seconds of In, Out, Left, then free coast before requesting the quote.
  [0, 0, 12, 0, 'clear'],
  [0, 0, 16, 0, 'caution'],
  [20, 0, 14, 0, 'caution'],
  [40, 0, 16, 0, 'clear'],
  [40, 0, 20, 0, 'caution'],
  [40, 0, 20, 22, 'caution'],
  [50, 50, 16, 0, 'caution'],
] as const)(
  'checks Far Lantern after Move clear, In %i, Out %i, Left %i and coast %i (%s)',
  (inward, outward, left, coast, verdict) => {
    checkDeparture(alongsideLantern(inward, outward, left, coast), 'moon', 104, verdict)
  },
  15000,
)

function alongsideLantern(inward: number, outward: number, left: number, coast: number) {
  const a = flight('moon')
  a.open()
  a.command({ type: 'mode', mode: 'clear' })
  a.step(150 * 60)
  expect(a.ports.display.message).toBe('Clear of arrays · speed matched')
  a.command({ type: 'mode', mode: 'manual' })
  for (const [forward, seconds] of [
    [1, inward],
    [-1, outward],
  ] as const) {
    if (!seconds) continue
    a.command({ type: 'move', forward, right: 0, up: 0 })
    a.step(seconds * 60)
  }
  a.command({ type: 'move', forward: 0, right: -1, up: 0 })
  a.step(left * 60)
  a.command({ type: 'close' })
  if (coast) a.step(coast * 60)
  return a
}

it('offers Move clear again when the fender interrupts a departure beside the arrays', () => {
  const a = alongsideLantern(40, 0, 20, 22)
  a.open()
  const { display } = a.ports
  expect(display.reading!.gap).toBeLessThan(0)
  a.command({ type: 'mode', mode: 'clear' })
  for (let i = 0; i < 60 * 60 && !a.ports.stats().fenderContacts; i++) a.step()
  expect(a.ports.stats().fenderContacts).toBe(1)
  expect(display.mode).toBe('manual')
  a.step(60)
  expect(display.message).toBe('Safety fender · choose Move clear again')
  a.command({ type: 'mode', mode: 'clear' })
  a.step(150 * 60)
  expect(display.message).toBe('Clear of arrays · speed matched')
  expect(a.ports.stats().fenderContacts).toBe(1)
})

function checkDeparture(
  a: ReturnType<typeof flight>,
  id: PortId,
  km: number,
  verdict: 'clear' | 'block' | 'caution',
) {
  const { actions, t, ports } = a
  expect(ports.stats().fenderContacts).toBe(0)
  const request = { program: 'altitude', altitude: km * 1000 } as const
  actions.dispatch({ type: 'panel', panel: 'autopilot' })
  actions.dispatch({ type: 'quote', request })
  const draft = t.autopilot!.display.draft!
  for (let i = 0; i < 1000 && draft.state === 'computing'; i++) actions.present(1, dt)
  expect(draft.state, draft.reason).toBe('ready')
  const warning = stationDeparture(
    t.current(),
    request,
    draft.quote!.legs[0],
    a.game.journal.upgrades.engine,
  )
  expect(warning).toEqual(verdict === 'clear' ? null : { id, blocked: verdict === 'block' })

  // Bypass the dialog's guard to compare its prediction with the real fender.
  actions.dispatch({ type: 'engage', request })
  expect(t.autopilot!.engaged).toBe(true)
  for (let i = 0; i < 90 * 60 && t.autopilot!.engaged; i++) a.step()
  expect(ports.stats().fenderContacts).toBe(verdict === 'clear' ? 0 : 1)
  expect(t.autopilot!.engaged).toBe(verdict === 'clear')
}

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

it('allows dry capture and reserves full service for the actual berth', () => {
  const a = flight()
  intercept(a.ship, a.time, 0, 0.4, 0)
  a.ship.fuel = 0
  a.open()
  a.command({ type: 'capture' })
  expect(a.ports.attached).toBe(true)
  expect(a.ports.display.canSupply).toBe(false)
  a.command({ type: 'supply' })
  expect(a.ship.fuel).toBe(0)
  a.command({ type: 'service' })
  expect(a.ship.fuel).toBe(18000)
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
  expect(a.ports.frozen).toBe(true)
  const tow = a.ports.display.quote?.tow
  expect(tow).toMatchObject({ available: 0, supply: 40 })
  expect(a.ports.display.message).toBe(
    `Flight held · Ship has 0 of ${Math.ceil(tow!.required)} m/s`,
  )
  a.command({ type: 'confirm' })
  expect(a.ports.frozen).toBe(true)
  expect(a.ship).toEqual({ ...saved, fuel: 0 })
  a.ship.fuel = 1
  a.command({ type: 'confirmTow' })
  expect(a.ports.frozen).toBe(false)
  expect(a.ports.display.message).toContain('changed')
  expect(a.t.current().time).toBe(a.time)
  expect(a.ship).toEqual({ ...saved, fuel: 1 })
})

// Stock Exploration arrivals from the Moon round trip and direct Mars flight
// at 8491d021. Keep testing these saves even as new arrivals change.
const stranded = [
  {
    id: 'earth',
    time: 24392819.565594643,
    position: { x: 3147.503618, y: 6748461.805317, z: -301094.327769 },
    velocity: { x: -9186.604662, y: 89.346613, z: 1905.248665 },
    attitude: { x: -0.540565857, y: 0.329525262, z: 0.697448312, w: -0.335808736 },
  },
  {
    id: 'mars',
    time: 57598051.021308735,
    position: { x: -901123.607098, y: -1368207.903, z: 3204648.95497 },
    velocity: { x: -836.978107, y: -3277.272557, z: -1634.55394 },
    attitude: { x: 0.315587556, y: -0.773203674, z: 0.439619832, w: 0.330597907 },
  },
] as const

it.each(stranded.flatMap((state) => [32, 0].map((fuel) => ({ ...state, fuel }))))(
  'tows a restored $id ship with $fuel kg, then requires approach, capture and service',
  (state) => {
    const { id, time, fuel, attitude } = state
    const ship = { ...createShip(id, state), attitude: { ...attitude }, fuel }
    const start = openJourney(system, seed, 'sol', { ship, time })
    cleanup.push(start.close)
    start.t.nav.target = id
    expect(start.game.act({ type: 'scan' }, start.t.current()).accepted).toBe(true)
    start.game.advance(start.t.current(), 4)
    start.log.observe()
    expect(start.game.act({ type: 'collect' }, start.t.current()).accepted).toBe(true)
    ship.integrity = 0.8
    const saved = currentRecord(start.log.snapshot())
    const a = flight(id, saved)
    a.open()
    const before = structuredClone(a.ship)
    a.command({ type: 'quote' })
    expect(a.ports.display.quote?.tow, a.ports.display.message).toMatchObject({ supply: 40 - fuel })
    expect(a.ports.display.message).toMatch(/^Flight held · Ship has \d+ of \d{1,3},\d{3} m\/s$/)
    a.step(60)
    a.command({ type: 'cancel' })
    expect(a.ports.frozen).toBe(false)
    expect(a.ship).toEqual(before)
    expect(a.t.current().time).toBe(time)
    a.command({ type: 'quote' })
    const trip = a.ports.display.quote!
    expect(trip.fuel).toBe(0)
    expect(trip.deltaV).toBeGreaterThan(2000)
    expect(a.command({ type: 'confirmTow' })).toBe(trip.arrival - time)
    a.command({ type: 'confirmTow' })
    a.command({ type: 'capture' })
    a.command({ type: 'service' })
    expect(a.ports.display.reading!.range).toBeCloseTo(160, 3)
    expect(a.ports.log.calls).toHaveLength(0)
    expect(a.ship).toMatchObject({
      position: trip.position,
      velocity: trip.velocity,
      fuel: 40,
      integrity: 0.8,
    })
    expect(a.t.current().time).toBe(trip.arrival)
    a.command({ type: 'close' })
    // Refresh the objective on leaving the station screen without spending
    // any of the fuel just supplied by the tug.
    a.game.advance(a.t.current(), 0)
    const staged = currentRecord(a.log.snapshot())
    expect(staged.shipLog).toEqual(saved.shipLog)
    expect(staged.voyage.snapshot.journal).toEqual(saved.voyage.snapshot.journal)
    const b = flight(id, staged)
    b.open()
    expect(b.ports.display.canTransfer).toBe(false)
    b.dock()
    expect(b.ship.fuel).toBeGreaterThan(0)
    expect(b.ship.fuel).toBeLessThan(40)
    b.game.advance(b.t.current(), 0)
    const berthed = currentRecord(b.log.snapshot())
    expect(berthed.shipLog.calls).toMatchObject([{ bodyId: id, count: 1 }])
    expect(berthed.voyage.snapshot.journal).toEqual({
      ...saved.voyage.snapshot.journal,
      ...(id === 'mars' && { objective: 'Service ship → Depart → Move clear' }),
    })
    const c = flight(id, berthed)
    c.open()
    expect(c.ports.attached).toBe(true)
    c.command({ type: 'service' })
    expect(c.ship).toMatchObject({ fuel: 18000, integrity: 1 })
  },
  20000,
)

it('charges exactly one transfer and then flies the last 160 m on the standard pilot', () => {
  const a = missed()
  const tank = a.ship.fuel
  a.command({ type: 'quote' })
  const trip = structuredClone(a.ports.display.quote!)
  a.command({ type: 'confirmTow' })
  expect(a.ports.frozen).toBe(true)
  expect(a.ship.fuel).toBe(tank)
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

it('recovers a dry approach after abort and reload without granting a berth or service', () => {
  const state = stranded[0]
  const ship = { ...createShip(state.id, state), attitude: { ...state.attitude }, fuel: 0 }
  const start = openJourney(system, seed, 'sol', { ship, time: state.time })
  cleanup.push(start.close)
  ship.integrity = 0.8
  const a = flight('earth', currentRecord(start.log.snapshot()))
  a.open()
  a.command({ type: 'supply' })
  expect(a.ship.fuel).toBe(0)
  a.command({ type: 'quote' })
  a.command({ type: 'supply' })
  expect(a.ports.frozen).toBe(true)
  expect(a.ship.fuel).toBe(0)
  a.command({ type: 'confirmTow' })
  expect(a.ship.fuel).toBe(40)
  for (const mode of ['approach', 'retreat', 'approach'] as const) {
    a.command({ type: 'mode', mode })
    a.step(60 * 30)
  }
  expect(a.ports.display).toMatchObject({
    fuel: 0,
    canPilot: true,
    canSupply: true,
    canTransfer: false,
    canService: false,
    message: 'Out of propellant',
  })
  expect(a.ports.display.reading!.range).toBeLessThan(100)
  a.command({ type: 'close' })
  const dry = currentRecord(a.log.snapshot())
  const b = flight('earth', dry)
  b.open()
  b.command({ type: 'quote' })
  b.command({ type: 'capture' })
  b.command({ type: 'service' })
  b.command({ type: 'mode', mode: 'approach' })
  b.step(60)
  expect(b.ports.display).toMatchObject({ fuel: 0, quote: null, berth: false, canSupply: true })
  const before = structuredClone(b.ship)
  const time = b.t.current().time
  expect(b.command({ type: 'supply' })).toBe(0)
  expect(b.t.current().time).toBe(time)
  expect(b.ship).toEqual({ ...before, fuel: 40, deltaV: expect.any(Number) })
  expect(b.ship.deltaV).toBeGreaterThan(0)
  expect(b.ports.display).toMatchObject({
    canSupply: false,
    canService: false,
    mode: 'approach',
    message: expect.stringContaining('40 kg'),
  })
  expect(b.ports.log).toEqual(dry.shipLog)
  b.step(60)
  const remaining = b.ship.fuel
  expect(remaining).toBeLessThan(40)
  b.command({ type: 'supply' })
  b.command({ type: 'service' })
  expect(b.ship.fuel).toBe(remaining)
  expect(b.ship.integrity).toBe(0.8)
  b.dock()
  expect(b.ship.fuel).toBeGreaterThan(0)
  const berthed = currentRecord(b.log.snapshot())
  expect(berthed.shipLog.calls).toMatchObject([{ bodyId: 'earth', count: 1 }])
  expect(berthed.voyage.snapshot.journal).toEqual(dry.voyage.snapshot.journal)
  b.command({ type: 'service' })
  expect(b.ship).toMatchObject({ fuel: 18000, integrity: 1 })
}, 20000)
