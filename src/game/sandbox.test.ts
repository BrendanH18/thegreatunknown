import { expect, it } from 'vitest'
import type { FlightRecord, MissionLedger, Mode, ShieldState } from '../core/contracts'
import { meritOf } from '../core/missions'
import { portPose } from '../core/ports'
import { arrive } from '../flight/arrival'
import { telemetry, zeroControls } from '../flight/telemetry'
import { createEphemeris } from '../physics'
import { createPilot, createShield } from '../ship'
import { solarSystem } from '../universe'
import { currentRecord } from './flightRecord'
import { createEventLog, createProgression } from './index'
import { reviewSandbox, serviceSandbox, type Service, type ServiceContext } from './sandbox'

const commands: Service[] = ['repair', 'refuel', 'resetDrive']
function setup(
  mode: Mode = 'sandbox',
  thermal: ShieldState = { temperatureK: 1200, shieldKg: 4, integrity: 0.7 },
  fuel = 0,
) {
  const system = solarSystem()
  const tree = createEphemeris(system)
  const { ship } = arrive(
    system.bodies.find((b) => b.id === 'earth')!,
    false,
  )
  const time = -20
  tree.sample(time)
  const game = createProgression(mode, 42)
  const { journal } = game
  const shield = createShield(thermal)
  Object.assign(ship, {
    heat: shield.read().heat,
    integrity: thermal.integrity,
    dryMass: 5976 + thermal.shieldKg,
    fuel,
  })
  shield.dispose()
  const pilot = createPilot()
  pilot.refresh(ship, journal.upgrades.engine)
  pilot.dispose()
  const flight = telemetry(
    tree,
    {
      controls: zeroControls(),
      target: 'earth',
      warp: 1,
      paused: false,
      rails: false,
      nodes: [],
      trajectory: null,
    },
    ship,
  ).read(ship, time)
  game.advance(flight, 0)
  const log = createEventLog({ time, systemId: 'sun' })
  log.observe('sun', flight, journal)
  const voyage = log.snapshot({
    version: 1,
    generatorVersion: 1,
    time,
    ship,
    system: system.star,
    journal,
    targetId: 'earth',
    nodes: [],
  })
  log.dispose()
  game.dispose()
  const record: FlightRecord = {
    version: 3,
    voyage,
    temperatureK: thermal.temperatureK,
    shieldKg: thermal.shieldKg,
  }
  const context: ServiceContext = {
    mode,
    authority: { mode, seed: 42, generatorVersion: 1, homeId: 'sun' },
    system: system.star,
    flight,
    journal,
    thermal,
    committed: true,
    isolated: false,
    guidance: false,
    pending: false,
    scanning: false,
  }
  return { record, context, ship }
}

function boundary(fuel = 100) {
  const { record, context } = setup('sandbox', undefined, fuel)
  const cancel = new AbortController()
  const held = {
    ...context,
    flight: { ...context.flight, paused: true },
    owner: {},
    generation: 3,
    manualPause: false,
    signal: cancel.signal,
  }
  return { record, held, cancel }
}

it('requires a held tick and preserves the pilot pause and campaign locks', () => {
  const { record, held } = boundary()
  for (const patch of [
    { manualPause: true },
    { flight: { ...held.flight, paused: false } },
    { mode: 'sol' as const },
    { mode: 'unknown' as const },
    { isolated: true },
    { generation: NaN },
    { signal: AbortSignal.abort() },
  ])
    expect(reviewSandbox('refuel', record, { ...held, ...patch }).accepted).toBe(false)
  expect(held.flight.paused).toBe(true)
  expect(held.flight.ship.fuel).toBe(100)
})

it('rechecks the original owner, authority, request, generation and live eligibility at commit', () => {
  const { record, held, cancel } = boundary()
  const review = reviewSandbox('refuel', record, held)
  if (!review.accepted) throw Error(review.message)
  const prepared = structuredClone(review.record)
  for (const patch of [
    { owner: {} },
    { authority: { ...held.authority } },
    { generation: 4 },
    { signal: new AbortController().signal },
    { manualPause: true },
    { pending: true },
    { scanning: true },
    { guidance: true },
    { flight: { ...held.flight, paused: false } },
    { flight: { ...held.flight, time: held.flight.time + 0.2 } },
    { flight: { ...held.flight, controls: { ...held.flight.controls, throttle: 1 } } },
  ])
    expect(review.confirm(record, { ...held, ...patch }, prepared).accepted).toBe(false)
  expect(review.confirm(record, held, prepared)).toEqual({
    accepted: true,
    message: review.message,
    record: prepared,
  })
  cancel.abort()
  expect(review.confirm(record, held, prepared).accepted).toBe(false)
  expect(held.flight.paused).toBe(true)
  expect(held.flight.ship.fuel).toBe(100)
})

