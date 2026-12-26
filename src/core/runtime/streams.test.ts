import { expect, it, vi } from 'vitest'
import { createResidency } from './residency'
import { geometry, image, type Resource } from './resource'
import { createStreams } from './streams'

const MiB = 1024 * 1024
const map = (bytes = 16) => image('texture', { width: bytes, height: 1, format: 'r8' })
const turn = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

function fixture(capacity = 4, concurrency = 2) {
  const ledger = createResidency('high', 2560, 1440)
  const ops = {
    decode: vi.fn(async (key: Resource, signal: AbortSignal) => {
      signal.throwIfAborted()
      return { byteLength: key.bytes }
    }),
    allocate: vi.fn((key: Resource) => ({ key })),
    upload: vi.fn(
      (texture: { key: Resource }, data: { byteLength: number }, offset: number, bytes: number) =>
        offset + bytes <= data.byteLength && data.byteLength <= texture.key.bytes,
    ),
    destroy: vi.fn(),
    discard: vi.fn(),
  }
  const stream = createStreams(ledger, capacity, concurrency, ops)
  async function load(slot: string, key: Resource) {
    const done = stream.request(slot, key)
    await turn()
    stream.flush()
    await done
    const texture = stream.get(slot)
    expect(texture?.key).toBe(key)
    return texture
  }
  return { ledger, ops, stream, load }
}

it('shares one immutable identity through promotion and last release, never by size alone', async () => {
  const { ledger, stream, ops, load } = fixture()
  const key = map()
  const p = stream.request('day', key, false)
  expect(stream.request('day', key)).toBe(p)
  const a = await load('globe', key)
  await p
  expect(stream.get('day')).toBe(a)
  expect(await load('hud', key)).toBe(a)
  expect(ops.decode).toHaveBeenCalledTimes(1)
  expect(ops.allocate).toHaveBeenCalledTimes(1)
  expect(ops.discard).toHaveBeenCalledTimes(1)
  expect(ledger.stats()).toMatchObject({ activeTexture: 16, allocations: 1 })
  await expect(stream.request('day', { ...key })).rejects.toThrow(TypeError)
  await expect(stream.request('day', geometry(16))).rejects.toThrow(TypeError)
  expect(await load('day', map())).not.toBe(a)
  stream.release('globe')
  expect(ops.destroy).not.toHaveBeenCalled()
  stream.release('hud')
  expect(ops.destroy).toHaveBeenCalledExactlyOnceWith(a)
  stream.dispose()
  expect(ledger.stats().total).toBe(0)
})

it('prioritizes visible loads and writes, including priority changes and sharing, with bounded demand', async () => {
  const { stream, ops, ledger } = fixture(4, 1)
  const [hidden, shared, visible] = [map(MiB), map(MiB), map(MiB)] as const
  const a = stream.request('a', hidden, false)
  const b = stream.request('b', shared, false)
  const c = stream.request('c', visible)
  const d = stream.request('d', shared)
  await expect(stream.request('overflow', shared)).rejects.toThrow(RangeError)
  await turn()
  expect(
    ops.decode.mock.calls.map(([key]) => (key === shared ? 's' : key === hidden ? 'h' : 'v')),
  ).toEqual(['s', 'v', 'h'])
  stream.cancel('d')
  await expect(d).rejects.toMatchObject({ name: 'AbortError' })
  ledger.configure('low', 1, 1)
  ledger.beginFrame(0)
  stream.flush()
  await c
  expect(stream.get('c')?.key).toBe(visible)
  expect(ops.upload).toHaveBeenCalledTimes(1)
  expect(stream.request('b', shared, true)).toBe(b)
  ledger.beginFrame(1)
  stream.flush()
  await b
  ledger.beginFrame(2)
  stream.flush()
  await a
  expect(stream.stats()).toMatchObject({
    pending: 0,
    active: 3,
    peakDecodedBytes: 3 * MiB,
    decodedBytes: 0,
  })
  stream.dispose()
})

it('counts an uncooperative decoder until settlement and discards its late result', async () => {
  const { stream, ops, ledger } = fixture(2, 1)
  let finish!: (value: { byteLength: number }) => void
  ops.decode.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  )
  const stale = stream.request('a', map())
  const queued = stream.request('b', map())
  await turn()
  const next = map()
  const fresh = stream.request('a', next)
  stream.cancel('b')
  await expect(queued).rejects.toMatchObject({ name: 'AbortError' })
  await expect(stale).rejects.toMatchObject({ name: 'AbortError' })
  expect(ops.decode.mock.calls[0]![1].aborted).toBe(true)
  await turn()
  expect(ops.decode).toHaveBeenCalledTimes(1)
  expect(ledger.stats().total).toBe(0)
  const late = { byteLength: 123 }
  finish(late)
  await turn()
  expect(ops.discard).toHaveBeenCalledExactlyOnceWith(late)
  stream.flush()
  await fresh
  expect(stream.get('a')?.key).toBe(next)
  expect(ops.decode).toHaveBeenCalledTimes(2)
  stream.dispose()
})

it('rejects stale grants even between commit and delivery and cleans up out-of-order decodes', async () => {
  const { stream, ops, load, ledger } = fixture()
  const old = await load('day', map())
  const stale = stream.request('day', map())
  await turn()
  stream.flush()
  stream.cancel('day')
  await expect(stale).rejects.toMatchObject({ name: 'AbortError' })
  expect(stream.get('day')).toBe(old)
  let finish!: (value: { byteLength: number }) => void
  ops.decode.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  )
  const key = map()
  const late = stream.request('day', key)
  await turn()
  stream.cancel('day')
  await expect(late).rejects.toMatchObject({ name: 'AbortError' })
  const fresh = await load('day', key)
  finish({ byteLength: 16 })
  await turn()
  stream.flush()
  expect(stream.get('day')).toBe(fresh)
  expect(ledger.stats()).toMatchObject({ activeTexture: 16, reserved: 0 })
  expect(ops.destroy).toHaveBeenCalledTimes(2)
  stream.dispose()
})

