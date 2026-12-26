import { afterEach, expect, test, vi } from 'vitest'
import {
  DataTexture,
  HalfFloatType,
  RedFormat,
  RGBAFormat,
  SRGBColorSpace,
  type WebGPURenderer,
} from 'three/webgpu'
import * as images from '../../core/images/decoder'
import * as coast from '../../planet/coast'
import * as sky from '../../planet/scattering/queue'
import { solarSystem } from '../../universe/sol'
import { createEarthLoans } from './earthLoans'
import { earthLoanCost } from './earthLoansBudget'

const earth = solarSystem().bodies.find((b) => b.id === 'earth')!
const MiB = 1024 * 1024
const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0))
afterEach(() => {
  vi.restoreAllMocks()
})

// Three full 4096 chains took 12 s in a loaded suite. Report the stage
// that stalled instead of waiting on a promise with nothing left to pump.
vi.setConfig({ testTimeout: 30_000 })
async function drive(owner: Owner, done: Promise<unknown>, pump: () => void) {
  let settled = false
  const finish = () => (settled = true)
  void done.then(finish, finish)
  for (let i = 0; i < 200; i++) {
    pump()
    await tick()
    if (settled) return
  }
  const { pending, written, nextBytes, draining } = owner.stats()
  throw Error('Earth loan stalled: ' + JSON.stringify({ pending, written, nextBytes, draining }))
}

function fixture() {
  let lost!: () => void
  const writes = vi.fn()
  const init = vi.fn()
  const generateMipmaps = vi.fn()
  const device = {
    lost: new Promise<void>((resolve) => {
      lost = resolve
    }),
    limits: { maxTextureDimension2D: 8192 },
    queue: { writeTexture: writes },
    pushErrorScope: vi.fn(),
    popErrorScope: vi.fn().mockResolvedValue(null),
  }
  const renderer = {
    backend: {
      isWebGPUBackend: true,
      device,
      textureUtils: { _passUtils: null },
      generateMipmaps,
      get: (map: DataTexture) => ({
        texture: {
          width: map.width,
          height: map.height,
          format:
            map.format === RedFormat
              ? 'r8unorm'
              : map.colorSpace === SRGBColorSpace
                ? 'rgba8unorm-srgb'
                : 'rgba8unorm',
          mipLevelCount: map.generateMipmaps ? 1 + Math.log2(map.width) : 1,
        },
      }),
    },
    initTexture: init,
  } as unknown as WebGPURenderer
  const decode = vi.fn<imagesDecoder['decode']>().mockImplementation(async (name) => {
    const width = name === 'cloud' ? 2048 : 4096
    const format = name === 'cloud' ? 'rgba8' : name.startsWith('day') ? 'srgb' : 'r8'
    const levels = []
    for (let w = width; w; w >>= 1)
      levels.push(new Uint8Array(w * Math.max(1, w / 2) * (format === 'r8' ? 1 : 4)))
    return { width, height: width / 2, format, levels }
  })
  vi.spyOn(images, 'createMapDecoder').mockReturnValue({
    decode,
    stats: () => ({}),
    dispose: vi.fn(),
  })
  const released = vi.fn()
  const map = (width: number, height: number, half = false) => {
    const t = half
      ? new DataTexture(
          new Uint16Array(width * height * 4),
          width,
          height,
          RGBAFormat,
          HalfFloatType,
        )
      : new DataTexture(new Uint8Array(width * height), width, height, RedFormat)
    t.addEventListener('dispose', released)
    return t
  }
  const mask = vi.spyOn(coast, 'coastLease').mockImplementation(() => {
    const pair = { bits: map(1024, 4096), area: map(2048, 1024) }
    pair.bits.needsUpdate = pair.area.needsUpdate = true
    pair.area.generateMipmaps = true
    return {
      maps: () => pair,
      ready: Promise.resolve(),
      dispose() {
        pair.bits.dispose()
        pair.area.dispose()
      },
      stats: vi.fn(),
    }
  })
  vi.spyOn(sky, 'createSkyQueue').mockImplementation(() => {
    const pair = { direct: map(192, 96, true), diffuse: map(64, 32, true) }
    return {
      replace: vi.fn().mockResolvedValue(pair),
      current: vi.fn(),
      stats: vi.fn(),
      async dispose() {
        pair.direct.dispose()
        pair.diffuse.dispose()
      },
    }
  })
  const options = {
    cpuBytes: 512 * MiB,
    textureBytes: 320 * MiB,
    uploadBytes: 4 * MiB,
    loadCoast: vi.fn(),
  }
  const create = (limits = {}) => createEarthLoans(renderer, { ...options, ...limits })
  return { create, generateMipmaps, device, init, writes, lost, decode, mask, released }
}
type imagesDecoder = ReturnType<typeof images.createMapDecoder>
type Owner = ReturnType<typeof createEarthLoans>

