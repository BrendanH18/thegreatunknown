import { expect, it } from 'vitest'
import { createResidency, limits } from './residency'
import { geometry, image, type ImageStorage } from './resource'

const MiB = 1024 * 1024
function map(width: number, format: 'r8' | 'rgba8' = 'rgba8') {
  return image('texture', { width, height: width / 2, format, mips: 'full' })
}

it('rounds each compressed level up to whole blocks on every face', () => {
  const cube = { width: 9, height: 9, layers: 6, mips: 'full' } as const
  expect(image('texture', { ...cube, format: 'bc1' }).bytes).toBe((9 + 1 + 1 + 1) * 8 * 6)
  expect(image('texture', { ...cube, format: 'bc3', mips: 2 }).bytes).toBe((9 + 1) * 16 * 6)
  const volume = { width: 7, height: 2, format: 'rg8', mips: 'full' } as const
  expect(image('texture', { ...volume, depth: 9 }).bytes).toBe((126 + 12 + 2 + 1) * 2)
  expect(image('texture', { ...volume, layers: 9 }).bytes).toBe((14 + 3 + 1) * 2 * 9)
})

it('counts multisample colour, depth, a resolve and two distinct history buffers', () => {
  const size = { width: 1280, height: 720 }
  const hdr = { ...size, format: 'rgba16f' } as const
  const colour = image('target', { ...hdr, samples: 4 })
  const depth = image('target', { ...size, format: 'depth32f', samples: 4 })
  const single = () => image('target', hdr)
  const resolve = single()
  const ledger = createResidency('medium', size.width, size.height)
  const batch = ledger.reserve([colour, depth, resolve, single(), single(), resolve])!
  const bytes = size.width * size.height * (4 * (8 + 4) + 3 * 8)
  expect(ledger.stats()).toMatchObject({ allocations: 5, reservedTarget: bytes, peakTarget: bytes })
  batch.commit()
  expect(ledger.stats()).toMatchObject({ activeTarget: bytes, reserved: 0 })
  expect(ledger.configure('low', 640, 480)).toBe(false)
  batch.release()
  expect(ledger.configure('low', 640, 480)).toBe(true)
  expect(ledger.stats()).toMatchObject({ total: 0, peak: 0, lifetimePeak: bytes })
})

it('rejects invalid sizes, layouts, formats, presets and unsafe arithmetic', () => {
  const base = { width: 4, height: 2, format: 'rgba8' } as const
  for (const bad of [0, -1, 0.5, NaN, Infinity, 2 ** 53]) {
    for (const field of ['width', 'height', 'depth', 'layers', 'mips', 'samples']) {
      expect(() => image('texture', { ...base, [field]: bad })).toThrow(RangeError)
    }
    expect(() => geometry(bad)).toThrow(RangeError)
    expect(() => createResidency('low', bad, 1)).toThrow(RangeError)
  }
  for (const layout of [
    { samples: 3 },
    { depth: 2, layers: 2 },
    { mips: 4 },
    { samples: 4, mips: 2 },
    { samples: 4, depth: 2 },
    { format: 'bc1' },
    { format: 'constructor' },
    { layers: 2 ** 50 },
  ]) {
    expect(() => image('target', { ...base, ...layout } as ImageStorage)).toThrow(RangeError)
  }
  expect(() => image('texture', { ...base, samples: 4 })).toThrow(RangeError)
  const ledger = createResidency('high', 10, 20)
  expect(() => ledger.configure('constructor' as 'low', 1, 2)).toThrow(RangeError)
  expect(() => ledger.configure('medium', 1, NaN)).toThrow(RangeError)
  expect(() => ledger.reserve([])).toThrow(RangeError)
  expect(() => ledger.reserve([geometry(1), { ...geometry(2) }])).toThrow(TypeError)
  expect(ledger.stats()).toMatchObject({ preset: 'high', width: 10, height: 20, peak: 0 })
})

