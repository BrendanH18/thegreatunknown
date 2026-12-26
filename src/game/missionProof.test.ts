import { expect, it, vi } from 'vitest'
import type {
  Authority,
  FieldSample,
  HistoryEvent,
  MissionKind,
  MissionLedger,
  MissionProof,
  MissionReport,
  OrbitReading,
  Payload,
  ShipLog,
  VoyageRecord,
} from '../core/contracts'
import { sampleLimit } from '../core/field'
import { emptyMissions, reportLimit } from '../core/missions'
import { emptyShipLog } from '../core/ports'
import { createShip } from '../ship'
import { solarSystem } from '../universe'
import { InvalidEnvelope } from './archiveVerified'
import { readHistory } from './history'
import { captureMissions, verifyMissions } from './missionProof'
import { journalLimit } from './validation'

const signal = new AbortController().signal
const other = 'hyg/12'
const planet = other + '/disk/p0'
const sol = solarSystem()
const authority: Authority = {
  mode: 'sandbox',
  seed: 5,
  generatorVersion: 1,
  homeId: 'sun',
  star: async (id) => (id === 'sun' ? sol.star : null),
  bodies: async (ids) =>
    ids.map((id) => ({
      id,
      systemId: id === other || id.startsWith(other + '/') ? other : 'sun',
      landable: id === 'earth' || id === 'moon',
    })),
}

function reading(time: number, bodyId = 'earth', degrees = 0): OrbitReading {
  const r = (degrees * Math.PI) / 180
  return {
    type: 'reading',
    time,
    bodyId,
    x: Math.cos(r),
    y: Math.sin(r),
    z: -0,
    height: 400000,
    speed: 7660,
    elevation: -25,
  }
}

function report(
  kind: MissionKind,
  started: number,
  proofs: MissionProof[],
  bodyId = 'earth',
): MissionReport {
  return {
    kind,
    bodyId,
    fromId: kind === 'return' ? 'moon' : bodyId,
    systemId: 'sun',
    started,
    reference: kind === 'transect' ? 1 : null,
    proofs,
    filed: proofs.at(-1)!.time,
  }
}