test('refuses unknown selectors and stale row sources without an intact fallback', async () => {
  const f = fixture()
  expect(() => f.create({ coastTransfer: 'row' })).toThrow(/transfer/)
  const owner = f.create({ coastTransfer: 'rows', uploadBytes: 147456 })
  const loan = owner.prepare(earth, 4096)
  await tick()
  expect(owner.pump(0)).toBe(147456)
  await tick()
  const map = f.init.mock.calls[0]![0] as DataTexture
  map.needsUpdate = true
  expect(owner.pump(1)).toBe(147456)
  await expect(loan.ready).rejects.toThrow(/Stale coast/)
  await owner.dispose()
  expect(f.init).toHaveBeenCalledTimes(1)
  expect(f.writes).toHaveBeenCalledTimes(1)
  expect(f.generateMipmaps).not.toHaveBeenCalled()
})

test('row mode reserves first-use setup and never publishes incomplete levels', async () => {
  const f = fixture()
  const small = f.create({ coastTransfer: 'rows', uploadBytes: 147455 })
  expect(() => small.prepare(earth, 4096)).toThrow(/budget/)
  expect(f.mask).not.toHaveBeenCalled()
  await small.dispose()
  const owner = f.create({ coastTransfer: 'rows' })
  const loan = owner.prepare(earth, 4096)
  const published = vi.fn()
  for (const input of Object.values(loan.input)) void input.then(published)
  await tick()
  let frame = 0
  async function pump(allowance: number, expected: number) {
    expect(owner.pump(++frame, allowance)).toBe(expected)
    expect(owner.pump(frame)).toBe(0)
    await tick()
  }
  await pump(1023, 0)
  expect(f.init).not.toHaveBeenCalled()
  const flags: boolean[] = []
  f.init.mockImplementation((map: DataTexture) =>
    flags.push(map.source.dataReady, map.mipmapsAutoUpdate),
  )
  for (let i = 0; i < 4; i++) await pump(4 * MiB, MiB)
  await pump(MiB, MiB)
  await pump(MiB, MiB - 2048)
  expect(owner.stats().nextBytes).toBe(2052)
  await pump(2051, 0)
  expect(f.generateMipmaps).not.toHaveBeenCalled()
  await pump(2052, 2052)
  expect(f.generateMipmaps).toHaveBeenCalledOnce()
  expect(flags).toEqual([false, false, false, false])
  expect(owner.stats().nextBytes).toBe(147456)
  await pump(147455, 0)
  await pump(147456, 147456)
  await pump(16384, 16384)
  const total = earthLoanCost(4096).uploadBytes + 4
  await drive(owner, loan.ready, () => {
    if (owner.stats().written < total) expect(published).not.toHaveBeenCalled()
    owner.pump(++frame)
  })
  expect(published).toHaveBeenCalledTimes(3)
  const maps = await loan.input.coast
  expect(maps.bits).toBe(f.init.mock.calls[0]![0])
  expect(maps.area).toBe(f.init.mock.calls[1]![0])
  expect(maps.area.source.dataReady && maps.area.mipmapsAutoUpdate).toBe(true)
  expect(owner.stats()).toMatchObject({ peak: MiB, written: total })
  await owner.dispose()
  expect(f.released).toHaveBeenCalledTimes(4)
})

