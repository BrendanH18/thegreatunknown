import { afterEach, expect, it, vi } from 'vitest'
import type { Authority, FlightRecord, MissionLedger } from '../core/contracts'
import { emptyMissions } from '../core/missions'
import { createShip } from '../ship'
import { solarSystem } from '../universe'
import { checksum, createFlightArchive, createPlayerArchive } from './archive'
import { serialize } from './archiveCodec'
import { BackupPreservationError, encodeOriginal, reviewLimit } from './archiveRecovery'
import * as storage from './archiveStorage'
import { recoverySlot } from './autosave'
import { currentRecord, flightEnvelope, verifyFlight } from './flightRecord'
import { createProgression, readHistory } from './index'

afterEach(() => vi.restoreAllMocks())

const signal = new AbortController().signal
const header = { mode: 'sandbox', revision: 8, time: -0, seed: 7 } as const
const authority: Authority = {
  mode: header.mode,
  seed: header.seed,
  generatorVersion: 1,
  homeId: 'sun',
  star: async (id) => (id === 'sun' ? solarSystem().star : null),
  bodies: async (ids) => ids.map((id) => ({ id, systemId: 'sun', landable: id === 'earth' })),
}
const open = async () => ({ authority, dispose() {}, async verifyStart() {} })

function missions() {
  const earth = { bodyId: 'earth', systemId: 'sun', fromId: 'earth', reference: null }
  return {
    active: {
      ...earth,
      kind: 'delivery',
      started: -38,
      proofs: [
        { type: 'sample', bodyId: 'earth', time: -25, index: 0 },
        { type: 'dock', bodyId: 'earth', time: -0, call: 2 },
      ],
    },
    reports: [
      {
        ...earth,
        kind: 'shakedown',
        started: -90,
        proofs: [
          { type: 'dock', bodyId: 'earth', time: -42, call: 1 },
          { type: 'depart', bodyId: 'earth', time: -41, payload: 'spectrometer' },
        ],
        filed: -40,
      },
    ],
  } satisfies MissionLedger
}

async function checkpoint(version: FlightRecord['version']) {
  const game = createProgression(header.mode, header.seed)
  const ship = createShip('earth', {
    position: { x: 6371008, y: -0, z: 0 },
    velocity: { x: 0, y: 465, z: 0 },
  })
  ship.landed = version === 4 || version === 5
  if (version === 6 || version === 7) ship.hold = 'damp'
  const { record: voyage } = await readHistory(
    {
      version: 1,
      generatorVersion: 1,
      time: -0,
      ship,
      system: solarSystem().star,
      journal: { ...game.journal, visited: ['earth'] },
      nodes: [],
      targetId: null,
    },
    authority,
    signal,
  )
  game.dispose()
  const base = { voyage, temperatureK: 300, shieldKg: 24 }
  if (version === 3) return { version, ...base }
  const surface = { bodyId: 'earth', latitude: -0, longitude: 12, altitude: 8 }
  if (version === 4) return { version, ...base, surface }
  if (version === 6 || version === 7) {
    const fitted = {
      ...base,
      voyage: { ...voyage, prefix: { ...voyage.prefix, time: -100 } },
      surface: null,
      expedition: {
        walker: null,
        samples: [
          { ...surface, altitude: -0, kind: 'core' as const, time: version === 6 ? -80 : -25 },
        ],
      },
      shipLog: {
        outfit: { finish: 'cobalt' as const, payload: 'spectrometer' as const },
        berth: { bodyId: 'earth' as const, time: -0 },
        calls: [{ bodyId: 'earth' as const, first: -42, last: -0, count: 2 }],
      },
    }
    if (version === 6) return { version, ...fitted }
    return { version, ...fitted, missions: missions() }
  }
  return {
    version,
    ...base,
    surface,
    expedition: {
      walker: { ...surface, altitude: 0, heading: -0, distance: 12 },
      samples: [{ ...surface, altitude: -0, kind: 'core' as const, time: -0 }],
    },
  }
}

