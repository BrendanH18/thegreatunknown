import { expect, it } from 'vitest'
import { ArchiveConflict } from './archiveStorage'
import { checkRevision, type Proof } from './archiveVerified'

const verified: Proof = {
  header: { mode: 'sandbox', revision: 2, seed: 7, time: 100 },
  digest: 'a'.repeat(64),
  mark: 1,
}

it.each([
  [0, 0],
  [1, 0],
  [2, 1],
  [2, 2],
  [Number.MAX_SAFE_INTEGER, 1],
])('permits revision %i with a stable counter %i', (revision, mark) => {
  expect(() => checkRevision(revision, mark, undefined)).not.toThrow()
})
it.each([
  [0, 1],
  [1, 2],
  [2, 3],
  [2, Number.MAX_SAFE_INTEGER],
])('refuses revision %i behind counter %i even when cold', (revision, mark) => {
  expect(() => checkRevision(revision, mark, undefined)).toThrow(ArchiveConflict)
})
it('tracks witnessed counters independently of verified legacy revisions', () => {
  expect(() => checkRevision(2, 1, verified, verified.digest)).not.toThrow()
  expect(() => checkRevision(3, 1, verified, 'b'.repeat(64))).not.toThrow()
  expect(() => checkRevision(1, 1, verified)).toThrow(ArchiveConflict)
  expect(() => checkRevision(3, 0, verified)).toThrow(ArchiveConflict)
  expect(() => checkRevision(2, 1, verified, 'b'.repeat(64))).toThrow(ArchiveConflict)
  expect(() => checkRevision(2, 1, { ...verified, mark: 2 })).toThrow(ArchiveConflict)
})
