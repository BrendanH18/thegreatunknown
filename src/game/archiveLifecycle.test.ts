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

async function checkpoint(version: 3 | 4 | 5) {
  const game = createProgression(header.mode, header.seed)
  const ship = createShip('earth', {
    position: { x: 6371008, y: -0, z: 0 },
    velocity: { x: 0, y: 465, z: 0 },
  })
  ship.landed = version !== 3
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

it.each([3, 4, 5] as const)(
  'reads v%i without modifying bytes, digest or revision until save',
  async (version) => {
    const original = await checkpoint(version)
    const { row, put, access, live } = await device(original)
    const { mode } = header
    await expect(live.assessSlot(mode, open, signal)).resolves.toEqual({ kind: 'healthy', header })
    const selected = await live.inspect(mode, signal)
    const read = await live.read(selected, authority, signal)
    expect(read).toStrictEqual(currentRecord(original))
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

it.each([3, 4, 5] as const)(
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

it.each([false, true])(
  'protects future versions during recovery (damaged checksum %s)',
  async (damaged) => {
    const future = Object.assign(await checkpoint(5), { version: 6 })
    const { live, put, add } = await device(future, damaged)
    const control = createFlightArchive()
    await expect(live.assessSlot(header.mode, open, signal)).resolves.toEqual({
      kind: 'unverified',
    })
    await expect(control.prepareRecovery(header.mode, signal)).rejects.toThrow('Newer archive')
    await expect(live.write(header, await checkpoint(5), authority, signal)).rejects.toThrow()
    expect(put).not.toHaveBeenCalled()
    expect(add).not.toHaveBeenCalled()
    live.dispose()
    control.dispose()
  },
)

it('preserves a malformed v5 original before writing the verified replacement and upload marker', async () => {
  const good = await checkpoint(5)
  const broken = structuredClone(good)
  if (broken.version !== 5) throw Error('Wrong fixture')
  broken.expedition.walker.heading = 360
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
})