// Control only the device observations and capture the writes. The real
// archive still checks the digest, selection, body authority and revision.
async function device(record: FlightRecord, damaged = false) {
  const bytes = await serialize(header, record, signal)
  const row = { bytes, digest: damaged ? '0'.repeat(64) : await checksum(bytes) }
  const put = vi.fn(),
    add = vi.fn()
  const store = { put, add, delete: vi.fn() } as unknown as IDBObjectStore
  const observe = vi
    .spyOn(storage, 'observe')
    .mockResolvedValue({ value: row, mark: header.revision })
  const access = vi.spyOn(storage, 'access').mockResolvedValue(row)
  vi.spyOn(storage, 'hasKey').mockResolvedValue(true)
  vi.spyOn(storage, 'transact').mockImplementation(async (_open, _key, _signal, _options, visit) =>
    visit(row, store, header.revision, storage.absent),
  )
  const { live, transfer } = createPlayerArchive({ namespace: 'test', changed() {} })
  return { row, put, add, store, access, observe, live, transfer }
}

it.each([true, false])(
  'a reward can refresh a legacy interruption only while its claimed ID matches (%s)',
  async (matches) => {
    const record = await checkpoint(7)
    const id = crypto.randomUUID()
    // Two tabs claimed the same older copy with no pending commit. The
    // other tab may already have replaced it, even with an earlier date.
    const stored = { id: matches ? id : crypto.randomUUID(), savedAt: 1, record }
    const request = { result: stored, onsuccess: undefined as (() => void) | undefined }
    const put = vi.fn()
    const tx = {
      objectStore: () => ({ get: () => request, put }),
      commit: vi.fn(),
      oncomplete: undefined as (() => void) | undefined,
    }
    const db = {
      transaction() {
        queueMicrotask(() => {
          request.onsuccess?.()
          tx.oncomplete?.()
        })
        return tx
      },
      close: vi.fn(),
    }
    vi.spyOn(storage, 'connections').mockReturnValue(async () => db as unknown as IDBDatabase)
    const slot = recoverySlot()
    try {
      await slot.prepare()
      slot.claim(id, 'sandbox')
      const written = await slot.write(record, 1, false, crypto.randomUUID())
      expect(written).toBe(matches)
      expect(put).toHaveBeenCalledTimes(matches ? 1 : 0)
      expect(slot.reserved).toBe(matches ? undefined : 'existing')
    } finally {
      slot.dispose()
    }
  },
)

it.each([3, 4, 5, 6, 7] as const)(
  'reads v%i without modifying bytes, digest or revision until save',
  async (version) => {
    const original = await checkpoint(version)
    const { row, put, access, live } = await device(original)
    const { mode } = header
    await expect(live.assessSlot(mode, open, signal)).resolves.toEqual({ kind: 'healthy', header })
    const selected = await live.inspect(mode, signal)
    const read = await live.read(selected, authority, signal)
    expect(read).toStrictEqual(currentRecord(original))
    expect(read?.version).toBe(7)
    expect(read && 'missions' in read && read.missions).toStrictEqual(
      version === 7 ? missions() : emptyMissions(),
    )
    const copy = await live.exportCopy(mode, signal)
    expect(new Uint8Array(await copy!.arrayBuffer())).toEqual(row.bytes)
    expect(access.mock.calls.every((call) => !call[3]?.next)).toBe(true)
    expect(put).not.toHaveBeenCalled()
    const commitId = crypto.randomUUID()
    const saved = await live.write(selected, read!, authority, signal, { commitId })
    expect(saved).toStrictEqual({ ...header, revision: 9 })
    const commit = access.mock.calls.at(-1)![3]!
    expect(commit.commitId).toBe(commitId)
    expect(commit.previous).toStrictEqual(row)
    expect(commit.next?.bytes).toEqual(await serialize(saved, currentRecord(original), signal))
    expect(commit.next?.digest).toBe(await checksum(commit.next!.bytes))
    live.dispose()
  },
)