function trip() {
  const bodyId = 'earth'
  const events: HistoryEvent[] = []
  function event(kind: HistoryEvent['kind'], time: number, bodyId: string, systemId = 'sun') {
    events.push({ sequence: events.length + 1, kind, time, bodyId, systemId })
  }
  event('primary', -20, bodyId)
  event('discovery', -15, bodyId)
  event('primary', -11, 'moon')
  event('landing', 4, bodyId)
  event('arrival', 20, other, other)
  // Across an SOI. The target was scanned but was never a primary.
  event('discovery', 21, planet, other)
  event('arrival', 21, 'sun')
  const voyage = {
    version: 2,
    prefix: {
      source: 'new',
      time: -20,
      systemId: 'sun',
      landedOn: null,
      visits: 0,
      discoveries: 0,
      completed: false,
    },
    events,
    snapshot: {
      version: 1,
      generatorVersion: 1,
      system: sol.star,
      time: 25,
      nodes: [],
      targetId: 'earth',
      ship: createShip('earth', {
        position: { x: 6800000, y: 0, z: 0 },
        velocity: { x: 0, y: 7600, z: 0 },
      }),
      journal: {
        mode: 'sandbox',
        seed: 5,
        visited: ['earth', 'moon', other, 'sun'],
        discoveries: [
          { bodyId, time: -15, name: 'New name', first: true },
          { bodyId: planet, time: 21, name: 'Terra', first: true },
        ],
        sampled: [bodyId, planet],
        data: 8,
        resources: 4,
        cooldown: 0,
        objective: 'Survey',
        upgrades: { engine: 3, shield: 3, scanner: 3, jump: 3 },
      },
    },
  } satisfies VoyageRecord
  const samples = [0, 2, 2.1, 2.25, 3].map((longitude, i): FieldSample => ({
    bodyId,
    latitude: 0,
    longitude,
    altitude: 10,
    kind: 'ridge',
    time: [4, 4, 6, 7, 9][i]!,
  }))
  const expedition = { walker: null, samples }
  const shipLog: ShipLog = {
    outfit: { finish: 'graphite', payload: 'standard' },
    berth: null,
    calls: [
      { bodyId, first: -12, last: 14, count: 4 },
      { bodyId: 'moon', first: 16, last: 16, count: 1 },
    ],
  }
  const sample = (index: number): MissionProof => ({
    type: 'sample',
    bodyId,
    index,
    time: samples[index]!.time,
  })
  const dock = (time: number, call: number, id = bodyId): MissionProof => ({
    type: 'dock',
    bodyId: id,
    time,
    call,
  })
  const reports = [
    report('survey', -20, [
      { type: 'discover', bodyId, time: -15 },
      { type: 'dust', bodyId, time: -15 },
    ]),
    // Retry after a stock departure, then change the payload again at a later call.
    report('shakedown', -15, [
      dock(-10, 2),
      { type: 'depart', bodyId, time: -10, payload: 'relay' },
    ]),
    report('baseline', -10, [reading(-5), reading(-0, bodyId, 45)]),
    report('field', 0, [sample(0), sample(1), { type: 'orbit', bodyId, time: 5 }]),
    report('transect', 5, [sample(3), { type: 'orbit', bodyId, time: 8 }]),
    report('delivery', 8, [sample(4), dock(10, 3)]),
    report('circuit', 10, [dock(14, 4), dock(16, 1, 'moon')]),
    report('return', 16, [reading(17)]),
    report('voyage', 20, [
      { type: 'discover', bodyId: planet, time: 21 },
      { type: 'dust', bodyId: planet, time: 21 },
      reading(22),
    ]),
  ]
  const ledger: MissionLedger = { active: null, reports }
  return { voyage, shipLog, expedition, reports, ledger }
}

function verify(input: ReturnType<typeof trip>, world = authority, caller = signal) {
  const { ledger, voyage, expedition, shipLog } = input
  return verifyMissions(captureMissions(ledger, voyage), voyage, expedition, shipLog, world, caller)
}

function unfiled(row: MissionReport, count = row.proofs.length) {
  const { kind, bodyId, systemId, started, fromId, reference, proofs } = row
  return { kind, bodyId, systemId, started, fromId, reference, proofs: proofs.slice(0, count) }
}

it('checks all nine missions on the verified voyage, with equal epochs, a retry and a return jump', async () => {
  const { voyage, ledger, expedition, shipLog, reports } = trip()
  const { record } = await readHistory(voyage, authority, signal, expedition.samples, shipLog)
  const captured = captureMissions(ledger, record)
  const before = structuredClone(ledger)
  const pending = verifyMissions(captured, record, expedition, shipLog, authority, signal)
  Object.assign(reports[0]!.proofs[0]!, { time: 100 })
  Object.assign(reports[1]!, { kind: 'survey' })
  reports.length = 0
  await pending
  expect(captured).toStrictEqual(before)
  for (const item of [
    captured,
    captured.reports,
    ...captured.reports,
    ...captured.reports.flatMap((row) => [row.proofs, ...row.proofs]),
  ])
    expect(Object.isFrozen(item)).toBe(true)
  expect(captured.reports[2]?.filed).toBe(-0)
  for (const [i, row] of captured.reports.entries()) {
    const saved = captureMissions(
      { active: unfiled(row), reports: captured.reports.slice(0, i) },
      record,
    )
    expect(saved.active).toStrictEqual(unfiled(row))
    expect(Object.isFrozen(saved.active)).toBe(true)
    await verifyMissions(saved, record, expedition, shipLog, authority, signal)
  }
})

