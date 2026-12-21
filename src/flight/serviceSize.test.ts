import { expect, it, vi } from 'vitest'
import type { Burn, FlightRecord, Journal } from '../core/contracts'
import { sampleLimit } from '../core/field'
import { reportLimit } from '../core/missions'
import { archiveCounts, archiveWeight } from '../game/archivePressure'
import { journalLimit } from '../game/validation'
import { fitsService, serviceCheckpoint } from './serviceSize'

// Length-only doubles. A read of any element here indicates the estimate
// is already doing work proportional to the size of the journal.
function list<T>(length: number): readonly T[] {
  const entries = new Array<T>(length)
  if (length)
    Object.defineProperty(entries, 0, {
      get() {
        throw Error('Unexpected traversal')
      },
    })
  return entries
}

function fixture(
  events: number,
  rows = 0,
  burns = 0,
  fieldSamples = 0,
  portCalls = 0,
  reports = 0,
  active = false,
) {
  const journal = {
    visited: list<string>(rows),
    sampled: list<string>(rows),
    discoveries: list(rows),
  } as Journal
  const nodes = list<Burn>(burns)
  const record = {
    version: 7,
    surface: null,
    expedition: { walker: null, samples: list(fieldSamples) },
    shipLog: { calls: list(portCalls) },
    missions: { active: active ? { proofs: list(3) } : null, reports: list(reports) },
    voyage: { snapshot: { journal, nodes }, events: list(events) },
  } as FlightRecord
  const stats = {
    events,
    fieldSamples,
    portCalls,
    missionCount: reports + Number(active),
    remaining: journalLimit - events,
    visits: rows,
    discoveries: rows,
    landings: 0,
    broken: false,
    disposed: false,
  }
  const log = { stats: () => stats, snapshot: vi.fn(() => record) }
  return { journal, record, stats, log, capture: () => serviceCheckpoint(journal, nodes, log) }
}

it('admits exactly one MiB and charges the very next event, sample and burn', () => {
  expect(
    archiveWeight({ visited: 600, sampled: 600, discoveries: 600, events: 600, nodes: 1 }),
  ).toBe(1024 * 1024)
  const exact = fixture(600, 600, 1)
  expect(fitsService(exact.record)).toBe(true)
  expect(exact.capture()).toContain('clear the burn plan')
  expect(exact.log.snapshot).not.toHaveBeenCalled()
  const ok = fixture(600, 600)
  expect(ok.capture()).toBe(ok.record)
  expect(ok.log.snapshot).toHaveBeenCalledOnce()
  const sampled = fixture(600, 600)
  Object.assign(sampled.journal, { sampled: list(601) })
  for (const large of [sampled, fixture(601, 600), fixture(600, 600, 2), fixture(601, 601)]) {
    expect(fitsService(large.record)).toBe(false)
    expect(large.capture()).toContain('keep flying')
    expect(large.log.snapshot).not.toHaveBeenCalled()
  }
})

it('accounts for the field log before snapshot and declines a changed sample count', () => {
  const full = fixture(0, 0, 0, sampleLimit)
  expect(full.capture()).toBe(full.record)
  const oversized = fixture(600, 600, 0, 1)
  expect(fitsService(oversized.record)).toBe(false)
  expect(oversized.capture()).toContain('Journal too large')
  expect(oversized.log.snapshot).not.toHaveBeenCalled()
  const corrupt = fixture(1, 0, 0, sampleLimit + 1)
  expect(fitsService(corrupt.record)).toBe(false)
  expect(corrupt.capture()).toContain('reopen Service')
  expect(corrupt.log.snapshot).not.toHaveBeenCalled()
  const stale = fixture(1, 0, 0, 1)
  stale.stats.fieldSamples = 0
  expect(stale.capture()).toContain('reopen Service')
})

it('sizes the station log separately and checks the captured count', () => {
  const five = fixture(0, 0, 0, sampleLimit, 5)
  expect(five.capture()).toBe(five.record)
  const nearLimit = fixture(600, 600, 0, 0, 1)
  expect(nearLimit.capture()).toBe(nearLimit.record)
  const oversized = fixture(600, 600, 0, 0, 2)
  expect(fitsService(oversized.record)).toBe(false)
  expect(oversized.capture()).toContain('Journal too large')
  expect(oversized.log.snapshot).not.toHaveBeenCalled()
  const stale = fixture(0, 0, 0, 0, 1)
  stale.stats.portCalls = 0
  expect(stale.capture()).toContain('reopen Service')
  expect(fitsService(fixture(0, 0, 0, 0, 6).record)).toBe(false)
})