it.each([3, 4, 5, 6, 7] as const)(
  'restores a cloud v%i to the next device revision with its original wire format',
  async (version) => {
    const original = flightEnvelope(await checkpoint(version))
    const { live, transfer, access, observe, row, store, put } = await device(await checkpoint(3))
    const { revision, seed, time } = header
    const pending = { digest: row.digest, request: crypto.randomUUID(), savedAt: 1 }
    const state = { revision, base: null, pending: { ...pending, revision, seed, time } }
    const bytes = await serialize({ ...header, revision: 80 }, original, signal)
    const remote = {
      head: crypto.randomUUID(),
      latest: true,
      digest: await checksum(bytes),
    }
    const savedAt = 1704000000000
    const restored = await transfer.replace(header.mode, state, bytes, open, signal, {
      remote,
      savedAt,
    })
    expect(restored.revision).toBe(9)
    expect(transfer.details(restored).savedAt).toBe(savedAt)
    const change = access.mock.calls.at(-1)!
    expect(change[3]?.next?.bytes).toEqual(await serialize(restored, original, signal))
    change[4]!.apply(store, row, storage.absent)
    expect(put.mock.calls).toEqual([
      [row, ['before-transfer', header.mode]],
      [remote.head, ['base', header.mode]],
    ])
    // Neither an old queued flight nor a lost response for that flight
    // may change the base after we adopt a cloud version.
    expect(store.delete).toHaveBeenCalledTimes(3)
    expect(store.delete).toHaveBeenCalledWith(['previous-approach', header.mode])
    expect(store.delete).toHaveBeenCalledWith(['pending', header.mode])
    expect(store.delete).toHaveBeenCalledWith(['uploading', header.mode])
    expect(observe).toHaveBeenCalled()
    live.dispose()
  },
)

it('keeps an unverified start separate from the backup on the first edit of a new flight', async () => {
  const { row, access, live, put, add, store } = await device(await checkpoint(5))
  const selected = await live.inspect(header.mode, signal)
  const next = await checkpoint(3)
  await live.write(selected, next, authority, signal, { preservePrevious: 'separate' })
  const change = access.mock.calls.at(-1)![4]!
  expect(change.original).toEqual(['preserved', header.mode, row.digest])
  change.apply(store, row, storage.absent, storage.absent)
  expect(add).toHaveBeenCalledWith(row, change.original)
  expect(put).not.toHaveBeenCalledWith(expect.anything(), ['before-transfer', header.mode])
  expect(put).toHaveBeenCalledWith(expect.objectContaining({ revision: 9 }), [
    'pending',
    header.mode,
  ])
  change.apply(store, row, storage.absent, row)
  expect(add).toHaveBeenCalledOnce()
  expect(() =>
    change.apply(store, row, storage.absent, { ...row, bytes: row.bytes.slice(1) }),
  ).toThrow(storage.ArchiveConflict)
  live.dispose()
})

it('accepts only a valid date bound to the exact, verified backup bytes', async () => {
  const { live, transfer, row, store } = await device(await checkpoint(3))
  const savedAt = 1704000000000
  const stamp = { owner: row.digest, savedAt }
  const read = (metadata: unknown) => {
    vi.mocked(storage.transact).mockImplementationOnce(async (_, key, _signal, options, visit) => {
      expect(key).toEqual(['before-transfer', header.mode])
      expect(options.copy).toEqual(['previous-approach', header.mode])
      return visit(row, store, header.revision, metadata)
    })
    return transfer.backup(header.mode, signal)
  }
  const original = { bytes: row.bytes, currentRevision: header.revision }
  expect(await read(stamp)).toEqual({ ...original, savedAt })
  for (const metadata of [
    storage.absent,
    null,
    { ...stamp, owner: '0'.repeat(64) },
    ...[undefined, 0, -1, 1.5, 8.64e15, Infinity, NaN, String(savedAt)].map((savedAt) => ({
      ...stamp,
      savedAt,
    })),
  ]) {
    expect(await read(metadata)).toEqual(original)
  }
  row.bytes[0] = 0
  await expect(read(stamp)).rejects.toThrow('Invalid flight archive')
  live.dispose()
})

