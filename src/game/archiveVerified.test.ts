import { expect, expectTypeOf, it, vi } from 'vitest'
import type { DamagedSlot, VerifiedArchive } from '../core/contracts'
import { createFlightArchive, createVerifiedArchive } from './index'
import { compareOriginal, encodeOriginal, type Review } from './archiveRecovery'
import { ArchiveConflict } from './archiveStorage'
import { matchesAssessment, refused } from './archiveVerified'

const signal = new AbortController().signal
const original = { version: 999, notes: 'Please preserve this record' }
const bytes = encodeOriginal(original)
const offer = { mode: 'sol', bytes: bytes.length, fingerprint: 'a'.repeat(64) } as const
const prior: Review = { mark: 8, revision: 9, bytes, offer }
const assessment: DamagedSlot = { kind: 'damaged', offer, generation: 8 }

it('keeps unconditional ticket preparation off the A038 owner', async () => {
  expectTypeOf(createVerifiedArchive).toEqualTypeOf<() => VerifiedArchive>()
  const live = createVerifiedArchive()
  const control = createFlightArchive()
  expect('prepareRecovery' in live).toBe(false)
  expect('assessSlot' in control).toBe(false)
  const open = vi.fn(async () => {
    throw Error('Unexpected authority')
  })
  // Vitest has no IndexedDB. An unavailable database is never an empty
  // slot or evidence of damage, including with a fabricated assessment.
  await expect(live.assessSlot('sol', open, signal)).resolves.toEqual({ kind: 'unverified' })
  await expect(live.reviewSlot(assessment, open, signal)).resolves.toEqual({ kind: 'unverified' })
  expect(open).not.toHaveBeenCalled()
  live.dispose()
  control.dispose()
  await expect(live.assessSlot('sol', open, signal)).rejects.toMatchObject({ name: 'AbortError' })
  await expect(live.listPreserved('sol', null, signal)).rejects.toMatchObject({
    name: 'AbortError',
  })
})

it('requires matching original bytes even with a colliding fingerprint, size and generation', () => {
  const equal = { ...prior, bytes: prior.bytes.slice() }
  expect(matchesAssessment(assessment, equal, prior)).toBe(true)
  expect(matchesAssessment(assessment, equal, undefined)).toBe(false)
  const changed = { ...original, notes: 'please preserve this record' }
  const conflict = { ...prior, bytes: encodeOriginal(changed) }
  expect(conflict.bytes.length).toBe(bytes.length)
  expect(matchesAssessment(assessment, conflict, prior)).toBe(false)
  expect(() => compareOriginal(prior, changed, 8)).toThrow(ArchiveConflict)
  expect(() => compareOriginal(prior, new Map(), 8)).toThrow(ArchiveConflict)
  expect(() => compareOriginal(prior, original, 9)).toThrow(ArchiveConflict)
  expect(() => compareOriginal(prior, original, 8)).not.toThrow()
})

it('binds the public offer to all four fields and a private prior observation', () => {
  for (const patch of [
    { mode: 'unknown' as const },
    { bytes: offer.bytes - 1 },
    { fingerprint: 'b'.repeat(64) },
  ]) {
    const other = { ...offer, ...patch }
    expect(matchesAssessment({ ...assessment, offer: other }, prior, prior)).toBe(false)
  }
  expect(matchesAssessment({ ...assessment, generation: 9 }, prior, prior)).toBe(false)
  expect(matchesAssessment(assessment, prior, { ...prior, mark: 9 })).toBe(false)
})

it('never uses thrown messages to authorize recovery or decide a conflict', () => {
  expect(refused(new Error('Voyage changed. Inspect the slot again.'), signal)).toEqual({
    kind: 'unverified',
  })
  expect(refused(new RangeError('Invalid flight archive'), signal)).toEqual({ kind: 'unverified' })
  expect(refused(new ArchiveConflict(), signal)).toEqual({ kind: 'conflict' })
  expect(() => refused(new Error(), AbortSignal.abort(new Error('Cancelled')))).toThrow('Cancelled')
})
