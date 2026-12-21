import { expect, it } from 'vitest'
import type { FieldSample, Flight, MissionKind, PortCommand, PortId } from '../core/contracts'
import { reportLimit } from '../core/missions'
import { emptyShipLog, portPose } from '../core/ports'
import { createPortControl } from '../flight/portControl'
import { telemetry, zeroControls } from '../flight/telemetry'
import { createEphemeris } from '../physics'
import { planMeeting } from '../physics/meeting'
import { makePort, seatShip } from '../physics/ports'
import { createShip } from '../ship'
import { createDockPilot } from '../ship/dockPilot'
import { solarSystem } from '../universe'
import { createProgression } from './index'
import { createMissionTracker } from './missionTracker'

const sol = solarSystem()
const earth = sol.bodies.find((b) => b.id === 'earth')!
const remote = {
  star: { ...sol.star, id: 'hyg/42', position: { x: 1e20, y: -1e20, z: 1e20 } },
  bodies: [
    { ...sol.bodies[0]!, id: 'hyg/42' },
    { ...earth, parentId: 'hyg/42', id: 'hyg/42/p1' },
    { ...sol.bodies.find((b) => b.id === 'phobos')!, parentId: 'hyg/42/p1', id: 'hyg/42/p1/m1' },
  ],
  companions: [],
}

function orbit(id = 'earth', time = -100, system = sol) {
  const tree = createEphemeris(system)
  tree.sample(time)
  const body = tree.sources.find((s) => s.body.id === id)!.body
  const r = body.radius + 400_000
  const ship = createShip(id, {
    position: { x: r, y: 0, z: 0 },
    velocity: { x: 0, y: Math.sqrt(body.mu / r), z: 0 },
  })
  const nav = {
    controls: zeroControls(),
    target: id,
    warp: 1,
    paused: false,
    rails: false,
    nodes: [],
    trajectory: null,
  }
  return { ...telemetry(tree, nav, ship).read(ship, time), ship, nav }
}

// Keep the real progression's borrowed journal. Reuse mutable flight and
// field inputs as the host does, with a new tracker across a restore or jump.
class Journey {
  tracker = createMissionTracker()
  readonly game = createProgression('sandbox', 1)
  readonly samples: FieldSample[] = []
  log = emptyShipLog()
  f = orbit()

  constructor() {
    this.game.advance(this.f, 0)
    this.observe()
  }
  get proofs() {
    return this.tracker.ledger.active!.proofs
  }
  observe(f: Flight = this.f) {
    this.tracker.observe(f, this.game.journal, this.log, this.samples)
  }
  restore() {
    const saved = structuredClone(this.tracker.ledger)
    this.tracker.dispose()
    this.tracker = createMissionTracker(saved)
    this.observe()
    expect(this.tracker.revision).toBe(0)
    return saved
  }
  accept(kind: MissionKind, bodyId = this.f.ship.frameId, systemId = 'sun') {
    const order = { kind, bodyId, systemId }
    this.tracker.accept(
      order,
      { ...this.f, paused: true },
      this.game.journal,
      this.log,
      this.samples,
    )
    return order
  }
  travel(id: string, system = sol) {
    this.f = orbit(id, this.f.time + 10, system)
    this.game.advance(this.f, 0)
    this.observe()
  }
  finishScan() {
    expect(this.game.act({ type: 'scan' }, this.f).accepted).toBe(true)
    this.f.time++
    this.game.advance(this.f, 1)
    return this.f.time
  }
  scan() {
    this.finishScan()
    this.observe()
  }
  collect() {
    expect(this.game.act({ type: 'collect' }, this.f).accepted).toBe(true)
    this.observe()
  }
  firstLight() {
    this.accept('survey')
    this.scan()
    this.collect()
    this.tracker.file(this.f.time)
    expect(this.tracker.merit).toBe(2)
  }
  sample(longitude: number, latitude = 0) {
    this.f.ship.landed = true
    this.samples.push({
      latitude,
      longitude,
      bodyId: this.f.ship.frameId,
      kind: 'core',
      altitude: 0,
      time: ++this.f.time,
    })
    this.observe()
  }
  port(command: PortCommand) {
    const { ship, time, nav } = this.f
    const port = createPortControl(sol, ship, nav, time, this.log, this.game.journal)
    port.select({ createDockPilot, planMeeting }, time)
    port.command(command, 3, () => {})
    this.log = port.log
    this.f.station = port.sampler()(ship.frameId, ship.position, time)
    port.dispose()
    this.observe()
  }
  dock(bodyId: PortId) {
    this.travel(bodyId)
    const pose = portPose()
    makePort(sol, bodyId)!.sample(this.f.time, pose)
    seatShip(this.f.ship, pose)
    this.port({ type: 'capture' })
    expect(this.log.berth?.bodyId).toBe(bodyId)
  }
  depart() {
    this.port({ type: 'depart' })
    expect(this.log.berth).toBeNull()
  }
}