it('keeps a verified menu selection’s write ID local to that observation', async () => {
  const { live, transfer, observe, row, put } = await device(await checkpoint(7))
  const commitId = crypto.randomUUID()
  observe.mockResolvedValueOnce({ value: row, mark: header.revision, commitId })
  const select = async () => {
    const assessment = await live.assessSlot(header.mode, open, signal)
    if (assessment.kind !== 'healthy') throw new Error('Expected a verified flight')
    expect(assessment.header).toStrictEqual(header)
    return assessment.header
  }
  const chosen = await select()
  expect(transfer.commitId(chosen)).toBe(commitId)
  expect(transfer.commitId(await select())).toBeUndefined()
  expect(transfer.commitId(chosen)).toBe(commitId)
  expect(put).not.toHaveBeenCalled()
  live.dispose()
})

it.each(['original file', 'device export'])(
  'rechecks a duplicate %s without rotating history or queuing an upload',
  async (source) => {
    const { live, transfer, access, observe, store } = await device(await checkpoint(3))
    const state = { revision: header.revision, base: crypto.randomUUID(), pending: null }
    const file = await serialize({ ...header, revision: 1 }, await checkpoint(7), signal)
    const first = await transfer.replace(header.mode, state, file, open, signal)
    const row = access.mock.calls.at(-1)![3]!.next!
    access.mockClear()
    vi.mocked(storage.transact).mockClear()
    const commitId = crypto.randomUUID()
    const savedAt = 1704000000000
    const checkpointDigest = 'a'.repeat(64)
    observe.mockResolvedValue({
      value: row,
      mark: first.revision,
      commitId,
      savedAt,
      checkpoint: checkpointDigest,
      retry: true,
    })
    const verifyStart = vi.fn()
    const world = async () => ({ ...(await open()), verifyStart })
    const saved = await transfer.replace(
      header.mode,
      { ...state, revision: first.revision },
      source === 'original file' ? file : row.bytes,
      world,
      signal,
    )
    expect(verifyStart).toHaveBeenCalledOnce()
    expect(saved).toStrictEqual(first)
    expect(transfer.details(saved).savedAt).toBe(savedAt)
    expect(transfer.commitId(saved)).toBe(commitId)
    expect(transfer.hasCheckpoint(saved)).toBe(true)
    expect(access).toHaveBeenCalledExactlyOnceWith(
      expect.anything(),
      header.mode,
      expect.anything(),
      {
        previous: row,
        mark: first.revision,
      },
    )
    expect(storage.transact).not.toHaveBeenCalled()
    expect(store.put).not.toHaveBeenCalled()
    expect(live.stats().writes).toBe(1)
    live.dispose()
  },
)

it('rejects a stale duplicate file offer before and during the final device comparison', async () => {
  const { live, transfer, access, row, observe } = await device(await checkpoint(3))
  const apply = (revision: number) =>
    transfer.replace(header.mode, { revision, base: null, pending: null }, row.bytes, open, signal)
  await expect(apply(header.revision - 1)).rejects.toThrow(storage.ArchiveConflict)
  // A legacy writer may have updated just the row, leaving the old counter.
  observe.mockResolvedValueOnce({ value: row, mark: header.revision - 1 })
  await expect(apply(header.revision - 1)).rejects.toThrow(storage.ArchiveConflict)
  expect(access).not.toHaveBeenCalled()
  access.mockRejectedValueOnce(new storage.ArchiveConflict())
  await expect(apply(header.revision)).rejects.toThrow(storage.ArchiveConflict)
  expect(access.mock.calls[0]?.[3]).toEqual({ previous: row, mark: header.revision })
  expect(live.stats().writes).toBe(0)
  live.dispose()
})

it('refuses a first retry when a damaged backup exceeds the raw preservation limit', async () => {
  const { live, access, store } = await device(await checkpoint(3))
  const damaged = { bytes: new Uint8Array(reviewLimit + 1), digest: '0'.repeat(64) }
  vi.mocked(storage.transact).mockImplementationOnce(async (_, key, _s, _options, visit) => {
    expect(key).toEqual(['before-transfer', header.mode])
    return visit(damaged, store, header.revision, storage.absent)
  })
  await expect(
    live.write(header, await checkpoint(4), authority, signal, {
      preservePrevious: true,
      retry: true,
    }),
  ).rejects.toThrow(BackupPreservationError)
  expect(access).not.toHaveBeenCalled()
  expect(live.stats().writes).toBe(0)
  live.dispose()
})

