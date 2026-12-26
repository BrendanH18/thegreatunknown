import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Authority, DamagedSlot, FlightRecord, VerifiedArchive } from '../core/contracts'
import { reportLimit } from '../core/missions'
import { createVerifiedArchive } from './archive'
import { archiveWeight, createArchivePressure } from './archivePressure'
import { journalLimit } from './validation'

const counts = { nodes: 1, visited: 2, sampled: 0, discoveries: 0, events: 2 }
const empty = { mode: 'sandbox', seed: null, time: null, revision: 0 } as const
const damaged: DamagedSlot = {
  kind: 'damaged',
  generation: 1,
  offer: { mode: 'sandbox', fingerprint: 'a'.repeat(64), bytes: 20 },
}
const authority: Authority = {
  mode: 'sandbox',
  seed: 7,
  homeId: 'sun',
  generatorVersion: 1,
  star: async () => null,
  bodies: async () => [],
}
const open = async () => ({ authority, dispose: () => {} })
const capture = vi.fn((): FlightRecord => {
  throw Error('Unexpected capture')
})
const signal = new AbortController().signal
const request = { counts, capture, authority, signal }
let archive: VerifiedArchive
beforeEach(() => {
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('document', Object.assign(new EventTarget(), { hidden: false }))
  archive = createVerifiedArchive()
})
afterEach(() => {
  archive.dispose()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  capture.mockClear()
})

// Every slot reads as absent. No value is ever cloned.
function emptyStorage() {
  const open = vi.fn<(name: string) => unknown>(() => {
    const later = (request: Partial<IDBOpenDBRequest>, tx?: Partial<IDBTransaction>) => {
      queueMicrotask(() => {
        request.onsuccess!.call(request as IDBOpenDBRequest, new Event('success'))
        tx?.oncomplete!.call(tx as IDBTransaction, new Event('complete'))
      })
      return request
    }
    const transaction = () => {
      const cursor = () => later({ result: null as never }, tx)
      const tx = { objectStore: () => ({ openCursor: cursor, openKeyCursor: cursor }) as never }
      return tx
    }
    return later({ result: { transaction, close() {} } as never })
  })
  vi.stubGlobal('indexedDB', { open })
  vi.stubGlobal('IDBKeyRange', { only: (key: unknown) => key })
  return open
}

it('checks the size of a pilot slot in the pilot archive', async () => {
  const opened = emptyStorage()
  vi.spyOn(archive, 'inspect').mockResolvedValue(empty)
  for (const namespace of [undefined, 'test-issuer/user_A']) {
    const compact = createArchivePressure(archive, 'compact', namespace)
    for (const cold of ['keys', 'measure'] as const)
      expect((await compact.inspect('sandbox', signal, cold)).kind).toBe('ok')
    compact.dispose()
  }
  const guest = 'thegreatunknown-archive'
  const pilot = guest + '/test-issuer/user_A'
  expect(opened.mock.calls.map(([name]) => name)).toEqual([guest, guest, pilot, pilot])
})

it('charges the independent event log and the full C807 maximum', () => {
  const full = {
    nodes: 1024,
    visited: journalLimit,
    sampled: journalLimit,
    discoveries: journalLimit,
    events: journalLimit,
  }
  expect(archiveWeight(full)).toBeGreaterThanOrEqual(105117415)
  expect(archiveWeight(full)).toBeLessThan(Infinity)
  for (const key of Object.keys(counts)) {
    for (const bad of [NaN, Infinity, -1, 0.1, journalLimit + 1]) {
      expect(archiveWeight({ ...counts, [key]: bad })).toBe(Infinity)
    }
  }
  expect(archiveWeight({ ...counts, nodes: 1025 })).toBe(Infinity)
  const events = archiveWeight({ ...counts, events: journalLimit })
  expect(events).toBeGreaterThan(8 * 1024 * 1024)
  expect(events).toBeLessThan(Infinity)
})

it('declines before opening storage, capturing or requesting recovery', async () => {
  const opened = emptyStorage()
  vi.spyOn(archive, 'inspect').mockResolvedValue(empty)
  const compact = createArchivePressure(archive)
  const review = vi.spyOn(archive, 'reviewSlot')
  const assess = vi.spyOn(archive, 'assessSlot')
  // Admit the header first, so only the size can decline the write.
  expect((await compact.inspect('sandbox', signal)).kind).toBe('ok')
  opened.mockClear()
  expect(await compact.write(empty, { ...request, counts: { ...counts, events: 2000 } })).toEqual({
    kind: 'deferred',
  })
  expect(opened).not.toHaveBeenCalled()
  expect(await compact.repair(damaged, open, request)).toEqual({ kind: 'deferred' })
  expect(compact.stats()).toMatchObject({ busy: false, measuredBytes: null, declined: 2 })
  expect(capture).not.toHaveBeenCalled()
  await expect(compact.write(empty, request)).rejects.toThrow('Unexpected capture')
  expect(opened).toHaveBeenCalledOnce()
  expect(review).not.toHaveBeenCalled()
  expect(assess).not.toHaveBeenCalled()
  compact.dispose()
})