it('uses the discovery time when the observer arrives a fixed step late', () => {
  const j = new Journey()
  j.accept('survey')
  const scanned = j.finishScan()
  j.f.time += 1 / 60
  j.observe()
  expect(j.proofs).toEqual([{ type: 'discover', bodyId: 'earth', time: scanned }])
  j.restore()
  j.collect()
  j.tracker.file(j.f.time)
  expect(j.tracker.merit).toBe(2)
})

it('keeps a discovery pending until its recorded time', () => {
  const j = new Journey()
  j.accept('survey')
  const scanned = j.finishScan()
  j.observe({ ...j.f, time: scanned - 1 / 60 })
  expect(j.proofs).toHaveLength(0)
  j.observe()
  expect(j.proofs).toEqual([{ type: 'discover', bodyId: 'earth', time: j.f.time }])
})

it('records a fresh survey and dust once, even with a rename and a restore between actions', () => {
  const j = new Journey()
  const order = j.accept('survey')
  const accepted = j.tracker.ledger
  order.bodyId = 'moon'
  j.accept('field')
  j.observe()
  j.tracker.file(-100)
  expect(j.tracker.ledger).toBe(accepted)
  j.scan()
  expect(j.proofs).toEqual([{ type: 'discover', bodyId: 'earth', time: -99 }])
  expect(accepted.active?.proofs).toEqual([])
  const saved = j.restore()
  Object.assign(saved.active!.proofs[0]!, { bodyId: 'moon' })
  j.game.act({ type: 'rename', id: 'earth', name: 'Pale Blue Dot' }, j.f)
  j.observe()
  expect(j.tracker.revision).toBe(0)
  j.collect()
  expect(j.proofs[1]).toEqual({ type: 'dust', time: -99, bodyId: 'earth' })
  j.tracker.cancel()
  j.tracker.file(-100)
  j.tracker.file(NaN)
  expect(j.tracker.merit).toBe(0)
  j.tracker.file(-99)
  const ledger = j.tracker.ledger
  const report = ledger.reports[0]!
  for (const value of [ledger, ledger.reports, report, report.proofs, ...report.proofs])
    expect(Object.isFrozen(value)).toBe(true)
  expect(report).toMatchObject({ kind: 'survey', bodyId: 'earth', started: -100, filed: -99 })
  j.tracker.file(-99)
  j.accept('survey')
  expect(j.tracker.ledger).toBe(ledger)
  expect(j.tracker.revision).toBe(2)
  const restore = j.restore()
  Object.assign(restore.reports[0]!, { kind: 'voyage' })
  j.accept('survey')
  expect(j.tracker.stats()).toMatchObject({ merit: 2, reports: 1, revision: 0 })
})

it('gates merit, cancellation, the last report slot and disposal', () => {
  const j = new Journey()
  j.accept('delivery')
  expect(j.tracker.ledger.active).toBeNull()
  j.accept('field')
  j.tracker.cancel()
  j.firstLight()
  const report = j.tracker.ledger.reports[0]!
  const reports = Array.from({ length: reportLimit }, (_, i) => ({
    ...report,
    bodyId: 'world/' + i,
  }))
  const full = createMissionTracker({ active: null, reports })
  j.tracker = full
  j.accept('field')
  expect(full.ledger.active).toBeNull()
  expect(full.merit).toBe(2 * reportLimit)
  full.dispose()
  full.dispose()
  j.accept('field')
  j.observe()
  expect(full.stats()).toMatchObject({ disposed: true, reports: 0, active: '' })
})