it('checks a preserved original and cloud receipt together on a replacement', async () => {
  const { live, transfer, access, row, store, put, add } = await device(await checkpoint(6))
  const bytes = await serialize(header, await checkpoint(4), signal)
  const remote = { head: crypto.randomUUID(), latest: true, digest: await checksum(bytes) }
  const state = { revision: header.revision, base: crypto.randomUUID(), pending: null }
  const verifyStart = vi
    .fn()
    .mockResolvedValueOnce(undefined)
    .mockRejectedValueOnce(new RangeError('Displaced berth'))
  const world = async () => ({ authority, verifyStart, dispose() {} })
  const next = await transfer.replace(header.mode, state, bytes, world, signal, { remote })
  const change = access.mock.calls.at(-1)![4]!
  expect(transfer.keptSeparate(next)).toBe(true)
  expect(change.key).toEqual(['base', header.mode])
  expect(change.original).toEqual(['preserved', header.mode, row.digest])
  change.apply(store, row, state.base, storage.absent)
  expect(add).toHaveBeenCalledWith(row, change.original)
  expect(put.mock.calls).toEqual([[remote.head, change.key]])
  expect(() => change.apply(store, row, crypto.randomUUID(), row)).toThrow(storage.ArchiveConflict)
  expect(() => change.apply(store, row, state.base, { ...row, digest: remote.digest })).toThrow(
    storage.ArchiveConflict,
  )
  expect(add).toHaveBeenCalledOnce()
  expect(put).toHaveBeenCalledOnce()
  live.dispose()
})

it('cancelling the outgoing start check aborts the import and preserves both slots', async () => {
  const { live, transfer, access } = await device(await checkpoint(6))
  const cancel = new AbortController()
  const bytes = await serialize(header, await checkpoint(4), signal)
  const state = { revision: header.revision, base: null, pending: null }
  const dispose = vi.fn()
  const world = async () => ({
    authority,
    dispose,
    async verifyStart(record: FlightRecord) {
      if (record.version === 6) {
        cancel.abort()
        cancel.signal.throwIfAborted()
      }
    },
  })
  await expect(
    transfer.replace(header.mode, state, bytes, world, cancel.signal),
  ).rejects.toMatchObject({ name: 'AbortError' })
  expect(dispose).toHaveBeenCalledTimes(2)
  expect(access).not.toHaveBeenCalled()
  live.dispose()
})

it('archives both interrupted and launch poses only against the selected device flight', async () => {
  const { live, transfer, row, store, add, put } = await device(await checkpoint(7))
  const selected = await live.inspect(header.mode, signal)
  await live.read(selected, authority, signal)
  const copy = {
    id: crypto.randomUUID(),
    savedAt: Date.now(),
    record: await checkpoint(6),
    launch: await checkpoint(3),
    approach: true as const,
  }
  const save = () => transfer.preserveInterruption(selected, copy, signal, () => {})
  const compare = (device: storage.Row, revision: number, original: unknown) => {
    vi.mocked(storage.transact).mockImplementationOnce(async (_open, key, _s, options, visit) => {
      expect(key).toBe(header.mode)
      expect(options).toMatchObject({ write: true, track: header.mode, copy: storage.recoveryKey })
      return visit(device, store, revision, copy, original, storage.absent)
    })
  }
  const changed = structuredClone(row)
  changed.bytes[0] = 0
  compare(changed, header.revision, storage.absent)
  await expect(save()).rejects.toThrow(storage.ArchiveConflict)
  compare(row, header.revision + 1, storage.absent)
  await expect(save()).rejects.toThrow(storage.ArchiveConflict)
  compare(row, header.revision, row)
  await expect(save()).rejects.toThrow(storage.ArchiveConflict)
  expect(add).not.toHaveBeenCalled()
  expect(put).not.toHaveBeenCalled()
  expect(store.delete).not.toHaveBeenCalled()
  compare(row, header.revision, storage.absent)
  await save()
  for (const record of [copy.record, copy.launch]) {
    const { mode, seed, time } = header
    const bytes = await serialize({ mode, revision: 1, seed, time }, record, signal)
    const digest = await checksum(bytes)
    expect(add).toHaveBeenCalledWith({ bytes, digest }, ['preserved', header.mode, digest])
  }
  expect(store.delete).toHaveBeenCalledExactlyOnceWith(storage.recoveryKey)
  live.dispose()
})