it('charges a whole mission for each report and the active assignment before capture', () => {
  const small = fixture(5, 1, 0, 4, 2, 3, true)
  expect(archiveCounts(small.record)).toMatchObject({
    fieldSamples: 4,
    portCalls: 2,
    missionCount: 4,
  })
  expect(small.capture()).toBe(small.record)
  for (const large of [
    fixture(600, 600, 0, 0, 0, 0, true),
    fixture(600, 600, 0, 0, 0, 1),
    fixture(0, 0, 0, 0, 0, reportLimit),
  ]) {
    expect(fitsService(large.record)).toBe(false)
    expect(large.capture()).toContain('Journal too large')
    expect(large.log.snapshot).not.toHaveBeenCalled()
  }
  for (const count of [0, 2, 4]) {
    const changed = fixture(0, 0, 0, 0, 0, 2, true)
    changed.stats.missionCount = count
    expect(changed.capture()).toContain('reopen Service')
    expect(changed.log.snapshot).toHaveBeenCalledOnce()
  }
})

it('rejects malformed v7 counts and still admits a v6 checkpoint without missions', () => {
  const { record } = fixture(0)
  for (const missions of [null, undefined, {}, { active: null, reports: {} }, { reports: [] }])
    expect(fitsService(Object.assign({}, record, { missions }))).toBe(false)
  const legacy = structuredClone(record)
  Reflect.deleteProperty(legacy, 'missions')
  expect(fitsService(legacy)).toBe(false)
  Object.assign(legacy, { version: 6 })
  expect(archiveCounts(legacy).missionCount).toBe(0)
  expect(fitsService(legacy)).toBe(true)
})

it('charges navigation, a legacy prefix and repeat events independently', () => {
  const ok = fixture(1612)
  expect(ok.capture()).toBe(ok.record)
  for (const large of [
    fixture(1613),
    fixture(journalLimit),
    fixture(0, 1000),
    fixture(1400, 0, 1024),
  ]) {
    expect(large.capture()).toContain('Journal too large')
    expect(large.log.snapshot).not.toHaveBeenCalled()
  }
  const plan = fixture(0, 0, 1024)
  expect(plan.capture()).toContain('clear the burn plan')
  expect(plan.log.snapshot).not.toHaveBeenCalled()
})

it.each([
  { events: NaN },
  { events: Infinity },
  { events: -1, remaining: journalLimit + 1 },
  { events: 0.5, remaining: journalLimit - 0.5 },
  { events: undefined },
  { remaining: 10 },
  { discoveries: 2 },
  { fieldSamples: NaN },
  { fieldSamples: -1 },
  { fieldSamples: sampleLimit + 1 },
  { portCalls: 6 },
  { portCalls: -1 },
  { portCalls: 0.5 },
  { portCalls: NaN },
  { missionCount: undefined },
  { missionCount: null },
  { missionCount: -1 },
  { missionCount: 1.5 },
  { missionCount: NaN },
  { missionCount: Infinity },
  { missionCount: reportLimit + 1 },
  { visits: 2 },
  { disposed: true },
  { broken: true },
])('declines uncertain recorder counts before capture %j', (change) => {
  const f = fixture(1, 1)
  Object.assign(f.stats, change)
  expect(f.capture()).toContain('reopen Service')
  expect(f.log.snapshot).not.toHaveBeenCalled()
})

it('declines unavailable sizes and never quotes a different captured graph', () => {
  const f = fixture(1, 1)
  Object.assign(f.journal, { sampled: { length: 0 } })
  expect(f.capture()).toContain('reopen Service')
  expect(f.log.snapshot).not.toHaveBeenCalled()
  const stale = fixture(1, 1)
  stale.log.snapshot.mockReturnValue(fixture(2, 1).record)
  expect(stale.capture()).toContain('reopen Service')
})