it('requires a completed scan at each inertial bearing, including the exact 45° boundary', () => {
  const j = new Journey()
  j.scan()
  j.accept('baseline')
  const before = structuredClone(j.game.journal)
  const f = j.f
  const { position } = f.ship
  const r = position.x
  const speed = f.ship.velocity.y
  expect(j.tracker.requestReading(f)).toBe('')
  j.observe()
  expect(j.proofs).toEqual([])
  f.time++
  j.tracker.finishReading(f)
  j.restore()
  position.x = -r
  j.tracker.finishReading(f)
  expect(j.proofs).toHaveLength(1)
  position.x = r
  f.time += 86_400
  expect(j.tracker.requestReading(f)).toContain('45')
  // Reorienting in place or rotating with the globe grants no new reading.
  f.ship.attitude.w = 0
  f.ship.attitude.y = 1
  position.x = r * Math.cos((44.99 * Math.PI) / 180)
  position.z = r * Math.sin((44.99 * Math.PI) / 180)
  j.tracker.finishReading(f)
  expect(j.proofs).toHaveLength(1)
  position.z = position.x = r / Math.SQRT2
  expect(j.tracker.requestReading(f)).toBe('')
  j.tracker.finishReading({ ...f, warp: 2 })
  expect(j.tracker.revision).toBe(0)
  j.tracker.finishReading(f)
  expect(j.proofs[0]).toMatchObject({ type: 'reading', x: 1, y: 0, z: 0, height: 400_000, speed })
  expect(j.proofs[1]).toMatchObject({ type: 'reading', time: f.time, y: 0 })
  expect(j.tracker.requestReading(f)).toBeNull()
  j.tracker.finishReading(f)
  j.tracker.file(f.time)
  expect(j.tracker.merit).toBe(3)
  expect(j.game.journal).toEqual(before)
})

it('rechecks free flight, selection and live telemetry when the scan finishes', () => {
  const j = new Journey()
  j.scan()
  j.accept('baseline')
  const f = j.f
  const station = {
    id: 'earth',
    pose: portPose(),
    docked: true,
    selected: false,
    range: 0,
    ready: false,
  } as const
  const bad: Partial<Flight>[] = [
    { target: null },
    { target: orbit('moon').primary },
    { primary: orbit('moon').primary },
    { sources: orbit().sources }, // Same IDs but a disconnected ephemeris.
    { sources: orbit(remote.star.id, 0, remote).sources },
    { paused: true },
    { rails: true },
    { station },
    { warp: 5 },
    { altitude: 0 },
    { altitude: 1 },
    { density: 1e-9 },
    { clearance: 0 },
    { clearance: NaN },
    { time: Infinity },
    { time: -200 },
    ...[
      { heat: 1 },
      { integrity: 0 },
      { frameId: 'moon' },
      { landed: true },
      { velocity: { x: 0, y: 0, z: NaN } },
    ].map((patch) => ({ ship: { ...f.ship, ...patch } })),
  ]
  for (const patch of bad) {
    expect(j.tracker.requestReading(f)).toBe('')
    j.tracker.finishReading({ ...f, ...patch })
    expect(j.proofs).toHaveLength(0)
  }
  j.tracker.cancel()
  expect(j.tracker.requestReading(f)).toBeNull()
  j.tracker.finishReading(f)
  expect(j.tracker.ledger.active).toBeNull()
})

it('returns to a visited moon by identity and measures solar elevation from the ship', () => {
  const j = new Journey()
  j.travel('moon')
  j.scan()
  j.accept('return', 'moon')
  expect(j.tracker.ledger.active).toBeNull()
  j.travel('earth')
  j.accept('return', 'moon')
  expect(j.tracker.ledger.active).toMatchObject({ fromId: 'earth', bodyId: 'moon' })
  j.game.act({ type: 'rename', id: 'moon', name: 'Home' }, j.f)
  expect(j.tracker.requestReading(j.f)).toBeNull()
  j.travel('moon')
  const f = j.f
  const planet = f.primary.frame.parent!.position
  const moon = f.primary.frame.position
  const x = -planet.x - moon.x - f.ship.position.x
  const expected = Math.atan2(x, Math.hypot(planet.y + moon.y, planet.z + moon.z))
  j.observe()
  expect(j.proofs).toHaveLength(0)
  j.tracker.finishReading(f)
  const proof = j.proofs[0]!
  if (proof.type !== 'reading') throw new Error('Expected a reading')
  expect(proof.elevation).toBeCloseTo((expected * 180) / Math.PI, 10)
  expect(proof.bodyId).toBe('moon')
  j.tracker.file(f.time)
  expect(j.tracker.merit).toBe(3)
})

