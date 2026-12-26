import { readFileSync } from 'node:fs'
import { env } from 'node:process'
import { DataUtils, Quaternion, Vector3 } from 'three/webgpu'
import { afterEach, expect, it, vi } from 'vitest'
import { cloudBytes, EarthBake, earthBakeBytes, orbitDetail } from '../../src/planet/earthBake'
import { horizonSamples, ridgeProfile, ridgeTexture } from '../../src/planet/earthBakeHorizon'
import { earthRadius } from '../../src/planet/ground/earth'
import { createSkyQueue, tableBytes } from '../../src/planet/scattering/queue'
import { solarSystem } from '../../src/universe/sol'
import { budget, grant } from '../../tools/flight/return-optics/budget'
import type { Ship } from '../../src/core/contracts'

afterEach(() => vi.unstubAllGlobals())

it('rejects excess, truncation and same-size substitution before publishing textures', async () => {
  for (const delta of [-1, 0, 1]) {
    const fetch = vi.fn(async () => new Response(new Uint8Array(earthBakeBytes + delta)))
    vi.stubGlobal('fetch', fetch)
    await expect(EarthBake.load(new AbortController().signal)).rejects.toThrow(
      delta ? /Oversized|Truncated/ : /Incompatible/,
    )
    expect(fetch).toHaveBeenCalledOnce()
  }
})

it('does not start before two display turns and cancels an in-flight request on retirement', async () => {
  let frame!: () => void
  vi.stubGlobal('requestAnimationFrame', (fn: () => void) => {
    frame = fn
    return 1
  })
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
  const fetch = vi.fn(
    (_url: string, { signal }: { signal: AbortSignal }) =>
      new Promise<Response>((_, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason))
      }),
  )
  vi.stubGlobal('fetch', fetch)
  const view = orbitDetail(),
    life = new AbortController()
  view.interactive({} as Ship, life.signal)
  frame()
  expect(fetch).not.toHaveBeenCalled()
  frame()
  expect(fetch).toHaveBeenCalledOnce()
  life.abort()
  expect(fetch.mock.calls[0]![1].signal.aborted).toBe(true)
  await Promise.resolve()
  expect(view.current()).toBeUndefined()
})

it('accounts for cloud upload and staging without increasing the paired Earth loan', () => {
  for (const width of [4096, 8192] as const) {
    const base = budget(1280, 720, width)
    const baked = budget(1280, 720, width, true)
    expect(baked.cost).toEqual(base.cost)
    expect(baked.ridge).toEqual(horizonSamples * 2)
    expect(baked.total - base.total).toBe(cloudBytes)
    expect(baked.loadingArrays - base.loadingArrays).toBe(earthBakeBytes + cloudBytes)
    expect(baked.activeArrays - base.activeArrays).toBe(cloudBytes)
    expect(cloudBytes).toBeLessThan(grant)
  }
})

it('reconstructs the analytic spherical horizon and preserves a raised ridge', () => {
  const site = {
    point: new Vector3(0, earthRadius + 36, 0),
    q: new Quaternion(),
    pose: { fov: 20 },
  }
  const sphere = { height: () => 0 }
  const rows = ridgeProfile(site, sphere, 16 / 9)
  const dip = Math.acos(earthRadius / (earthRadius + 36))
  const expected = 0.5 + Math.tan(dip) / (2 * Math.tan(Math.PI / 18))
  expect(Math.abs(rows[horizonSamples / 2]! - expected) * 720).toBeLessThan(0.02)
  const raised = ridgeTexture(
    site,
    {
      height: (v) => 80 * Math.exp(-((v.z * earthRadius + 9000) ** 2) / 1e6) * (v.x > 0 ? 1 : 0),
    },
    16 / 9,
  )
  expect(raised.origin).toBeCloseTo(rows[0]!, 6)
  expect(DataUtils.fromHalfFloat(raised.map.image.data![horizonSamples - 1]!)).toBeLessThan(-0.01)
  raised.map.dispose()
})

it.runIf(env.EARTH_DETAIL)(
  'uses the actual pinned LUT with no worker and releases both planes',
  async () => {
    const bytes = Uint8Array.from(readFileSync(env.EARTH_DETAIL!))
    vi.stubGlobal('fetch', async () => new Response(bytes))
    const life = new AbortController()
    const bake = await EarthBake.load(life.signal)
    const table = bake.tables()
    expect(table.direct.byteLength + table.diffuse.byteLength).toBe(tableBytes)
    expect(DataUtils.fromHalfFloat(table.direct[0]!)).toBeCloseTo(0.10095, 4)
    table.direct[0] = 0
    const worker = vi.fn((): Worker => {
      throw Error('Unexpected worker')
    })
    const queue = createSkyQueue(worker)
    const earth = solarSystem().bodies.find((body) => body.id === 'earth')!
    const live = await queue.replace(earth, undefined, async () => {}, life.signal, bake)
    expect(worker).not.toHaveBeenCalled()
    const pinned = bake.tables()
    expect(live.direct.image.data).toEqual(pinned.direct)
    expect(live.diffuse.image.data).toEqual(pinned.diffuse)
    const releases = [live.direct, live.diffuse].map((map) => vi.spyOn(map, 'dispose'))
    expect(queue.stats().peakBytes).toBe(tableBytes)
    await queue.dispose()
    expect(queue.stats().bytes).toBe(0)
    for (const release of releases) expect(release).toHaveBeenCalledOnce()
    const strata = bake.clouds()
    expect(strata.image.data!.byteLength).toBe(cloudBytes)
    strata.dispose()
  },
)