it('uses only already filed merit for the scanner and accepts the precise range limit', async () => {
  const input = trip()
  input.shipLog = emptyShipLog()
  const first = input.reports[0]!
  const baseline = input.reports[2]!
  input.ledger = { active: null, reports: [first, baseline] }
  const aim = baseline.proofs[0]!
  Object.assign(aim, { height: 4_600_000 })
  await verify(input)
  Object.assign(aim, { height: 4_600_001 })
  await expect(verify(input)).rejects.toThrow('Inconsistent mission evidence')
  input.ledger = { active: null, reports: [baseline] }
  Object.assign(aim, { height: 4_000_001 })
  await expect(verify(input)).rejects.toThrow('Inconsistent mission evidence')
  Object.assign(aim, { height: 4_000_000 })
  await verify(input)
})

it('extends an earlier reading only when a spectrometer could already have been fitted', async () => {
  const input = trip()
  const baseline = input.reports[2]!
  input.ledger = { active: null, reports: [baseline] }
  const call = { bodyId: 'earth', count: 1 } as const
  const range = async (first: number | null, last: number, payload: Payload = 'standard') => {
    const { outfit } = input.shipLog
    const calls = first === null ? [] : [{ ...call, first, last, count: first === last ? 1 : 2 }]
    input.shipLog = { berth: null, outfit: { ...outfit, payload }, calls }
    Object.assign(baseline.proofs[0]!, { height: 6_000_001 })
    await expect(verify(input)).rejects.toThrow('Inconsistent mission evidence')
    Object.assign(baseline.proofs[0]!, { height: 6_000_000 })
    return verify(input).then(
      () => 6e6,
      () => 4e6,
    )
  }
  // The reading is at −5. A first call after it cannot explain the range.
  expect(await range(null, 0)).toBe(4e6)
  expect(await range(14, 14)).toBe(4e6)
  expect(await range(14, 14, 'spectrometer')).toBe(4e6)
  // A later refit can hide the instrument, but only by returning to a port.
  expect(await range(-12, -12)).toBe(4e6)
  expect(await range(-12, 14)).toBe(6e6)
  expect(await range(-5, -5)).toBe(6e6)
  expect(await range(-12, -12, 'spectrometer')).toBe(6e6)
})

it('distinguishes the two sides of a jump and prior knowledge at the same epoch', async () => {
  const input = trip()
  const back = { ...unfiled(input.reports[7]!), fromId: other, started: 20, proofs: [reading(22)] }
  input.ledger = { active: back, reports: [] }
  await verify(input)
  input.ledger = { active: { ...back, proofs: [reading(20)] }, reports: [] }
  await expect(verify(input)).rejects.toThrow('Inconsistent mission evidence')
  input.voyage.events[2] = { ...input.voyage.events[2]!, time: -15 }
  const old = report('return', -15, [reading(-15)])
  const fresh = { ...input.reports[0]!, started: -15 }
  input.ledger = { active: null, reports: [old, fresh] }
  await expect(verify(input)).rejects.toThrow('Inconsistent mission evidence')
})

it('restores a near camp, an unfinished field traverse and an ordered discovery without a dust claim', async () => {
  const input = trip()
  function current(index: number, count: number) {
    input.ledger = {
      reports: input.reports.slice(0, index),
      active: unfiled(input.reports[index]!, count),
    }
  }
  current(4, 0)
  input.expedition.samples.length = 3
  await verify(input)
  current(3, 1)
  input.expedition.samples.length = 1
  await verify(input)
  current(0, 1)
  await expect(verify(input)).rejects.toThrow('Inconsistent mission evidence')
  input.voyage.snapshot.journal.sampled.shift()
  await verify(input)
})

it('does not skip a locked discovery or an already recorded docking retry', async () => {
  const input = trip()
  const { reports } = input
  const active = (row: number, count: number) => {
    input.ledger = { reports: reports.slice(0, row), active: unfiled(reports[row]!, count) }
    return verify(input)
  }
  await expect(active(8, 0)).rejects.toThrow('Inconsistent mission evidence')
  await expect(active(6, 1)).rejects.toThrow('Inconsistent mission evidence')
  await expect(active(1, 1)).rejects.toThrow('Inconsistent mission evidence')
  const first = input.shipLog.calls[0]!
  input.shipLog = { ...input.shipLog, calls: [{ ...first, last: -10, count: 2 }] }
  await expect(active(1, 1)).resolves.toBeUndefined()
})