it('needs two fresh sites, followed by real orbital clearance above terrain and air', () => {
  const j = new Journey()
  j.sample(42)
  j.accept('field')
  j.restore()
  j.observe()
  expect(j.proofs).toEqual([])
  j.sample(-180)
  j.restore()
  j.sample(180)
  expect(j.proofs).toHaveLength(1)
  j.travel('moon')
  j.sample(30)
  j.travel('earth')
  j.sample(12)
  expect(j.proofs).toMatchObject([
    { type: 'sample', index: 1 },
    { type: 'sample', index: 4 },
  ])
  j.observe()
  const f = orbit('earth', j.f.time + 1)
  const { radius, atmosphere } = earth
  for (const patch of [
    { periapsis: 0 },
    { periapsis: radius + atmosphere!.top },
    { energy: 0, apoapsis: null, period: null },
    { apoapsis: f.primary.soi },
  ])
    j.observe({ ...f, orbit: { ...f.orbit, ...patch } })
  j.observe({ ...f, reliefBound: f.altitude + 1 })
  j.observe(orbit('moon', f.time))
  j.log = { ...j.log, berth: { bodyId: 'earth', time: f.time } }
  j.observe(f)
  expect(j.proofs).toHaveLength(2)
  j.log = emptyShipLog()
  j.observe(f)
  expect(j.proofs[2]).toEqual({ type: 'orbit', time: f.time, bodyId: 'earth' })
  j.tracker.file(f.time)
  expect(j.tracker.merit).toBe(4)
})

it('credits changes to the field log in order, using only samples inside the mission interval', () => {
  const j = new Journey()
  j.accept('field')
  j.f.ship.landed = true
  const start = j.f.time
  for (const [offset, longitude] of [
    [-1, 5],
    [1, 6],
    [3, 7],
    [5, 8],
  ] as const)
    j.samples.push({
      bodyId: 'earth',
      time: start + offset,
      kind: 'core',
      latitude: 0,
      longitude,
      altitude: 0,
    })
  j.f.time += 4
  j.observe()
  expect(j.proofs).toMatchObject([
    { type: 'sample', time: start + 1, index: 1 },
    { type: 'sample', time: start + 3, index: 2 },
  ])
  j.restore()
  j.observe()
  expect(j.proofs).toHaveLength(2)
})

it('keeps the latest local camp at acceptance, even after close samples and a reload', () => {
  const j = new Journey()
  j.firstLight()
  j.accept('transect')
  expect(j.tracker.ledger.active).toBeNull()
  j.sample(30)
  j.sample(179.875)
  j.travel('moon')
  j.sample(50)
  j.travel('earth')
  j.accept('transect')
  j.sample(-179.87501)
  expect(j.proofs).toEqual([])
  j.restore()
  expect(j.tracker.ledger.active?.reference).toBe(1)
  j.sample(-179.875)
  expect(j.proofs[0]).toMatchObject({ type: 'sample', index: 4 })
  j.f = orbit('earth', j.f.time + 30)
  j.restore()
  j.observe()
  j.observe({ ...j.f, paused: true })
  expect(j.proofs).toHaveLength(1)
  j.f.time += 1 / 60
  j.observe()
  expect(j.proofs[1]?.type).toBe('orbit')
  j.tracker.file(j.f.time)
  expect(j.tracker.merit).toBe(7)
})

