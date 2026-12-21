import { expect, it, vi } from 'vitest'
import type { Burn, FlightRecord, Journal } from '../core/contracts'
import { sampleLimit } from '../core/field'
import { archiveWeight } from '../game/archivePressure'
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

function fixture(events: number, rows = 0, burns = 0, fieldSamples = 0, portCalls = 0) {
  const journal = {
    visited: list<string>(rows),
    sampled: list<string>(rows),
    discoveries: list(rows),
  } as Journal
  const nodes = list<Burn>(burns)
  const record = {
    version: 6,
    surface: null,
    expedition: { walker: null, samples: list(fieldSamples) },
    shipLog: { calls: list(portCalls) },
    voyage: { snapshot: { journal, nodes }, events: list(events) },
  } as FlightRecord
  const stats = {
    events,
    fieldSamples,
    portCalls,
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