it('distinguishes accepting before capture from accepting while still berthed', async () => {
  const input = trip()
  const { reports, voyage, expedition } = input
  const { journal, ship } = voyage.snapshot
  voyage.events.length = 4
  voyage.snapshot.time = 18
  ship.frameId = 'moon'
  ship.hold = 'damp'
  journal.visited.length = 2
  journal.discoveries.length = journal.sampled.length = 1
  journal.resources = 2
  journal.data = 4
  input.shipLog = { ...input.shipLog, berth: { bodyId: 'moon', time: 16 } }
  const { record } = await readHistory(voyage, authority, signal, expedition.samples, input.shipLog)
  function check(active: MissionLedger['active']) {
    const ledger = captureMissions({ active, reports: [] }, record)
    return verifyMissions(ledger, record, expedition, input.shipLog, authority, signal)
  }
  const trial = { ...unfiled(reports[1]!, 0), bodyId: 'moon', fromId: 'moon', started: 16 }
  await check({ ...trial, proofs: [reports[6]!.proofs[1]!] })
  await expect(check(trial)).rejects.toThrow('Inconsistent mission evidence')
  await expect(check({ ...trial, started: 17 })).rejects.toThrow('Inconsistent mission evidence')
  await expect(check({ ...unfiled(reports[2]!, 0), started: 17 })).rejects.toThrow(
    'Inconsistent mission evidence',
  )
  await check({ ...unfiled(reports[7]!, 0), started: 17 })
})

it('bounds and copies only exact plain fields, before reading any journal or event lists', () => {
  const { voyage, reports, ledger } = trip()
  const trap = vi.fn(() => {
    throw Error('Unexpected large list access')
  })
  Object.defineProperty(voyage.snapshot, 'journal', { get: trap })
  Object.defineProperty(voyage, 'events', { get: trap })
  const row = reports[0]!
  const proof = row.proofs[0]!
  const capture = (value: unknown) => captureMissions(value as MissionLedger, voyage)
  expect(capture(ledger)).toStrictEqual(ledger)
  for (const bad of [
    null,
    undefined,
    {},
    [],
    { ...ledger, merit: 10 },
    { reports },
    { active: row, reports: [] },
    { ...ledger, active: undefined },
    { ...ledger, reports: new Array(reportLimit + 1) },
    { ...ledger, reports: new Array(2) },
    { ...ledger, reports: Object.assign([row], { extra: 1 }) },
    { ...ledger, reports: [null] },
    { ...ledger, reports: [Object.create(row)] },
    Object.defineProperty({ ...ledger }, 'active', { get: trap }),
    Object.defineProperty({ ...ledger }, 'extra', { value: true }),
    ...[
      { value: 1 },
      { kind: 'toString' },
      { bodyId: 'local/1' },
      { systemId: 'galaxy' },
      { fromId: 'moon' },
      { started: NaN },
      { started: -21 },
      { started: -14 },
      { filed: Infinity },
      { filed: 26 },
      { filed: -16 },
      { proofs: [proof] },
      { proofs: new Array(2) },
      { proofs: new Array(1000000) },
      { reference: 0 },
      { proofs: [null, proof] },
      { proofs: [{ ...proof, call: 2 }, row.proofs[1]] },
      { proofs: row.proofs.slice().reverse() },
      { proofs: [proof, { ...proof, type: 'dust', time: -16 }] },
    ].map((patch) => ({ active: null, reports: [{ ...row, ...patch }] })),
  ])
    expect(() => capture(bad)).toThrow(InvalidEnvelope)
  expect(trap).not.toHaveBeenCalled()
})