it.each(['spectrometer', 'relay'] as const)(
  'credits a real departure with %s after a stock retry',
  (payload) => {
    const j = new Journey()
    j.dock('earth')
    j.depart()
    j.accept('shakedown')
    j.restore()
    const stale = { ...j.log, berth: { bodyId: 'earth' as const, time: j.f.time } }
    j.tracker.observe(j.f, j.game.journal, stale, j.samples)
    j.observe()
    expect(j.proofs).toEqual([])
    j.dock('earth')
    j.depart()
    expect(j.proofs).toMatchObject([{ type: 'dock', bodyId: 'earth', call: 2 }])
    j.dock('moon')
    j.port({ type: 'fit', outfit: { finish: 'ivory', payload } })
    j.depart()
    expect(j.proofs).toHaveLength(1)
    j.dock('earth')
    j.restore()
    j.observe()
    expect(j.proofs).toMatchObject([{ type: 'dock', bodyId: 'earth', call: 3 }])
    j.depart()
    expect(j.proofs[1]).toEqual({ type: 'depart', time: j.f.time, bodyId: 'earth', payload })
    j.tracker.file(j.f.time)
    expect(j.tracker.merit).toBe(2)
  },
)

it('delivers a new sample only to a fresh capture at the same world', () => {
  const j = new Journey()
  j.firstLight()
  j.accept('delivery')
  j.dock('earth')
  j.depart()
  j.sample(12)
  j.restore()
  j.dock('moon')
  j.depart()
  j.travel('earth')
  expect(j.proofs).toMatchObject([{ type: 'sample', index: 0 }])
  j.dock('earth')
  expect(j.proofs[1]).toMatchObject({ type: 'dock', bodyId: 'earth', call: 2 })
  j.tracker.file(j.f.time)
  expect(j.tracker.merit).toBe(7)
})

it('records fresh calls at both circuit ports in order, ignoring intervening visits', () => {
  const j = new Journey()
  j.firstLight()
  j.accept('circuit')
  j.dock('moon')
  j.restore()
  j.depart()
  expect(j.proofs).toEqual([])
  j.dock('earth')
  j.restore()
  j.depart()
  j.dock('mars')
  j.depart()
  expect(j.proofs).toHaveLength(1)
  j.dock('moon')
  expect(j.proofs).toMatchObject([
    { type: 'dock', bodyId: 'earth', call: 1 },
    { type: 'dock', bodyId: 'moon', call: 2 },
  ])
  j.tracker.file(j.f.time)
  expect(j.tracker.merit).toBe(8)
})

it('ties remote dust to a fresh world across a frame boundary and saves the reading for home', () => {
  const j = new Journey()
  j.firstLight()
  j.accept('baseline')
  j.tracker.finishReading(j.f)
  j.f.time += 1000
  j.f.ship.position.y = j.f.ship.position.x
  j.f.ship.position.x = 0
  j.tracker.finishReading(j.f)
  j.tracker.file(j.f.time)
  j.accept('voyage')
  j.travel('moon')
  j.scan()
  expect(j.proofs).toEqual([])
  j.travel(remote.star.id, remote)
  j.restore()
  j.scan()
  expect(j.proofs).toEqual([])
  function approachMoon() {
    j.travel('hyg/42/p1', remote)
    const moon = j.f.sources[2]!
    const { x, y, z } = moon.frame.position
    const range = moon.body.radius + 100_000
    expect(range).toBeGreaterThan(moon.soi)
    Object.assign(j.f.ship.position, { x: x + range, y, z })
    j.f.target = moon
  }
  approachMoon()
  const scanned = j.finishScan()
  j.f.time += 1 / 60
  j.observe()
  expect(j.proofs).toEqual([{ type: 'discover', bodyId: 'hyg/42/p1/m1', time: scanned }])
  j.restore()
  j.travel('moon')
  j.collect()
  expect(j.proofs).toHaveLength(1)
  approachMoon()
  j.collect()
  expect(j.proofs[1]).toMatchObject({ type: 'dust', bodyId: 'hyg/42/p1/m1' })
  expect(j.tracker.requestReading(j.f)).toBeNull()
  j.travel('earth')
  j.restore()
  j.observe()
  expect(j.proofs).toHaveLength(2)
  j.tracker.finishReading(j.f)
  expect(j.proofs[2]).toMatchObject({ type: 'reading', bodyId: 'earth' })
  j.tracker.file(j.f.time)
  expect(j.tracker.merit).toBe(13)
})
