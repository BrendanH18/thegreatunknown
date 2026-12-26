import { expect, test, vi } from 'vitest'
import {
  BufferAttribute,
  BufferGeometry,
  DataTexture,
  Mesh,
  MeshBasicNodeMaterial,
  PerspectiveCamera,
  RedFormat,
  RepeatWrapping,
  Scene,
  SRGBColorSpace,
  type WebGPURenderer,
} from 'three/webgpu'
import type { EarthLayer, MapDecoder, PackedImage } from '../../core/contracts'
import { createAdmission } from '../admission'
import { createReservations } from '../reservations'
import { earthStream } from './earth'

function setup(decode: MapDecoder['decode'], max = 8192) {
  const device = {
    lost: new Promise<void>(() => {}),
    limits: { maxTextureDimension2D: max },
    queue: { writeTexture: vi.fn() },
    pushErrorScope: vi.fn(),
    popErrorScope: vi.fn().mockResolvedValue(null),
  }
  const disposed = vi.fn()
  const gpu = {
    backend: {
      isWebGPUBackend: true,
      device,
      get: (map: DataTexture) => ({
        texture: {
          format:
            map.format === RedFormat
              ? 'r8unorm'
              : map.colorSpace === SRGBColorSpace
                ? 'rgba8unorm-srgb'
                : 'rgba8unorm',
          mipLevelCount: 1 + Math.log2(map.width),
        },
      }),
    },
    initTexture(map: DataTexture) {
      map.addEventListener('dispose', disposed)
    },
  }
  const stream = earthStream(
    gpu as unknown as WebGPURenderer,
    { decode, dispose: vi.fn(), stats: () => ({}) },
    max,
    vi.fn(),
  )
  return { stream, device, disposed }
}

async function source(
  name: EarthLayer,
  _signal: AbortSignal,
  resolution?: 'mip-tail',
): Promise<PackedImage> {
  const width = (name === 'cloud' ? 2048 : 4096) / (resolution ? 4 : 1)
  const format = name === 'cloud' ? 'rgba8' : name.startsWith('day') ? 'srgb' : 'r8'
  const levels = []
  for (let w = width; w; w >>= 1)
    levels.push(new Uint8Array(w * Math.max(1, w / 2) * (format === 'r8' ? 1 : 4)))
  return { width, height: width / 2, format, levels }
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

test('starts only the admitted day layer early, once, and aborts it on retirement', async () => {
  const decode = vi.fn(
    (_layer: EarthLayer, signal: AbortSignal) =>
      new Promise<PackedImage>((_, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true })
      }),
  )
  const { stream } = setup(decode)
  const refused = stream.acquire(true)
  refused.release()
  await expect(refused.ready).rejects.toMatchObject({ name: 'AbortError' })
  const first = stream.acquire(true)
  expect(decode).not.toHaveBeenCalled()
  first.startDay?.()
  first.startDay?.()
  expect(decode).toHaveBeenCalledTimes(1)
  const [key, signal] = decode.mock.calls[0]!
  expect(key).toBe('day-4096')
  expect(signal.aborted).toBe(false)
  first.release()
  expect(signal.aborted).toBe(true)
  await expect(first.ready).rejects.toMatchObject({ name: 'AbortError' })
  await settle()
  expect(decode).toHaveBeenCalledTimes(1)
  expect(stream.stats()).toMatchObject({ mapLayers: 0, mapDecodedBytes: 0, mapReservedBytes: 0 })
  stream.dispose()
})

test('a late catalogue and first cockpit draw stay together when the Low ticket fits', async () => {
  const { stream } = setup(source)
  const lease = stream.acquire(true)
  const result = createReservations().reserve('low')
  if (!result.ok) throw Error(result.reason)
  const { ticket } = result
  ticket.bind()
  const scene = new Scene()
  const initTexture = vi.fn()
  const gpu = { initTexture } as unknown as WebGPURenderer
  const ledger = createAdmission(scene, new PerspectiveCamera(), stream, undefined, ticket, gpu)
  ledger.begin('low', 390, 844)
  ledger.finish(0)
  await settle()
  expect(stream.stats().mapDecodedBytes).toBeGreaterThan(0)
  // Reproduce the late arrival transfer measured on the phone. No
  // Earth rows fit the remaining slice. The cockpit must still draw.
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Uint8Array(1035084 - 65536), 1))
  const map = new DataTexture(new Uint8Array(65536), 128, 128)
  map.needsUpdate = true
  const material = new MeshBasicNodeMaterial({ map })
  scene.add(new Mesh(geometry, material))
  expect(ledger.finish(0)).toBe(true)
  expect(ledger.stats()).toMatchObject({
    frameUploadBytes: 1035084,
    mapUploadBytes: 0,
    uploadMisses: 0,
  })
  expect(initTexture).not.toHaveBeenCalled()
  expect(ledger.finish(0)).toBe(true)
  expect(ledger.stats().mapUploadBytes).toBeGreaterThan(0)
  lease.release()
  ledger.dispose()
  ticket.retire(Promise.resolve())
  map.dispose()
  geometry.dispose()
  material.dispose()
})

