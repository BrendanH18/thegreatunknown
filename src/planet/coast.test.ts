import { expect, test, vi } from 'vitest'
import { earthGround, maskBytes } from './ground/earth'
import { earthPatch } from './ground/earthContact'
import { exclusion } from './ground/contact'
import { coastLease, coastMaps } from './coast'
import {
  LinearMipmapLinearFilter,
  NearestFilter,
  RepeatWrapping,
  ClampToEdgeWrapping,
} from 'three/webgpu'

test('rejects invalid, striped and nonuniform caps before any facet or upload', () => {
  for (const k of [0, 1023, 4095, maskBytes - 4096, maskBytes - 1]) {
    const raw = new Uint8Array(maskBytes)
    raw[k] = k % 2 ? 255 : 1
    expect(() => earthGround(raw, 596)).toThrow(/cap/)
    expect(() => coastMaps(raw)).toThrow(/cap/)
  }
  const stripes = new Uint8Array(maskBytes)
  stripes.fill(0x33, 0, 4096)
  expect(() => earthGround(stripes, 596)).toThrow()
  expect(() => coastMaps(stripes.subarray(1))).toThrow()
})

test('dry rejection crosses the date line and covers a positive but uncertain facet', () => {
  const bytes = new Uint8Array(maskBytes).fill(255)
  // Western neighbour is water two columns from the centroid. It cannot
  // influence the signed height but it must still veto a dry pad.
  bytes[2048 * 1024 + 1023] = 0xbf
  const earth = earthGround(bytes, 596)
  const axis = { x: -Math.cos(0.0001), y: -Math.sin(0.0001), z: 0 }
  expect(earth.height(axis)).toBeGreaterThan(6)
  expect(earth.dry(axis.x, axis.y, 0)).toBe(false)
  const patch = earthPatch(earth, axis)
  expect(patch.excluded.every((flag) => flag & exclusion.coast)).toBe(true)
  expect(earth.dry(-1, 0, 0)).toBe(false)
  expect(earth.dry(-1, -0, 0)).toBe(false)
})

test('packed nearest bits and filtered 4x4 areas stay north-first and periodic', () => {
  const raw = new Uint8Array(maskBytes)
  raw[4096] = 0x1f
  raw[4096 + 1024] = 0xf0
  raw[4096 + 3072 + 1023] = 0xf0
  const { bits, area } = coastMaps(raw)
  expect(bits.image.data).toBe(raw)
  expect(Array.from(area.image.data!.slice(2048, 2050))).toEqual([64, 80])
  expect(area.image.data![4095]).toBe(64)
  for (const tex of [bits, area]) {
    expect(tex.flipY).toBe(false)
    expect(tex.wrapS).toBe(RepeatWrapping)
    expect(tex.wrapT).toBe(ClampToEdgeWrapping)
    expect(tex.minFilter).toBe(tex === bits ? NearestFilter : LinearMipmapLinearFilter)
    expect(tex.generateMipmaps).toBe(tex === area)
    tex.dispose()
  }
})

test('aborts during delivery and drains late arrivals without adoption', async () => {
  for (const late of [true, false]) {
    const cancel = vi.fn()
    const stream = new ReadableStream<Uint8Array>({ cancel })
    let deliver!: () => void
    const lease = coastLease(
      () =>
        new Promise((resolve) => {
          deliver = () => resolve(new Response(stream))
        }),
    )
    if (late) lease.dispose()
    deliver()
    await Promise.resolve()
    lease.dispose()
    lease.dispose()
    await expect(lease.ready).rejects.toMatchObject({ name: 'AbortError' })
    expect(cancel).toHaveBeenCalledOnce()
    expect(lease.maps()).toBeUndefined()
    expect(lease.stats().textureBytes).toBe(0)
  }
})

test('rejects bad status, oversize, truncation and corrupt gzip before decompression', async () => {
  for (const [size, status, reason] of [
    [0, 404, 'Missing'],
    [129636, 200, 'Oversized'],
    [129634, 200, 'Truncated'],
    [129635, 200, 'digest'],
  ] as const) {
    const owner = coastLease(async () => new Response(new Uint8Array(size), { status }))
    await expect(owner.ready).rejects.toThrow(reason)
    expect(owner.maps()).toBeUndefined()
    owner.dispose()
  }
})