it.each([
  ['low', 80, 32, 48, 160, 1],
  ['medium', 128, 48, 80, 256, 2],
  ['high', 320, 80, 176, 576, 4],
  ['ultra', 448, 128, 256, 832, 6],
] as const)('enforces immutable %s ceilings, including exact fills', (preset, t, g, r, sum, u) => {
  expect(Object.isFrozen(limits)).toBe(true)
  expect(Object.isFrozen(limits[preset])).toBe(true)
  expect(limits[preset]).toEqual({
    texture: t * MiB,
    geometry: g * MiB,
    target: r * MiB,
    total: sum * MiB,
    upload: u * MiB,
  })
  const ledger = createResidency(preset, 1024, 1024)
  const layer = { width: 1024, height: 1024, format: 'r8' } as const
  const buffer = geometry(g * MiB)
  const fill = ledger.reserve([
    image('texture', { ...layer, layers: t }),
    buffer,
    image('target', { ...layer, layers: r }),
  ])!
  expect(ledger.stats()).toMatchObject({ reserved: sum * MiB, peak: sum * MiB })
  fill.commit()
  ledger.beginFrame(0)
  expect(fill.upload(buffer, u * MiB)).toBe(true)
  expect(fill.upload(buffer, 1)).toBe(false)
  for (const extra of [geometry(1), image('texture', layer), image('target', layer)]) {
    expect(ledger.reserve([extra])).toBeUndefined()
  }
  expect(ledger.stats()).toMatchObject({ active: sum * MiB, denied: 4, frameUpload: u * MiB })
  fill.release()
  expect(ledger.stats()).toMatchObject({ total: 0, allocations: 0 })
})

it('keeps reservations atomic and retries a failed preparation without leaking references', () => {
  const ledger = createResidency('low', 800, 600)
  const shared = geometry(8 * MiB)
  const small = map(4096)
  const batch = [shared, small, shared]
  const first = ledger.reserve(batch)!
  batch.length = 0
  expect(Object.isFrozen(shared)).toBe(true)
  expect(ledger.reserve([shared, map(2048), geometry(25 * MiB)])).toBeUndefined()
  expect(ledger.stats()).toMatchObject({ allocations: 2, peak: shared.bytes + small.bytes })
  const second = ledger.reserve([shared])!
  expect(second.commit()).toBe(true)
  expect(second.commit()).toBe(false)
  expect(ledger.stats()).toMatchObject({ active: shared.bytes, reserved: small.bytes })
  second.release()
  expect(ledger.stats()).toMatchObject({ active: 0, reservedGeometry: shared.bytes })
  first.release()
  const retry = ledger.reserve([shared, small])!
  first.release()
  expect(first.commit()).toBe(false)
  expect(first.upload(shared, 1)).toBe(false)
  retry.commit()
  expect(ledger.stats()).toMatchObject({ active: shared.bytes + small.bytes, reserved: 0 })
  retry.release()
  expect(ledger.stats().allocations).toBe(0)
})

it('charges prewarming separately and never refunds submitted writes on cancellation or resize', () => {
  const ledger = createResidency('high', 2560, 1440)
  const buffer = geometry(8 * MiB)
  const batch = ledger.reserve([buffer])!
  expect(batch.upload(buffer, buffer.bytes)).toBe(true)
  expect(batch.upload(geometry(1), 1)).toBe(false)
  expect(ledger.beginFrame(1)).toBe(true)
  for (const invalid of [0, -1, 0.5, NaN, Infinity, buffer.bytes + 1]) {
    expect(() => batch.upload(buffer, invalid)).toThrow(RangeError)
  }
  expect(batch.upload(buffer, 2 * MiB)).toBe(true)
  batch.release()
  expect(ledger.configure('low', 800, 600)).toBe(false)
  expect(ledger.configure('high', 1280, 720)).toBe(true)
  for (const stale of [-1, 0, 1, NaN, Infinity, 1.5]) expect(ledger.beginFrame(stale)).toBe(false)
  const next = ledger.reserve([buffer])!
  next.commit()
  expect(next.upload(buffer, 2 * MiB + 1)).toBe(false)
  expect(next.upload(buffer, 2 * MiB)).toBe(true)
  expect(ledger.stats()).toMatchObject({ startupUpload: 8 * MiB, frameUpload: 4 * MiB })
  expect(ledger.beginFrame(2)).toBe(true)
  expect(ledger.configure('low', 800, 600)).toBe(true)
  expect(ledger.stats()).toMatchObject({ peakUpload: 0, frameUpload: 0, peak: buffer.bytes })
})