test.each(['low', 'medium', 'high', 'ultra'] as const)(
  '%s shares a single upload sequence without submitting a dirty mesh or presenting Earth',
  async (preset) => {
    const { stream, device } = setup(source)
    const lease = stream.acquire(true)
    const owner = createReservations()
    const result = owner.reserve(preset)
    if (!result.ok) throw Error(result.reason)
    const { ticket } = result
    ticket.bind()
    const scene = new Scene()
    const position = new BufferAttribute(new Float32Array(9), 3)
    scene.add(new Mesh(new BufferGeometry().setAttribute('position', position)))
    const budget = createAdmission(scene, new PerspectiveCamera(), stream, undefined, ticket)
    budget.begin(preset, 400, 300)
    expect(budget.pumpHiddenEarth()).toBe(false)
    budget.finish(0)
    expect(budget.pumpHiddenEarth()).toBe(false)
    expect(budget.stats().mapTransferId).toBe(1)
    await settle()
    position.needsUpdate = true
    const allowance = ticket.upload - 65536
    expect(budget.pumpHiddenEarth()).toBe(true)
    expect(budget.stats()).toMatchObject({ frameUploadBytes: allowance, mapTransferId: 2 })
    expect(budget.pumpHiddenEarth()).toBe(false)
    expect(device.pushErrorScope).toHaveBeenCalledTimes(3)
    expect(device.popErrorScope).toHaveBeenCalledTimes(3)
    await stream.settled
    budget.finish(0)
    expect(budget.stats()).toMatchObject({
      frameUploadBytes: Number(budget.stats().mapUploadBytes) + position.array.byteLength,
      mapTransferId: 3,
    })
    await stream.settled
    let id = 3
    while (stream.reserved) {
      expect(budget.pumpHiddenEarth()).toBe(true)
      expect(budget.stats().mapTransferId).toBe(++id)
      expect(budget.stats().frameUploadBytes).toBeLessThanOrEqual(allowance)
      await stream.settled
    }
    await lease.ready
    expect(budget.stats().frameUploadBytes).toBeLessThanOrEqual(4)
    expect(stream.stats().mapWrittenBytes).toBe(67108867)
    expect(budget.pumpHiddenEarth()).toBe(false)
    expect(budget.stats().mapTransferId).toBe(id)
    expect(ticket.adopt().ok).toBe(false)
    lease.release()
    budget.dispose()
    ticket.retire(Promise.resolve())
    await ticket.done
    expect(owner.stats().devices).toBe(0)
  },
)

test('a paused replacement shares the upload cap only with an adopted writable owner', async () => {
  const owner = createReservations()
  const slot = owner.reserve('low')
  if (!slot.ok) throw Error(slot.reason)
  const { ticket } = slot
  ticket.bind()
  const { stream } = setup(source)
  const active = stream.acquire(true)
  const budget = createAdmission(new Scene(), new PerspectiveCamera(), stream, undefined, ticket)
  budget.begin('low', 400, 300)
  budget.finish(0)
  await settle()
  const pump = () => budget.pumpHiddenEarth('replacement')
  expect(pump()).toBe(false)
  ticket.presented(true)
  expect(ticket.adopt().ok).toBe(true)
  expect(budget.pumpHiddenEarth()).toBe(false)
  expect(pump()).toBe(true)
  expect(pump()).toBe(false)
  await stream.settled
  const next = owner.reserve('low')
  if (!next.ok) throw Error(next.reason)
  next.ticket.bind()
  expect(pump()).toBe(false)
  expect(budget.stats()).toMatchObject({
    frameUploadBytes: ticket.upload - 65536,
    uploadMisses: 0,
    mapTransferId: 2,
  })
  next.ticket.retire(Promise.resolve())
  await next.ticket.done
  expect(pump()).toBe(true)
  await stream.settled
  active.release()
  budget.dispose()
  ticket.retire(Promise.resolve())
  await ticket.done
  expect(owner.stats().devices).toBe(0)
})