it('rejects a same-tick debit masked by refuelling and changes to either candidate', () => {
  const { record, held } = boundary()
  const review = reviewSandbox('refuel', record, held)
  if (!review.accepted) throw Error(review.message)
  const prepared = structuredClone(review.record)
  const changed = boundary(99)
  const live = { ...held, flight: changed.held.flight }
  const second = reviewSandbox('refuel', changed.record, live)
  if (!second.accepted) throw Error(second.message)
  expect(second.record).toEqual(prepared)
  expect(review.confirm(changed.record, live, prepared).accepted).toBe(false)
  expect(live.flight.ship.fuel).toBe(99)
  expect(changed.record.voyage.snapshot.ship.fuel).toBe(99)
  const shifted = structuredClone(prepared)
  shifted.voyage.snapshot.ship.velocity.x++
  expect(review.confirm(record, held, shifted).accepted).toBe(false)
  review.record.voyage.snapshot.ship.position.y++
  expect(review.confirm(record, held, prepared).accepted).toBe(false)
  expect(record.voyage.snapshot.ship).toEqual(held.flight.ship)
})

it('checks active privileges independently of a Sandbox checkpoint and accepts only literal commands', () => {
  const { record, context } = setup()
  for (const mode of ['unknown', 'sol'] as const) {
    const other = setup(mode)
    for (const command of commands) {
      for (const active of [
        other.context,
        { ...context, mode },
        { ...context, authority: other.context.authority },
        { ...context, journal: other.context.journal },
      ]) {
        expect(serviceSandbox(command, record, active).accepted).toBe(false)
      }
      expect(serviceSandbox(command, other.record, context).accepted).toBe(false)
    }
  }
  for (const fake of [
    null,
    undefined,
    '',
    'REFUEL',
    'refuel ',
    'constructor',
    '__proto__',
    ['refuel'],
    { type: 'refuel', mode: 'sandbox' },
    Object.create({ type: 'repair' }),
    {
      toString() {
        throw Error('coerced')
      },
    },
  ])
    expect(serviceSandbox(fake as Service, record, context)).toEqual({
      accepted: false,
      message: 'Unknown service command',
    })
})

it('refuses uncommitted work, isolated sessions, active burns, unsafe space and ineligible clocks', () => {
  const { record, context } = setup()
  const { flight: f } = context
  for (const patch of [
    { committed: false },
    { pending: true },
    { isolated: true },
    { guidance: true },
    { scanning: true },
    { authority: { ...context.authority, seed: 41 } },
    { authority: { ...context.authority, generatorVersion: 2 } },
    { system: { ...context.system, name: 'Forgery' } },
    { thermal: { ...context.thermal, temperatureK: 301 } },
  ]) {
    expect(serviceSandbox('refuel', record, { ...context, ...patch }).accepted).toBe(false)
  }
  for (const patch of [
    { time: 0 },
    { time: NaN },
    { time: Infinity },
    { time: 1e30 },
    { paused: true },
    { warp: 2 },
    { rails: true },
    { controls: { ...f.controls, pitch: NaN } },
    { controls: { ...f.controls, throttle: 0.1 } },
    { density: 0.1 },
    { altitude: 0 },
    { nodes: [{ time: 5, prograde: 1, radial: 0, normal: 0 }] },
    { ship: { ...f.ship, landed: true } },
  ]) {
    expect(
      serviceSandbox('repair', record, { ...context, flight: { ...f, ...patch } }).accepted,
    ).toBe(false)
  }
  const destroyed = setup('sandbox', { temperatureK: 1700, shieldKg: 0, integrity: 0 })
  for (const command of commands)
    expect(serviceSandbox(command, destroyed.record, destroyed.context).accepted).toBe(false)
})

it('refills only the shared tank and derived delta-v without retaining any mutable snapshot data', () => {
  const { record, context, ship } = setup()
  const copy = structuredClone(record)
  const result = serviceSandbox('refuel', record, context)
  if (!result.accepted) throw Error(result.message)
  expect(record).toStrictEqual(copy)
  const next = result.record.voyage.snapshot
  expect(next.ship).toStrictEqual({
    ...ship,
    fuel: 18000,
    deltaV: 495 * 9.80665 * Math.log1p(18000 / 5980),
  })
  expect(result.record).toStrictEqual({
    ...copy,
    voyage: { ...copy.voyage, snapshot: { ...copy.voyage.snapshot, ship: next.ship } },
  })
  next.ship.velocity.z = 123
  expect(record).toStrictEqual(copy)
  expect(ship.fuel).toBe(0)
  expect(next.journal.visited).not.toBe(record.voyage.snapshot.journal.visited)
  expect(result.record.voyage.events[0]).not.toBe(record.voyage.events[0])
})