it('rejects duplicate, overlapping, unearned and mismatched work and impossible readings locally', () => {
  const { voyage, reports } = trip()
  const capture = (rows: MissionReport[]) =>
    captureMissions({ reports: rows, active: null }, voyage)
  for (const rows of [
    [reports[5]!],
    [reports[6]!],
    [reports[0]!, reports[8]!],
    [reports[0]!, { ...reports[0]!, started: -15 }],
    [reports[0]!, { ...reports[1]!, started: -16 }],
    [reports[0]!, { ...reports[4]!, reference: null }],
    [reports[0]!, { ...reports[4]!, reference: sampleLimit }],
    [{ ...reports[7]!, fromId: 'earth' }],
    [{ ...reports[1]!, systemId: other }],
  ])
    expect(() => capture(rows)).toThrow(InvalidEnvelope)
  function change(row: number, index: number, patch: object) {
    const copy = structuredClone(reports)
    Object.assign(copy[row]!.proofs[index]!, patch)
    expect(() => capture(copy)).toThrow(InvalidEnvelope)
  }
  for (const patch of [
    { x: 2 },
    { y: NaN },
    { height: 0 },
    { height: Infinity },
    { speed: -1 },
    { speed: '1' },
    { elevation: -91 },
    { elevation: NaN },
    { extra: 1 },
    { bodyId: 'moon' },
  ])
    change(2, 0, patch)
  change(2, 1, reading(-0, 'earth', 44.999))
  change(2, 1, { time: -5 })
  change(1, 0, { call: 0 })
  change(1, 0, { call: 1.5 })
  change(1, 1, { payload: 'standard' })
  change(3, 1, { index: 0 })
  change(4, 0, { index: sampleLimit })
  change(5, 1, { call: 2 })
  change(6, 1, { bodyId: 'mars' })
  change(8, 1, { bodyId: 'earth' })
})

it('requires visits, exact discovery events, ordered dust, valid calls, fresh sites and the latest camp', async () => {
  for (const edit of [
    ({ voyage }) => {
      voyage.events[0] = { ...voyage.events[0]!, time: -19 }
    },
    ({ voyage }) => {
      voyage.snapshot.journal.sampled.reverse()
    },
    ({ voyage }) => {
      voyage.snapshot.journal.sampled.pop()
    },
    ({ voyage }) => {
      voyage.events[5] = { ...voyage.events[5]!, bodyId: other }
    },
    ({ voyage }) => {
      voyage.events[6] = { ...voyage.events[6]!, time: 23 }
    },
    ({ voyage }) => {
      voyage.snapshot.journal.upgrades.jump = 0
    },
    ({ voyage }) => {
      voyage.snapshot.journal.discoveries[0]!.time = -16
    },
    ({ reports }) => Object.assign(reports[1]!.proofs[0]!, { call: 1 }),
    ({ reports }) => Object.assign(reports[6]!.proofs[1]!, { time: 15 }),
    ({ reports }) => Object.assign(reports[7]!, { fromId: 'mars' }),
    ({ reports }) => Object.assign(reports[8]!, { started: 20.5 }),
    ({ expedition }) => Object.assign(expedition.samples[1]!, { bodyId: 'moon' }),
    ({ expedition }) => Object.assign(expedition.samples[0]!, { time: 4.1 }),
    ({ reports }) => Object.assign(reports[4]!, { reference: 0 }),
    ({ expedition }) => Object.assign(expedition.samples[3]!, { longitude: 2.249 }),
    ({ expedition }) => Object.assign(expedition.samples[2]!, { longitude: 3.5 }),
    ({ shipLog }) => Object.assign(shipLog.calls[0]!, { count: 5 }),
    ({ reports }) => Object.assign(reports[2]!.proofs[0]!, { height: 9_000_001 }),
  ] satisfies ((input: ReturnType<typeof trip>) => void)[]) {
    const input = trip()
    edit(input)
    await expect(verify(input)).rejects.toThrow('Inconsistent mission evidence')
  }
})