it('exports a preserved flight as exact JSON and still checks legacy binary originals', async () => {
  const { row, live } = await device(await checkpoint(4))
  const binary = encodeOriginal(row)
  const fingerprint = await checksum(binary)
  const copy = await live.exportPreserved(header.mode, row.digest, signal)
  expect(copy?.type).toBe('application/json')
  expect(new Uint8Array(await copy!.arrayBuffer())).toEqual(row.bytes)
  const legacy = await live.exportPreserved(header.mode, fingerprint, signal)
  expect(legacy?.type).toBe('application/octet-stream')
  expect(new Uint8Array(await legacy!.arrayBuffer())).toEqual(binary)
  row.bytes[0] = 0
  await expect(live.exportPreserved(header.mode, row.digest, signal)).rejects.toThrow()
  await expect(live.exportPreserved(header.mode, fingerprint, signal)).rejects.toThrow()
  live.dispose()
})

it('rejects an unplayable import before touching the previous slot or upload', async () => {
  const { live, transfer, access, observe, put, add } = await device(await checkpoint(5))
  const bytes = await serialize(header, await checkpoint(7), signal)
  const state = { revision: header.revision, base: null, pending: null }
  const dispose = vi.fn()
  const verifyStart = vi.fn().mockRejectedValue(new RangeError('Displaced berth'))
  const world = async () => ({ authority, dispose, verifyStart })
  await expect(transfer.replace(header.mode, state, bytes, world, signal)).rejects.toThrow(
    'Displaced berth',
  )
  expect(verifyStart).toHaveBeenCalledOnce()
  expect(dispose).toHaveBeenCalledOnce()
  expect(observe).not.toHaveBeenCalled()
  expect(access).not.toHaveBeenCalled()
  expect(add).not.toHaveBeenCalled()
  expect(put).not.toHaveBeenCalled()
  live.dispose()
})

it('records a verified guest batch in the same transaction as the account slot and base', async () => {
  const { live, transfer, access, row, store, put } = await device(await checkpoint(3))
  const bytes = await serialize({ ...header, revision: 1 }, await checkpoint(7), signal)
  const remote = { head: crypto.randomUUID(), latest: true, digest: await checksum(bytes) }
  const batch = [remote.digest, row.digest]
  await transfer.replace(
    header.mode,
    { revision: header.revision, pending: null, base: null },
    bytes,
    open,
    signal,
    {
      remote,
      browserFingerprints: batch,
    },
  )
  const change = access.mock.calls.at(-1)!
  expect(change[3]?.revision).toBe(header.revision + 1)
  expect(change[4]?.protectRecovery).toBe(true)
  change[4]!.apply(store, row, storage.absent)
  expect(put.mock.calls).toEqual([
    [row, ['before-transfer', header.mode]],
    [remote.head, ['base', header.mode]],
    [batch, ['browser-transfer', 1, header.mode]],
  ])
  live.dispose()
})

it('rejects unverified cloud fieldwork before touching the previous device save', async () => {
  const { live, transfer, access, observe, put, add } = await device(await checkpoint(3))
  const state = { revision: header.revision, base: null, pending: null }
  const bad = await checkpoint(5)
  if (bad.version !== 5) throw Error('Wrong fixture')
  bad.expedition.samples[0]!.bodyId = 'moon'
  const bytes = await serialize(header, bad, signal)
  const remote = { head: crypto.randomUUID(), latest: true, digest: await checksum(bytes) }
  await expect(
    transfer.replace(header.mode, state, bytes, open, signal, { remote }),
  ).rejects.toThrow()
  expect(observe).not.toHaveBeenCalled()
  expect(access).not.toHaveBeenCalled()
  expect(put).not.toHaveBeenCalled()
  expect(add).not.toHaveBeenCalled()
  live.dispose()
})

