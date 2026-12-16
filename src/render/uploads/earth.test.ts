import { expect, test, vi } from 'vitest'
import {
  RedFormat,
  RepeatWrapping,
  SRGBColorSpace,
  type DataTexture,
  type WebGPURenderer,
} from 'three/webgpu'
import type { EarthLayer, MapDecoder, PackedImage } from '../../core/contracts'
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

async function source(name: EarthLayer): Promise<PackedImage> {
  const width = name === 'cloud' ? 2048 : 4096
  const format = name === 'cloud' ? 'rgba8' : name.startsWith('day') ? 'srgb' : 'r8'
  const levels = []
  for (let w = width; w; w >>= 1)
    levels.push(new Uint8Array(w * Math.max(1, w / 2) * (format === 'r8' ? 1 : 4)))
  return { width, height: width / 2, format, levels }
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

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