test('row mode aborts a partial generation on scoped failure and retries from row zero', async () => {
  const f = fixture()
  const owner = f.create({ coastTransfer: 'rows', uploadBytes: MiB })
  const loan = owner.prepare(earth, 4096)
  await tick()
  expect(owner.pump(1, 1025)).toBe(1024)
  await tick()
  f.device.popErrorScope.mockResolvedValueOnce({ message: 'row failed' })
  expect(owner.pump(2)).toBe(MiB)
  for (const input of Object.values(loan.input)) await expect(input).rejects.toThrow(/row failed/)
  await loan.cancel()
  expect(owner.stats().textureBytes).toBe(0)
  const retry = owner.prepare(earth, 4096)
  await tick()
  expect(owner.pump(3)).toBe(MiB)
  expect(f.writes.mock.calls.map(([destination]) => destination.origin[1])).toEqual([0, 1, 0])
  f.lost()
  await expect(retry.ready).rejects.toThrow()
  await owner.dispose()
  expect(owner.stats()).toMatchObject({ lost: true, draining: 0, textureBytes: 0 })
})

test('row allocation restores borrowed flags even on a thrown backend error', async () => {
  const f = fixture()
  const owner = f.create({ coastTransfer: 'rows', uploadBytes: MiB })
  const loan = owner.prepare(earth, 4096)
  await tick()
  f.init.mockImplementationOnce(() => {
    throw Error('no storage')
  })
  owner.pump(0)
  await expect(loan.ready).rejects.toThrow(/no storage/)
  await owner.dispose()
  const map = f.init.mock.calls[0]![0] as DataTexture
  expect(map.source.dataReady && map.mipmapsAutoUpdate).toBe(true)
  expect(f.writes).not.toHaveBeenCalled()
})

test('accounts shared cloud only once and two private mask and sky owners', () => {
  const low = earthLoanCost(4096),
    high = earthLoanCost(8192)
  expect(low.packed).toBe(67108867)
  expect(high.packed).toBe(234881027)
  const up = earthLoanCost(8192, 4096)
  expect(up.packed).toBe(223696215)
  expect(up.cpuBytes).toBe(up.packed + up.scratch + 2 * low.residentCpu)
  expect(up.textureBytes).toBe(290805082 + 2 * (6990507 + 163840))
  expect(earthLoanCost(4096, 8192).textureBytes).toBe(up.textureBytes)
  expect(earthLoanCost(4096, 4096).packed).toBe(0)
})

test('refuses wrong profiles, limits and duplicate owners before any allocation', async () => {
  const f = fixture()
  for (const limits of [{ cpuBytes: 1 }, { textureBytes: 1 }, { uploadBytes: 4 * MiB - 1 }]) {
    const owner = f.create(limits)
    expect(() => f.create()).toThrow(/owned/)
    expect(() => owner.prepare(earth, 4096)).toThrow(/budget/)
    await owner.dispose()
  }
  const owner = f.create()
  for (const change of [
    { id: 'mars' },
    { parentId: 'mars' },
    { radius: 1 },
    { pole: { x: 1, y: 2, z: 3 } },
    { atmosphere: { ...earth.atmosphere!, top: 120001 } },
    { atmosphere: { ...earth.atmosphere!, scaleHeight: 8501 } },
  ])
    expect(() => owner.prepare({ ...earth, ...change }, 4096)).toThrow(/profile/)
  expect(f.decode).not.toHaveBeenCalled()
  expect(f.mask).not.toHaveBeenCalled()
  expect(f.init).not.toHaveBeenCalled()
  await owner.dispose()
})

