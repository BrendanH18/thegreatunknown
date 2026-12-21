import { afterEach, expect, it, vi } from 'vitest'
import type { Authority, FlightRecord } from '../core/contracts'
import { createShip } from '../ship'
import { solarSystem } from '../universe'
import { checksum, createFlightArchive, createPlayerArchive } from './archive'
import { serialize } from './archiveCodec'
import * as storage from './archiveStorage'
import { currentRecord } from './flightRecord'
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
const open = async () => ({ authority, dispose() {} })

async function checkpoint(version: FlightRecord['version']) {
  const game = createProgression(header.mode, header.seed)
  const ship = createShip('earth', {
    position: { x: 6371008, y: -0, z: 0 },
    velocity: { x: 0, y: 465, z: 0 },
  })
  ship.landed = version === 4 || version === 5
  if (version === 6) ship.hold = 'damp'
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
  if (version === 6)
    return {
      version,
      ...base,
      voyage: { ...voyage, prefix: { ...voyage.prefix, time: -100 } },
      surface: null,
      expedition: {
        walker: null,
        samples: [{ ...surface, altitude: -0, kind: 'core' as const, time: -80 }],
      },
      shipLog: {
        outfit: { finish: 'cobalt' as const, payload: 'spectrometer' as const },
        berth: { bodyId: 'earth' as const, time: -0 },
        calls: [{ bodyId: 'earth' as const, first: -42, last: -0, count: 2 }],
      },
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
  vi.spyOn(storage, 'observe').mockResolvedValue({ value: row, mark: header.revision })
  const access = vi.spyOn(storage, 'access').mockResolvedValue(row)
  vi.spyOn(storage, 'transact').mockImplementation(async (_open, _key, _signal, _options, visit) =>
    visit(row, store, header.revision, storage.absent),
  )
  const { live, transfer } = createPlayerArchive({ namespace: 'test', changed() {} })
  return { row, put, add, store, access, live, transfer }
}

it.each([3, 4, 5, 6] as const)(
  'reads v%i without modifying bytes, digest or revision until save',
  async (version) => {
    const original = await checkpoint(version)
    const { row, put, access, live } = await device(original)
    const { mode } = header
    await expect(live.assessSlot(mode, open, signal)).resolves.toEqual({ kind: 'healthy', header })
    const selected = await live.inspect(mode, signal)
    const read = await live.read(selected, authority, signal)
    expect(read).toStrictEqual(currentRecord(original))
    expect(read?.version).toBe(6)
    const copy = await live.exportCopy(mode, signal)
    expect(new Uint8Array(await copy!.arrayBuffer())).toEqual(row.bytes)
    expect(access.mock.calls.every((call) => !call[3]?.next)).toBe(true)
    expect(put).not.toHaveBeenCalled()
    const saved = await live.write(selected, read!, authority, signal)
    expect(saved).toStrictEqual({ ...header, revision: 9 })
    const commit = access.mock.calls.at(-1)![3]!
    expect(commit.previous).toStrictEqual(row)
    expect(commit.next?.bytes).toEqual(await serialize(saved, currentRecord(original), signal))
    expect(commit.next?.digest).toBe(await checksum(commit.next!.bytes))
    live.dispose()
  },
)

it.each([3, 4, 5, 6] as const)(
  'restores a cloud v%i to the next device revision with its original wire format',
  async (version) => {
    const original = await checkpoint(version)
    const { live, transfer, access, row, store, put } = await device(await checkpoint(3))
    const state = { revision: header.revision, base: null, pending: null }
    const bytes = await serialize({ ...header, revision: 80 }, original, signal)
    const remote = { head: crypto.randomUUID(), latest: true, digest: await checksum(bytes) }
    const restored = await transfer.replace(header.mode, state, bytes, open, signal, remote)
    expect(restored.revision).toBe(9)
    const change = access.mock.calls.at(-1)!
    expect(change[3]?.next?.bytes).toEqual(await serialize(restored, original, signal))
    change[4]!.apply(store, row, storage.absent)
    expect(put.mock.calls).toEqual([
      [row, ['before-transfer', header.mode]],
      [remote.head, ['base', header.mode]],
    ])
    live.dispose()
  },
)

it('rejects unverified cloud fieldwork before touching the previous device save', async () => {
  const { live, transfer, access, put, add } = await device(await checkpoint(3))
  const state = { revision: header.revision, base: null, pending: null }
  const bad = await checkpoint(5)
  if (bad.version !== 5) throw Error('Wrong fixture')
  bad.expedition.samples[0]!.bodyId = 'moon'
  const bytes = await serialize(header, bad, signal)
  const remote = { head: crypto.randomUUID(), latest: true, digest: await checksum(bytes) }
  await expect(transfer.replace(header.mode, state, bytes, open, signal, remote)).rejects.toThrow()
  expect(access).not.toHaveBeenCalled()
  expect(put).not.toHaveBeenCalled()
  expect(add).not.toHaveBeenCalled()
  live.dispose()
})

it.each(['guest', 'history'] as const)(
  'queues the complete v6 %s transfer and backs up the previous v5 slot',
  async (source) => {
    const { live, transfer, access, row, store, put } = await device(await checkpoint(5))
    const state = { revision: header.revision, base: null, pending: null }
    const aboard = await checkpoint(6)
    const bytes = await serialize(header, aboard, signal)
    const remote =
      source === 'history'
        ? { head: crypto.randomUUID(), latest: false, digest: await checksum(bytes) }
        : undefined
    const restored = await transfer.replace(header.mode, state, bytes, open, signal, remote)
    const change = access.mock.calls.at(-1)!
    const next = change[3]?.next
    expect(next?.bytes).toEqual(await serialize(restored, aboard, signal))
    change[4]!.apply(store, row, storage.absent)
    expect(put).toHaveBeenCalledWith(row, ['before-transfer', header.mode])
    if (remote) expect(put).toHaveBeenCalledWith(remote.head, ['base', header.mode])
    expect(put).toHaveBeenCalledWith(
      expect.objectContaining({
        revision: 9,
        digest: next!.digest,
      }),
      ['pending', header.mode],
    )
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
    if (failure === 'future') Object.assign(input, { version: 7 })
    const bytes = await serialize(header, input, signal)
    const digest = failure === 'digest' ? '0'.repeat(64) : await checksum(bytes)
    const remote = { head: crypto.randomUUID(), latest: true, digest }
    const cancel = new AbortController()
    const dispose = vi.fn()
    const world = async () => {
      if (failure === 'abort') cancel.abort()
      return { authority, dispose }
    }
    const restore = transfer.replace(header.mode, state, bytes, world, cancel.signal, remote)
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
    const future = Object.assign(await checkpoint(6), { version: 7 })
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

it.each([5, 6] as const)(
  'preserves a malformed v%i original before writing a replacement and upload marker',
  async (version) => {
    const good = await checkpoint(version)
    const broken = structuredClone(good)
    if (broken.version === 5) broken.expedition.walker.heading = 360
    else if (broken.version === 6) broken.shipLog.calls[0]!.count = -1
    else throw Error('Wrong fixture')
    const { live, row, add, put } = await device(broken)
    const assessment = await live.assessSlot(header.mode, open, signal)
    if (assessment.kind !== 'damaged') throw Error('Missing recovery assessment')
    const result = await live.reviewSlot(assessment, open, signal)
    if (result.kind !== 'ready') throw Error('Missing recovery ticket')
    const saved = await result.ticket.replace(good, authority, signal)
    expect(saved.revision).toBe(9)
    expect(add).toHaveBeenCalledWith(row, ['preserved', header.mode, assessment.offer.fingerprint])
    const bytes = await serialize(saved, good, signal)
    const digest = await checksum(bytes)
    expect(put).toHaveBeenCalledWith({ bytes, digest }, header.mode)
    expect(put).toHaveBeenCalledWith(expect.objectContaining({ revision: 9, digest }), [
      'pending',
      header.mode,
    ])
    live.dispose()
  },
)