it('binds identity to this authority, checks ordering, propagates outages, and cancels stalled lookups', async () => {
  const input = trip()
  for (const world of [
    { ...authority, seed: 4 },
    { ...authority, bodies: async () => [] },
    { ...authority, bodies: async (ids, s) => [...(await authority.bodies(ids, s))].reverse() },
    { ...authority, bodies: async (ids) => ids.map(() => null) },
    {
      ...authority,
      bodies: async (ids) => ids.map((id) => ({ id, systemId: 'sun', landable: true })),
    },
    {
      ...authority,
      bodies: async (ids) => ids.map((id) => ({ id, systemId: 'sun', landable: false })),
    },
  ] satisfies Authority[])
    await expect(verify(input, world)).rejects.toThrow('Inconsistent mission evidence')
  const outage = Error('Catalogue unavailable')
  await expect(
    verify(input, {
      ...authority,
      bodies: async () => {
        throw outage
      },
    }),
  ).rejects.toBe(outage)
  const controller = new AbortController()
  const stalled = vi.fn(() => new Promise<never>(() => {}))
  const pending = verify(input, { ...authority, bodies: stalled }, controller.signal)
  controller.abort()
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  await expect(
    verify(input, { ...authority, bodies: stalled }, controller.signal),
  ).rejects.toMatchObject({ name: 'AbortError' })
  expect(stalled).toHaveBeenCalledOnce()
})

it('admits a full legacy prefix and 65,536 arrivals with four bounded authority requests for 1,024 reports', async () => {
  const { voyage } = trip()
  const n = journalLimit
  const ids = Array.from({ length: n }, (_, i) => 'world/' + i)
  const events = Array.from({ length: n }, (_, i): HistoryEvent => {
    const systemId = i % 2 === 0 ? other : 'sun'
    return { sequence: i + 1, kind: 'arrival', time: i + 1, systemId, bodyId: systemId }
  })
  const { snapshot, prefix } = voyage
  const journal = {
    ...snapshot.journal,
    visited: ['sun', other, ...ids.slice(2)],
    discoveries: ids.map((bodyId, i) => ({ bodyId, name: 'World ' + i, time: -1, first: true })),
    sampled: ids,
    resources: 2 * n,
    data: 4 * n,
  }
  const source: VoyageRecord = {
    version: 2,
    events,
    prefix: { ...prefix, source: 'v1', time: 0, visits: n, discoveries: n },
    snapshot: { ...snapshot, journal, time: n + reportLimit },
  }
  const reports = ids
    .slice(-reportLimit)
    .map((id, i) => report('baseline', n + i, [reading(n + i, id), reading(n + i + 1, id, 90)], id))
  const captured = captureMissions({ active: null, reports }, source)
  const bodies = vi.fn(authority.bodies)
  const expedition = { walker: null, samples: [] }
  const shipLog = emptyShipLog()
  const { record } = await readHistory(source, authority, signal, expedition.samples, shipLog)
  await verifyMissions(captured, record, expedition, shipLog, { ...authority, bodies }, signal)
  expect(bodies.mock.calls.map(([ids]) => ids.length)).toEqual([256, 256, 256, 256])
  expect(bodies.mock.calls.flatMap(([ids]) => ids)).toEqual(ids.slice(-reportLimit))
  await verifyMissions(
    emptyMissions(),
    source,
    expedition,
    shipLog,
    { ...authority, bodies },
    signal,
  )
  expect(bodies).toHaveBeenCalledTimes(4)
  const id = ids[2]!
  const active = {
    ...unfiled(reports.at(-1)!, 0),
    bodyId: id,
    fromId: id,
    started: n + reportLimit,
  }
  const room = captureMissions({ reports: reports.slice(1), active }, source)
  expect(room.active).toStrictEqual(active)
  expect(() => captureMissions({ reports, active }, source)).toThrow(InvalidEnvelope)
}, 15000)