it('shares frame headroom with other tickets across partial writes and an active downgrade', async () => {
  const { stream, ops, ledger, load } = fixture()
  const old = await load('day', map())
  const other = geometry(MiB)
  const buffer = ledger.reserve([other])!
  const done = stream.request('day', map(5 * MiB + 3))
  await turn()
  ledger.beginFrame(0)
  buffer.upload(other, MiB)
  stream.flush()
  stream.flush()
  expect(ledger.stats()).toMatchObject({ startupUpload: 16, frameUpload: 4 * MiB })
  expect(ledger.configure('low', 1280, 720)).toBe(false)
  ledger.beginFrame(1)
  expect(ledger.configure('low', 1280, 720)).toBe(true)
  for (let i = 1; i <= 3; i++) {
    expect(stream.get('day')).toBe(old)
    ledger.beginFrame(i)
    stream.flush()
  }
  await done
  expect(ops.upload.mock.calls.slice(1).map((call) => call.slice(2))).toEqual([
    [0, 3 * MiB],
    [3 * MiB, MiB],
    [4 * MiB, MiB],
    [5 * MiB, 3],
  ])
  expect(ops.destroy).toHaveBeenCalledExactlyOnceWith(old)
  buffer.release()
  stream.dispose()
  expect(ledger.stats().total).toBe(0)
})

it('preserves old detail on admission, decode, allocation and upload failure, then retries', async () => {
  const { stream, ops, ledger, load } = fixture()
  const old = await load('day', map())
  await expect(stream.request('day', map(320 * MiB))).rejects.toThrow(RangeError)
  expect(ops.decode).toHaveBeenCalledTimes(1)
  const key = map()
  ops.decode.mockImplementationOnce(() => {
    throw Error('decode')
  })
  await expect(stream.request('day', key)).rejects.toThrow('decode')
  ops.decode.mockResolvedValueOnce({ byteLength: 17 })
  await expect(stream.request('day', key)).rejects.toThrow(RangeError)
  ops.allocate.mockImplementationOnce(() => {
    throw Error('allocation')
  })
  await expect(load('day', key)).rejects.toThrow('allocation')
  ops.upload.mockReturnValueOnce(false)
  await expect(load('day', key)).rejects.toThrow('Upload failed')
  ledger.beginFrame(1)
  const large = stream.request('day', map(6 * MiB))
  await turn()
  stream.flush()
  ops.upload.mockImplementationOnce(() => {
    throw Error('write')
  })
  ops.destroy.mockImplementationOnce(() => {
    throw Error('cleanup')
  })
  ledger.beginFrame(2)
  stream.flush()
  await expect(large).rejects.toThrow('write')
  expect(ledger.stats()).toMatchObject({ total: 16, frameUpload: 2 * MiB, reserved: 0 })
  expect(stream.get('day')).toBe(old)
  expect(stream.stats()).toMatchObject({ failures: 6, cleanupErrors: 1, decodedBytes: 0 })
  expect(await load('day', key)).not.toBe(old)
  stream.dispose()
})

it('tears down mid-transfer with live, queued and abandoned work, even inside upload', async () => {
  const { stream, ops, ledger, load } = fixture(5, 1)
  await load('a', map())
  const one = stream.request('b', map(9 * MiB))
  await turn()
  ledger.beginFrame(0)
  stream.flush()
  let finish!: (value: { byteLength: number }) => void
  ops.decode.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  )
  const two = stream.request('c', map())
  const three = stream.request('d', map())
  await turn()
  ledger.beginFrame(1)
  ops.upload.mockImplementationOnce(() => {
    stream.dispose()
    return true
  })
  stream.flush()
  stream.dispose()
  for (const p of [one, two, three, stream.request('a', map())]) {
    await expect(p).rejects.toMatchObject({ name: 'AbortError' })
  }
  expect(stream.stats().loading).toBe(1)
  finish({ byteLength: 16 })
  await turn()
  expect(ops.destroy).toHaveBeenCalledTimes(2)
  expect(ops.discard).toHaveBeenCalledTimes(3)
  expect(stream.stats()).toMatchObject({
    loading: 0,
    jobs: 0,
    active: 0,
    leases: 0,
    decodedBytes: 0,
  })
  expect(ledger.stats()).toMatchObject({ total: 0, frameUpload: 4 * MiB })
})

it('replaces partial detail at full slot capacity and chunks prewarm transfers', async () => {
  const { stream, ledger, ops, load } = fixture(1, 1)
  const old = await load('day', map(5 * MiB))
  expect(ops.upload.mock.calls.map((call) => call[3])).toEqual([4 * MiB, MiB])
  ledger.beginFrame(1)
  const stale = stream.request('day', map(6 * MiB))
  await turn()
  stream.flush()
  const next = map()
  const fresh = stream.request('day', next)
  await expect(stale).rejects.toMatchObject({ name: 'AbortError' })
  await turn()
  expect(stream.get('day')).toBe(old)
  expect(ledger.stats()).toMatchObject({ reservedTexture: 16, frameUpload: 4 * MiB })
  ledger.beginFrame(2)
  stream.flush()
  await fresh
  expect(stream.get('day')?.key).toBe(next)
  stream.dispose()
  expect(ops.destroy).toHaveBeenCalledTimes(3)
})