it('keeps a detached field log through service and rechecks it before adopting the result', () => {
  const { record, held } = boundary()
  const sample = {
    bodyId: 'earth',
    latitude: -0,
    longitude: 5,
    altitude: 0,
    kind: 'vein' as const,
    time: -20,
  }
  const source = { ...currentRecord(record), expedition: { walker: null, samples: [sample] } }
  const review = reviewSandbox('refuel', source, held)
  if (!review.accepted || !('expedition' in review.record)) throw Error('Service unavailable')
  const prepared = structuredClone(review.record)
  expect(prepared.expedition).toStrictEqual(source.expedition)
  expect(review.record.expedition.samples[0]).not.toBe(sample)
  expect(review.confirm(source, held, prepared).accepted).toBe(true)
  Object.assign(prepared.expedition.samples[0]!, { latitude: 0 })
  expect(review.confirm(source, held, prepared).accepted).toBe(false)
  sample.longitude = 6
  expect(review.record.expedition.samples[0]?.longitude).toBe(5)
  expect(review.confirm(source, held, review.record).accepted).toBe(false)
  source.expedition.samples.push(sample)
  expect(reviewSandbox('repair', source, held).accepted).toBe(false)
})

it('preserves the fitted ship and refuses changed calls, outfitting and docked cheats', () => {
  const { record, held } = boundary()
  const outfit = { finish: 'vermilion' as const, payload: 'relay' as const }
  const call = { bodyId: 'earth' as const, first: -20, last: -20, count: 1 }
  const source = { ...currentRecord(record), shipLog: { outfit, berth: null, calls: [call] } }
  const active = { ...held, flight: { ...held.flight, outfit } }
  const review = reviewSandbox('repair', source, active)
  if (!review.accepted || !('shipLog' in review.record)) throw Error('Service unavailable')
  const prepared = structuredClone(review.record)
  expect(prepared.shipLog).toStrictEqual(source.shipLog)
  expect(review.record.shipLog.outfit).not.toBe(outfit)
  expect(review.record.shipLog.calls[0]).not.toBe(call)
  expect(review.confirm(source, active, prepared).accepted).toBe(true)
  Object.assign(prepared.shipLog.outfit, { finish: 'ivory' })
  expect(review.confirm(source, active, prepared).accepted).toBe(false)
  const changed = {
    ...active,
    flight: { ...active.flight, outfit: { ...outfit, payload: 'standard' as const } },
  }
  expect(review.confirm(source, changed, review.record).accepted).toBe(false)
  const docked = {
    ...active,
    flight: {
      ...active.flight,
      station: {
        id: 'earth' as const,
        pose: portPose(),
        range: 8.4,
        selected: true,
        docked: true,
        ready: false,
      },
    },
  }
  for (const command of commands)
    expect(reviewSandbox(command, source, docked).accepted).toBe(false)
  call.count++
  expect(review.record.shipLog.calls[0]?.count).toBe(1)
  expect(review.confirm(source, active, review.record).accepted).toBe(false)
})

it('refuses Sandbox service for a captured checkpoint even if the station view is unavailable', () => {
  const { record, context, ship } = setup()
  ship.hold = 'damp'
  record.voyage.snapshot.ship.hold = 'damp'
  const source = currentRecord(record)
  const berth = { bodyId: 'earth' as const, time: -20 }
  const calls = [{ bodyId: berth.bodyId, first: berth.time, last: berth.time, count: 1 }]
  const aboard = { ...source, shipLog: { ...source.shipLog, berth, calls } }
  expect(serviceSandbox('refuel', source, context).accepted).toBe(true)
  expect(serviceSandbox('refuel', aboard, context)).toMatchObject({
    accepted: false,
    message: expect.stringContaining('station'),
  })
})