it('reserves the full ledger before recovery and refuses a stale count before replacement', async () => {
  const desktop = createArchivePressure(archive, 'desktop')
  const replace = vi.fn()
  const dispose = vi.fn()
  const review = vi.spyOn(archive, 'reviewSlot').mockResolvedValue({
    kind: 'ready',
    ticket: { dispose, replace, stats: () => ({}), offer: damaged.offer },
  })
  for (const missionCount of [reportLimit + 1, Infinity, -1, 1.5]) {
    const bad = { ...request, counts: { ...counts, missionCount } }
    expect(await desktop.repair(damaged, open, bad)).toEqual({ kind: 'deferred' })
  }
  expect(review).not.toHaveBeenCalled()
  expect(capture).not.toHaveBeenCalled()
  capture.mockReturnValueOnce({
    version: 7,
    voyage: {
      snapshot: {
        nodes: [{}],
        journal: { visited: ['earth', 'moon'], discoveries: [], sampled: [] },
      },
      events: [{}, {}],
    },
    expedition: { walker: null, samples: [] },
    shipLog: { calls: [] },
    missions: { active: null, reports: [] },
  } as unknown as FlightRecord)
  const stale = { ...request, counts: { ...counts, missionCount: 1 } }
  expect(await desktop.repair(damaged, open, stale)).toEqual({ kind: 'deferred' })
  expect(capture).toHaveBeenCalledOnce()
  expect(dispose).toHaveBeenCalledOnce()
  expect(replace).not.toHaveBeenCalled()
  desktop.dispose()
})

it('propagates unavailable storage without inferring damage or emptiness', async () => {
  const desktop = createArchivePressure(archive, 'desktop')
  const assess = vi.spyOn(archive, 'assessSlot')
  expect(await desktop.write(empty, request)).toEqual({ kind: 'deferred' })
  await expect(desktop.inspect(empty.mode, signal, 'measure')).rejects.toThrow(/indexedDB/)
  expect(assess).not.toHaveBeenCalled()
  expect(capture).not.toHaveBeenCalled()
  expect(desktop.stats().busy).toBe(false)
  desktop.dispose()
})

it('reserves preservation copies at the desktop boundary and passes through refusal', async () => {
  const desktop = createArchivePressure(archive, 'desktop')
  const review = vi
    .spyOn(archive, 'reviewSlot')
    .mockResolvedValue({ kind: 'healthy', header: { ...empty, revision: 1, seed: 7, time: 100 } })
  const limit = Math.floor((8 * 1024 * 1024 - archiveWeight(counts)) / 4)
  const attempt = (bytes: number) =>
    desktop.repair({ ...damaged, offer: { ...damaged.offer, bytes } }, open, request)
  for (const bytes of [0, -10, NaN, 0.125, limit + 1])
    expect(await attempt(bytes)).toEqual({ kind: 'deferred' })
  expect(review).not.toHaveBeenCalled()
  expect((await attempt(limit)).kind).toBe('healthy')
  expect(capture).not.toHaveBeenCalled()
  desktop.dispose()
})

it('releases a ticket on failed capture and removes page listeners', async () => {
  const desktop = createArchivePressure(archive, 'desktop')
  const dispose = vi.fn()
  const replace = vi.fn()
  vi.spyOn(archive, 'reviewSlot').mockResolvedValue({
    kind: 'ready',
    ticket: { dispose, replace, stats: () => ({}), offer: damaged.offer },
  })
  const on = vi.spyOn(document, 'addEventListener')
  const off = vi.spyOn(document, 'removeEventListener')
  await expect(desktop.repair(damaged, open, request)).rejects.toThrow('Unexpected capture')
  expect(dispose).toHaveBeenCalledOnce()
  expect(replace).not.toHaveBeenCalled()
  expect(off).toHaveBeenCalledWith('visibilitychange', on.mock.calls[0]![1])
  expect(desktop.stats().busy).toBe(false)
  desktop.dispose()
})

it('single-flights modes and cancels a pending review on retirement', async () => {
  const desktop = createArchivePressure(archive, 'desktop')
  vi.spyOn(archive, 'reviewSlot').mockImplementation(
    (_expected, _open, s) =>
      new Promise((_, reject) => {
        s.addEventListener('abort', () => reject(s.reason), { once: true })
      }),
  )
  const pending = desktop.repair(damaged, open, request)
  await expect(desktop.inspect('sol', signal)).rejects.toThrow('pending')
  desktop.dispose()
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  await expect(desktop.repair(damaged, open, request)).rejects.toMatchObject({ name: 'AbortError' })
  expect(desktop.stats()).toMatchObject({ busy: false, disposed: true })
  expect(capture).not.toHaveBeenCalled()
})