test('invalidates a mutated profile before accepting any source', async () => {
  const f = fixture()
  const owner = f.create()
  const body = { ...earth }
  const pending = owner.prepare(body, 4096)
  await tick()
  body.radius++
  expect(() => pending.warm(async () => {})).toThrow(/profile/)
  await expect(pending.ready).rejects.toThrow(/profile/)
  await pending.cancel()
  expect(owner.stats()).toMatchObject({ mapLayers: 0, cpuBytes: 0, textureBytes: 0 })
  expect(f.init).not.toHaveBeenCalled()
  await owner.dispose()
})

test('rejects stale deliveries and scope failures, and retires the full generation on loss', async () => {
  const f = fixture()
  const owner = f.create()
  const pending = owner.prepare(earth, 4096)
  await tick()
  expect(owner.pump(0, 1024)).toBe(0)
  expect(owner.pump(1)).toBe(4 * MiB)
  expect(owner.pump(1)).toBe(0)
  await owner.suspend(true)
  await expect(pending.ready).rejects.toMatchObject({ name: 'AbortError' })
  expect(owner.pump(2)).toBe(0)
  expect(() => owner.prepare(earth, 4096)).toThrow(/unavailable/)
  await owner.suspend(false)
  const bad = owner.prepare(earth, 4096)
  await tick()
  f.device.popErrorScope.mockResolvedValueOnce({ message: 'scope failed' })
  owner.pump(3)
  await expect(bad.ready).rejects.toThrow(/scope failed/)
  await bad.cancel()
  const next = owner.prepare(earth, 4096)
  f.lost()
  await expect(next.ready).rejects.toThrow()
  await owner.dispose()
  expect(owner.stats()).toMatchObject({ lost: true, mapLayers: 0, cpuBytes: 0, textureBytes: 0 })
  expect(f.writes).not.toHaveBeenCalled()
})

test('publishes together, preserves the incumbent through warm failure and drains before release', async () => {
  const f = fixture(),
    owner = f.create()
  let frame = 0
  async function stage() {
    const candidate = owner.prepare(earth, 4096)
    expect(() => candidate.commit()).toThrow(/warm/)
    await tick()
    await drive(owner, candidate.ready, () => owner.pump(frame++))
    await candidate.ready
    return candidate
  }
  const old = await stage()
  await old.warm(async () => {})
  await old.commit()
  const fresh = await stage()
  expect((await fresh.input.earth).day).toBe((await old.input.earth).day)
  expect((await fresh.input.coast).bits).not.toBe((await old.input.coast).bits)
  expect(f.decode).toHaveBeenCalledTimes(3)
  let unblock!: () => void
  const work = fresh.warm(
    () =>
      new Promise<void>((resolve) => {
        unblock = resolve
      }),
  )
  await tick()
  const stop = fresh.cancel()
  await tick()
  expect(f.released).not.toHaveBeenCalled()
  expect(owner.stats()).toMatchObject({ draining: 1, current: old.generation })
  expect(() => owner.prepare(earth, 4096)).toThrow()
  unblock()
  await expect(work).rejects.toMatchObject({ name: 'AbortError' })
  await stop
  expect(f.released).toHaveBeenCalledTimes(4)
  expect(old.lifetime.aborted).toBe(false)
  expect(() => fresh.commit()).toThrow()
  const failed = await stage()
  const lost = failed.warm(async () => {
    throw Error('lost draw')
  })
  await expect(lost).rejects.toThrow('lost draw')
  await tick()
  expect(owner.stats()).toMatchObject({ draining: 0, current: old.generation })
  expect(f.released).toHaveBeenCalledTimes(8)
  expect(old.lifetime.aborted).toBe(false)
  expect(() => failed.commit()).toThrow()
  await owner.prepare(earth, 4096).cancel()
  await owner.dispose()
  await owner.dispose()
  expect(f.released).toHaveBeenCalledTimes(16)
  expect(owner.stats()).toMatchObject({ mapLayers: 0, textureBytes: 0, cpuBytes: 0, draining: 0 })
})