it('denies two full Earth sets even on Ultra because mip tails exceed the texture cap', () => {
  const ledger = createResidency('ultra', 2560, 1440)
  const earth = () => [map(8192), map(8192, 'r8'), map(2048)]
  const current = ledger.reserve(earth())!
  current.commit()
  const bytes = ledger.stats().active
  expect(2 * bytes).toBe(limits.ultra.texture + 6)
  expect(ledger.reserve(earth())).toBeUndefined()
  expect(ledger.stats()).toMatchObject({ active: bytes, reserved: 0, peak: bytes })
  current.release()
  expect(ledger.reserve(earth())!.commit()).toBe(true)
  ledger.dispose()
})

it('tracks separate W5 Earth generations and repeated handovers with and without cloud reuse', () => {
  const ledger = createResidency('low', 1280, 720)
  const cloud = map(2048)
  const compact = [map(4096), map(4096, 'r8'), cloud]
  const full = [map(8192), map(8192, 'r8'), map(2048)]
  const low = 67108867
  const high = 234881027
  let current = ledger.reserve(compact)!
  current.commit()
  expect(ledger.reserve(full)).toBeUndefined()
  expect(ledger.configure('high', 2560, 1440)).toBe(true)
  const cancelled = ledger.reserve(full)!
  expect(ledger.stats()).toMatchObject({ active: low, reserved: high, total: low + high })
  cancelled.release()
  full[2] = cloud
  const overlap = low + high - 11184812
  let frame = 0
  for (let trip = 0; trip < 100; trip++) {
    ledger.configure('high', 2560, 1440)
    for (const maps of [full, compact]) {
      const incoming = ledger.reserve(maps)!
      expect(ledger.stats().total).toBe(overlap)
      expect(ledger.configure('low', 1280, 720)).toBe(false)
      for (const resource of maps) {
        if (resource === cloud) continue
        let remaining = resource.bytes
        while (remaining > 0) {
          ledger.beginFrame(frame++)
          const chunk = Math.min(remaining, 4 * MiB)
          if (!incoming.upload(resource, chunk)) throw new Error('Unexpected upload denial')
          remaining -= chunk
        }
      }
      incoming.commit()
      expect(ledger.stats()).toMatchObject({ active: overlap, reserved: 0, allocations: 5 })
      current.release()
      current = incoming
      expect(ledger.stats().activeTexture).toBe(maps === full ? high : low)
    }
    expect(ledger.stats().peakTexture).toBe(trip ? overlap : low + high)
    expect(ledger.stats().peakUpload).toBe(4 * MiB)
    ledger.beginFrame(frame++)
    expect(ledger.configure('low', 1280, 720)).toBe(true)
    expect(ledger.stats()).toMatchObject({ total: low, peak: low, frameUpload: 0, allocations: 3 })
  }
  current.release()
  expect(ledger.stats()).toMatchObject({ total: 0, allocations: 0, lifetimePeak: low + high })
})

it('revokes live and pending batches at disposal and preserves diagnostic peaks', () => {
  const ledger = createResidency('low', 1, 1)
  const first = geometry(12)
  const active = ledger.reserve([first])!
  active.commit()
  const pending = ledger.reserve([first, geometry(10)])!
  ledger.dispose()
  ledger.dispose()
  expect(active.upload(first, 1)).toBe(false)
  expect(pending.commit()).toBe(false)
  pending.release()
  active.release()
  expect(ledger.reserve([first])).toBeUndefined()
  expect(ledger.configure('ultra', 1, 1)).toBe(false)
  expect(ledger.beginFrame(0)).toBe(false)
  expect(ledger.stats()).toMatchObject({
    allocations: 0,
    active: 0,
    reserved: 0,
    peak: 22,
    disposed: true,
  })
})