it('keeps mission progress through Sandbox service and checks merit and both histories at adoption', () => {
  const { record, held } = boundary()
  const current = currentRecord(record)
  const earth = { bodyId: 'earth', fromId: 'earth', systemId: 'sun', reference: null }
  const missions = {
    active: { ...earth, kind: 'survey', started: -25, proofs: [] },
    reports: [
      {
        ...earth,
        kind: 'shakedown',
        started: -55,
        filed: -30,
        proofs: [
          { type: 'dock', bodyId: 'earth', time: -50, call: 1 },
          { type: 'depart', bodyId: 'earth', time: -40, payload: 'relay' },
        ],
      },
    ],
  } satisfies MissionLedger
  const outfit = { finish: 'cobalt', payload: 'relay' } as const
  const call = { bodyId: 'earth' as const, first: -50, last: -50, count: 1 }
  const source = {
    ...current,
    missions,
    shipLog: { outfit, berth: null, calls: [call] },
    voyage: {
      ...current.voyage,
      prefix: { ...current.voyage.prefix, time: -60 },
      events: current.voyage.events.map((event) => ({ ...event, time: -60 })),
    },
  }
  const active = { ...held, flight: { ...held.flight, outfit, merit: meritOf(missions.reports) } }
  const review = reviewSandbox('refuel', source, active)
  if (!review.accepted || !('missions' in review.record)) throw Error('Service unavailable')
  const prepared = structuredClone(review.record)
  expect(prepared.missions).toStrictEqual(missions)
  expect(review.record.missions.reports[0]).not.toBe(missions.reports[0])
  expect(review.confirm(source, active, prepared).accepted).toBe(true)
  for (const merit of [0, 99]) {
    const stale = { ...active, flight: { ...active.flight, merit } }
    expect(reviewSandbox('repair', source, stale).accepted).toBe(false)
    expect(review.confirm(source, stale, prepared).accepted).toBe(false)
  }
  Object.assign(prepared.missions.active!, { started: -24 })
  expect(review.confirm(source, active, prepared).accepted).toBe(false)
  missions.reports[0]!.filed = -29
  expect(review.record.missions.reports[0]?.filed).toBe(-30)
  expect(review.confirm(source, active, review.record).accepted).toBe(false)
})

it('repairs a hot, depleted hull and corrects dry mass and engine range independently of fuel', () => {
  const { record, context, ship } = setup(
    'sandbox',
    { temperatureK: 1700, shieldKg: 0, integrity: 0.2 },
    5000,
  )
  expect(serviceSandbox('refuel', record, context).accepted).toBe(false)
  const result = serviceSandbox('repair', record, context)
  if (!result.accepted) throw Error(result.message)
  const fixed = {
    ...ship,
    heat: 0,
    integrity: 1,
    dryMass: 6000,
    deltaV: 495 * 9.80665 * Math.log1p(5000 / 6000),
  }
  expect(result.record).toStrictEqual({
    ...record,
    temperatureK: 300,
    shieldKg: 24,
    voyage: { ...record.voyage, snapshot: { ...record.voyage.snapshot, ship: fixed } },
  })
  const full = setup('sandbox', { temperatureK: 300, shieldKg: 24, integrity: 1 }, 18000)
  for (const command of commands)
    expect(serviceSandbox(command, full.record, full.context).accepted).toBe(false)
})

it('never launders malformed snapshots, mismatched thermal data, upgrades or stale observations', () => {
  for (const change of [{ fuel: 18001 }, { heat: 0 }, { dryMass: 6000 }, { deltaV: 5 }]) {
    const { record, context, ship } = setup()
    Object.assign(ship, change)
    Object.assign(record.voyage.snapshot.ship, change)
    expect(serviceSandbox('repair', record, context).accepted).toBe(false)
  }
  const { record, context } = setup()
  const s = record.voyage.snapshot
  for (const patch of [
    { version: 2 },
    { temperatureK: 1201 },
    { shieldKg: 3 },
    { voyage: { ...record.voyage, version: 1 } },
    { voyage: null },
  ])
    expect(
      serviceSandbox('repair', { ...record, ...patch } as FlightRecord, context).accepted,
    ).toBe(false)
  s.ship.position.x += 1
  expect(serviceSandbox('repair', record, context).accepted).toBe(false)
  s.ship.position.x = context.flight.ship.position.x
  Object.assign(s.journal.upgrades, { engine: 2 })
  Object.assign(context.journal.upgrades, { engine: 2 })
  expect(serviceSandbox('refuel', record, context).accepted).toBe(false)
})

it('rejects stalled or unordered voyage clocks even with an otherwise identical live flight', () => {
  const { record, context } = setup()
  const v = record.voyage
  const first = v.events[0]!
  for (const voyage of [
    { ...v, prefix: { ...v.prefix, time: -1e30 } },
    { ...v, events: [{ ...first, time: NaN }, first] },
    { ...v, events: [{ ...first, time: first.time - 1 }] },
    { ...v, events: [{ ...first, time: first.time + 1 }] },
    { ...v, events: [{ ...first, kind: 'arrival' as const }] },
  ]) {
    expect(serviceSandbox('repair', { ...record, voyage }, context).accepted).toBe(false)
  }
  const withDrive = { ...context.journal, cooldown: 10 }
  const invalid = { ...record, voyage: { ...v, snapshot: { ...v.snapshot, journal: withDrive } } }
  expect(serviceSandbox('resetDrive', invalid, { ...context, journal: withDrive }).accepted).toBe(
    false,
  )
})