test('a rejected partial write or a cancelled validation cannot publish to a successor', async () => {
  const { stream, device } = setup(source)
  const failed = stream.acquire(true)
  await settle()
  device.queue.writeTexture.mockImplementationOnce(() => {
    throw Error('dropped day')
  })
  expect(stream.pump(1, 'low', 900000, true)).toBeGreaterThan(0)
  await expect(failed.ready).rejects.toThrow('dropped day')
  expect(stream.stats()).toMatchObject({ mapFailures: 1, mapLayers: 0 })
  const old = stream.acquire(true)
  await settle()
  let release!: () => void
  device.popErrorScope.mockReturnValueOnce(new Promise<void>((resolve) => (release = resolve)))
  stream.pump(2, 'low', 900000, true)
  old.release()
  const next = stream.acquire(true)
  await settle()
  expect(stream.pump(3, 'low', 900000, true)).toBe(0)
  release()
  await stream.settled
  expect(stream.resident).toBe(0)
  expect(stream.pump(3, 'low', 900000, true)).toBeGreaterThan(0)
  await stream.settled
  next.release()
  stream.dispose()
})

test('a temporary ticket and its retiring owner cannot take an opening allowance', async () => {
  const owner = createReservations()
  const previous = owner.reserve('low')
  if (!previous.ok) throw Error(previous.reason)
  previous.ticket.bind()
  previous.ticket.presented(true)
  expect(previous.ticket.adopt().ok).toBe(true)
  const result = owner.reserve('low')
  if (!result.ok) throw Error(result.reason)
  const { ticket } = result
  ticket.bind()
  expect(ticket.preview).toBe(true)
  const { stream, device } = setup(source)
  const lease = stream.acquire(true, true)
  const budget = createAdmission(new Scene(), new PerspectiveCamera(), stream, undefined, ticket)
  budget.begin('low', 200, 100)
  budget.finish(0)
  await settle()
  expect(stream.stats().mapDecodedBytes).toBeGreaterThan(0)
  expect(budget.pumpHiddenEarth()).toBe(false)
  expect(budget.pumpHiddenEarth('replacement')).toBe(false)
  ticket.retire(Promise.resolve())
  expect(budget.pumpHiddenEarth()).toBe(false)
  await ticket.done
  expect(budget.pumpHiddenEarth()).toBe(false)
  expect(budget.stats().mapTransferId).toBe(1)
  expect(device.queue.writeTexture).not.toHaveBeenCalled()
  lease.release()
  budget.dispose()
  previous.ticket.retire(Promise.resolve())
  await previous.ticket.done
})

test('uploads one shared 4 MiB mip tail and holds it through an independent promotion', async () => {
  const decode = vi.fn(source)
  const { stream, disposed } = setup(decode)
  const temporary = stream.acquire(true, true)
  const distant = stream.acquire(true, true)
  await settle()
  expect(decode.mock.calls.map(([name, , resolution]) => [name, resolution])).toEqual([
    ['day-4096', 'mip-tail'],
    ['lights-4096', 'mip-tail'],
    ['cloud', 'mip-tail'],
  ])
  expect(stream.stats()).toMatchObject({ mapDecodedBytes: 4194307, peakMapDecodedBytes: 4194307 })
  expect(stream.reserved).toBe(4194307)
  for (let frame = 0; frame < 12 && stream.reserved; frame++) {
    expect(stream.pump(frame, 'low', 900000)).toBeLessThanOrEqual(900000)
    await stream.settled
  }
  const maps = await distant.ready
  expect(await temporary.ready).toEqual(maps)
  expect([maps.day.width, maps.lights.width, maps.cloud.width]).toEqual([1024, 1024, 512])
  temporary.release()
  const compact = stream.acquire(true)
  expect(stream.stats()).toMatchObject({
    mapWrittenBytes: 4194307,
    mapResidentBytes: 4194307,
    mapReservedBytes: 67108867,
    mapLayers: 6,
  })
  expect(disposed).not.toHaveBeenCalled()
  compact.release()
  await expect(compact.ready).rejects.toMatchObject({ name: 'AbortError' })
  distant.release()
  expect(disposed).toHaveBeenCalledTimes(3)
  expect(stream.count).toBe(0)
  stream.dispose()
})

test('rejects a non-compact tail or a decoder returning whole sources for a preview', async () => {
  const decode = vi.fn((name: EarthLayer, signal: AbortSignal) => source(name, signal))
  const { stream, device } = setup(decode)
  await expect(stream.acquire(false, true).ready).rejects.toThrow('Invalid Earth map resolution')
  expect(decode).not.toHaveBeenCalled()
  await expect(stream.acquire(true, true).ready).rejects.toThrow('Unexpected Earth layer')
  expect(stream.stats()).toMatchObject({ mapLayers: 0, mapDecodedBytes: 0, mapReservedBytes: 0 })
  expect(device.queue.writeTexture).not.toHaveBeenCalled()
  stream.dispose()
})