it('detaches both mission histories before lookup and checks the original sample and call', async () => {
  const source = await checkpoint(7)
  if (source.version !== 7) throw Error('Wrong fixture')
  const before = structuredClone(source)
  const pending = verifyFlight(source, authority, signal)
  source.expedition.samples[0]!.time = -24
  source.shipLog.calls[0]!.first = -43
  source.missions.reports[0]!.proofs[0]!.time = -43
  source.missions.active.proofs.length = 0
  source.missions.reports.length = 0
  const saved = await pending
  expect(saved).toStrictEqual(before)
  if (!('missions' in saved)) throw Error('Missing ledger')
  const { active, reports } = saved.missions
  for (const item of [
    saved.missions,
    active,
    reports,
    reports[0],
    active?.proofs,
    reports[0]?.proofs,
    active?.proofs[0],
    reports[0]?.proofs[0],
  ])
    expect(Object.isFrozen(item)).toBe(true)
  expect(active?.proofs[1]?.time).toBe(-0)
})

it.each(['field sample', 'port call'] as const)(
  'refuses a mission with mismatched %s evidence without replacing the prior slot or its upload',
  async (mismatch) => {
    const { live, transfer, access, put, add } = await device(await checkpoint(6))
    const source = await checkpoint(7)
    if (source.version !== 7) throw Error('Wrong fixture')
    if (mismatch === 'field sample') source.expedition.samples[0]!.time = -24
    else source.shipLog.calls[0]!.first = -43
    const bytes = await serialize(header, source, signal)
    const remote = { head: crypto.randomUUID(), latest: true, digest: await checksum(bytes) }
    const state = { revision: header.revision, base: null, pending: null }
    const dispose = vi.fn()
    const world = async () => ({ ...(await open()), dispose })
    await expect(
      transfer.replace(header.mode, state, bytes, world, signal, { remote }),
    ).rejects.toThrow()
    expect(dispose).toHaveBeenCalledOnce()
    expect(access).not.toHaveBeenCalled()
    expect(put).not.toHaveBeenCalled()
    expect(add).not.toHaveBeenCalled()
    live.dispose()
  },
)

it.each([
  [6, 'guest'],
  [6, 'history'],
  [7, 'guest'],
  [7, 'history'],
  [7, 'undated history'],
  [7, 'undated backup'],
] as const)(
  'queues the complete v%i %s transfer and backs up the previous v5 slot',
  async (version, source) => {
    const { live, transfer, access, row, store, put } = await device(await checkpoint(5))
    const state = { revision: header.revision, base: null, pending: null }
    const aboard = flightEnvelope(await checkpoint(version))
    const bytes = await serialize(header, aboard, signal)
    const remote = source.includes('history')
      ? { head: crypto.randomUUID(), latest: false, digest: await checksum(bytes) }
      : undefined
    const savedAt = source.startsWith('undated') ? undefined : 1704000000000
    const restored = await transfer.replace(header.mode, state, bytes, open, signal, {
      ...(savedAt && { savedAt }),
      ...(remote && { remote }),
    })
    expect(transfer.details(restored).savedAt).toBe(savedAt)
    const change = access.mock.calls.at(-1)!
    const next = change[3]?.next
    expect(next?.bytes).toEqual(await serialize(restored, aboard, signal))
    change[4]!.apply(store, row, storage.absent)
    expect(put).toHaveBeenCalledWith(row, ['before-transfer', header.mode])
    if (remote) expect(put).toHaveBeenCalledWith(remote.head, ['base', header.mode])
    else expect(put).not.toHaveBeenCalledWith(expect.anything(), ['base', header.mode])
    const pending = put.mock.calls.find(([, key]) => key[0] === 'pending' && key[1] === header.mode)
    expect(pending?.[0]).toMatchObject({ revision: 9, digest: next!.digest })
    expect(pending?.[0].savedAt).toBe(savedAt)
    live.dispose()
  },
)