test('shares cloud and texture chains, accounts each row and frees the final borrower only', async () => {
  const decode = vi.fn(source)
  const { stream, disposed } = setup(decode)
  const a = stream.acquire(true),
    b = stream.acquire(true)
  await settle()
  expect(decode).toHaveBeenCalledTimes(3)
  expect(stream.reserved).toBe(67108867)
  let written = 0
  for (let i = 0; i < 85 && stream.reserved; i++) {
    const bytes = stream.pump(i, 'low', 900000)
    expect(bytes).toBeLessThanOrEqual(900000)
    written += bytes
    expect(stream.stats().mapTransferBusy).toBe(true)
    expect(stream.pump(i, 'low', 900000)).toBe(0)
    await settle()
    expect(stream.stats().mapTransferBusy).toBe(false)
  }
  expect(written).toBe(67108867)
  expect(stream.stats()).toMatchObject({ mapDecodedBytes: 0, mapResidentBytes: written })
  const maps = await a.ready
  a.release()
  expect((await b.ready).cloud).toBe(maps.cloud)
  for (const map of Object.values(maps)) {
    expect(map.image).toMatchObject({ data: null })
    expect(map.wrapS).toBe(RepeatWrapping)
  }
  expect(disposed).not.toHaveBeenCalled()
  b.release()
  expect(disposed).toHaveBeenCalledTimes(3)
  expect(stream.count).toBe(0)
  stream.dispose()
})

test('rejects failed and unsupported sets and drains late decodes and scoped errors', async () => {
  const decode = vi.fn(source)
  const { stream, device, disposed } = setup(decode, 4096)
  const full = stream.acquire(false)
  await expect(full.ready).rejects.toThrow('device limit')
  expect(decode).not.toHaveBeenCalled()
  expect(stream.count).toBe(0)
  const cold = stream.acquire(true)
  await settle()
  device.popErrorScope.mockResolvedValueOnce({ message: 'out of memory' })
  stream.pump(1, 'low', 1048576)
  await expect(cold.ready).rejects.toThrow('out of memory')
  expect(disposed).toHaveBeenCalledOnce()
  expect(stream.stats()).toMatchObject({ mapFailures: 2, mapLayers: 0, mapDecodedBytes: 0 })
  const stale = stream.acquire(true)
  await Promise.resolve()
  stale.release()
  await expect(stale.ready).rejects.toMatchObject({ name: 'AbortError' })
  await settle()
  expect(stream.stats()).toMatchObject({ mapLayers: 0, mapDecodedBytes: 0, mapReservedBytes: 0 })
  stream.dispose()
})

test('hidden Earth fails synchronously when a positive allowance cannot write a single row', async () => {
  const { stream, device, disposed } = setup(source)
  const lease = stream.acquire(true)
  await settle()
  try {
    expect(stream.stats().mapDecodedBytes).toBeGreaterThan(0)
    expect(stream.pump(1, 'low', 0, true)).toBe(0)
    // One byte is legal as an allowance but cannot carry the first row.
    // Unlike a blocked opportunity, this opens and settles a real job.
    expect(() => stream.pump(1, 'low', 1, true)).toThrowError(/^Hidden Earth transfer failed$/)
    expect(stream.stats()).toMatchObject({
      mapWrittenBytes: 0,
      mapResidentBytes: 0,
      mapTransferBusy: true,
    })
    expect(device.queue.writeTexture).not.toHaveBeenCalled()
    await stream.settled
    expect(stream.stats()).toMatchObject({ mapFailures: 0, mapTransferBusy: false })
    // The throw alone neither cancels the lease nor retires the owner.
    // A normal draw may yield zero and the next valid wake writes one day row.
    expect(stream.pump(2, 'low', 1)).toBe(0)
    await stream.settled
    const stride = 4096 * 4
    expect(stream.pump(3, 'low', stride, true)).toBe(stride)
    await stream.settled
    expect(device.queue.writeTexture).toHaveBeenCalledOnce()
    expect(device.queue.writeTexture.mock.calls[0]![1]).toHaveLength(stride)
    expect(stream.stats()).toMatchObject({ mapWrittenBytes: stride, mapResidentBytes: 0 })
  } finally {
    lease.release()
    await stream.settled
    stream.dispose()
  }
  await expect(lease.ready).rejects.toMatchObject({ name: 'AbortError' })
  expect(disposed).toHaveBeenCalledOnce()
  expect(stream.stats()).toMatchObject({
    mapLayers: 0,
    mapDecodedBytes: 0,
    mapReservedBytes: 0,
    mapResidentBytes: 0,
  })
})