it.each(['abort', 'revision', 'digest', 'visit', 'future'] as const)(
  'leaves the previous save and upload state alone on a rejected v6 import (%s)',
  async (failure) => {
    const { live, transfer, access, put, add } = await device(await checkpoint(5))
    const state = { revision: failure === 'revision' ? 7 : 8, base: null, pending: null }
    const input = await checkpoint(6)
    if (input.version !== 6) throw Error('Wrong fixture')
    if (failure === 'visit') {
      Object.assign(input.shipLog, { berth: null })
      Object.assign(input.shipLog.calls[0]!, { bodyId: 'moon' })
    }
    if (failure === 'future') Object.assign(input, { version: 8 })
    const bytes = await serialize(header, input, signal)
    const digest = failure === 'digest' ? '0'.repeat(64) : await checksum(bytes)
    const remote = { head: crypto.randomUUID(), latest: true, digest }
    const cancel = new AbortController()
    const dispose = vi.fn()
    const world = async () => {
      if (failure === 'abort') cancel.abort()
      return { ...(await open()), dispose }
    }
    const restore = transfer.replace(header.mode, state, bytes, world, cancel.signal, { remote })
    if (failure === 'abort') {
      await expect(restore).rejects.toMatchObject({ name: 'AbortError' })
      expect(dispose).toHaveBeenCalledOnce()
    } else if (failure === 'revision')
      await expect(restore).rejects.toThrow(storage.ArchiveConflict)
    else await expect(restore).rejects.toThrow()
    expect(access).not.toHaveBeenCalled()
    expect(put).not.toHaveBeenCalled()
    expect(add).not.toHaveBeenCalled()
    live.dispose()
  },
)

it.each([false, true])(
  'protects future versions during recovery (damaged checksum %s)',
  async (damaged) => {
    const future = Object.assign(await checkpoint(7), { version: 8 })
    const { live, put, add } = await device(future, damaged)
    const control = createFlightArchive()
    await expect(live.assessSlot(header.mode, open, signal)).resolves.toEqual({
      kind: 'unverified',
    })
    await expect(control.prepareRecovery(header.mode, signal)).rejects.toThrow('Newer archive')
    await expect(live.write(header, await checkpoint(6), authority, signal)).rejects.toThrow()
    expect(put).not.toHaveBeenCalled()
    expect(add).not.toHaveBeenCalled()
    live.dispose()
    control.dispose()
  },
)

it.each([5, 6, 7] as const)(
  'preserves a malformed v%i original before writing a replacement and upload marker',
  async (version) => {
    const good = await checkpoint(version)
    const broken = structuredClone(good)
    if (broken.version === 5) broken.expedition.walker.heading = 360
    else if (broken.version === 6) broken.shipLog.calls[0]!.count = -1
    else if (broken.version === 7) broken.missions.active.proofs.length = 4
    else throw Error('Wrong fixture')
    const { live, row, add, put } = await device(broken)
    const assessment = await live.assessSlot(header.mode, open, signal)
    if (assessment.kind !== 'damaged') throw Error('Missing recovery assessment')
    const result = await live.reviewSlot(assessment, open, signal)
    if (result.kind !== 'ready') throw Error('Missing recovery ticket')
    const saved = await result.ticket.replace(good, authority, signal)
    expect(saved.revision).toBe(9)
    expect(add).toHaveBeenCalledWith(row, ['preserved', header.mode, assessment.offer.fingerprint])
    const bytes = await serialize(saved, flightEnvelope(good), signal)
    const digest = await checksum(bytes)
    expect(put).toHaveBeenCalledWith({ bytes, digest }, header.mode)
    expect(put).toHaveBeenCalledWith(expect.objectContaining({ revision: 9, digest }), [
      'pending',
      header.mode,
    ])
    live.dispose()
  },
)
