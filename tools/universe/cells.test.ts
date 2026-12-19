import { readFileSync } from 'node:fs'
import { afterEach, expect, it, vi } from 'vitest'
import type { Job, JobPool } from '../../src/core/contracts'
import { createRandom } from '../../src/core/random'
import { createCells } from '../../src/universe/cells'
import { decay, density, expectation } from '../../src/universe/density'
import { solarSystem } from '../../src/universe/sol'
import { address, capacity, sideMetres, starId, stride } from '../../src/universe/starSchema'
import { starsJob } from '../../src/universe/stars.worker'

const sun = solarSystem().star
const center = [-147, -2658, -259] as const
function job(...axes: number[]): Job {
  return { id: 1, key: axes.join(','), domain: 'stars', seed: 41, params: new Float64Array(axes) }
}
const pool = (submit: JobPool['submit'] = async (job) => starsJob(job)): JobPool => ({
  submit,
  stats: () => ({}),
  dispose: vi.fn(),
})

afterEach(() => vi.unstubAllGlobals())

it('keeps the exact v1 density series and scaling at every power-of-two boundary', () => {
  function original(x: number) {
    if (x > 512) return 0
    let n = 0
    while (Math.abs(x) > 0.5) {
      x *= 0.5
      n++
    }
    let y = 1
    for (let i = 15; i; i--) y = 1 - (x * y) / i
    while (n-- > 0) y *= y
    return y
  }
  for (let boundary = 0.5; boundary <= 512; boundary *= 2) {
    for (const ratio of [1 - Number.EPSILON / 2, 1, 1 + Number.EPSILON]) {
      const x = boundary * ratio
      expect(decay(x)).toBe(original(x))
      if (x <= 4) expect(decay(-x)).toBe(original(-x))
    }
  }
  for (let i = -400; i <= 51200; i++) {
    if (decay(i / 100) !== original(i / 100)) throw Error('Density mismatch at ' + i / 100)
  }
})

it('matches independent exponential, local census and spiral oracles', () => {
  for (const x of [-3, 0, 0.33, 3, 100, 380, 512]) {
    expect(decay(x) / Math.exp(-x)).toBeCloseTo(1, 10)
  }
  const local = density(8200, 0, 0)
  expect(Object.values(local).reduce((a, b) => a + b, 0)).toBeCloseTo(0.0799, 3)
  expect(density(8200, 0, 300).thin / local.thin).toBeCloseTo(1 / Math.E, 10)
  expect(density(8200, 0, 900).thick / local.thick).toBeCloseTo(1 / Math.E, 10)
  expect(density(0, 0, 8200).halo).toBe(local.halo)
  expect(density(1960, 999, 0).bar).toBeGreaterThan(density(-999, 1960, 0).bar * 1000)
  // The near end of the bar (+X) must point towards positive longitude (+Y).
  expect(density(1960, 999, 0).bar).toBeGreaterThan(density(1960, -999, 0).bar * 1000)
  for (const r of [4000, 6000, 8200, 12000, 20000]) {
    for (let a = -3; a < 3; a += 0.2) {
      const wave = Math.sin(4 * a + 18 * Math.log(r / 8200))
      const expected = 0.071 * Math.exp((8200 - r) / 2600) * (1 + 0.3 * wave)
      expect(
        Math.abs(density(r * Math.cos(a), r * Math.sin(a), 0).thin / expected - 1),
      ).toBeLessThan(0.01)
    }
  }
  expect(expectation(...center).mean).toBeGreaterThan(345)
  expect(expectation(-32768, 32767, 32767).mean).toBeLessThan(0.00001)
})

it('traces a trailing arm as azimuth advances from the Sun towards Galactic rotation', () => {
  // Contrast with a ray half an arm spacing away cancels the radial background.
  // Follow the same crest in a narrow window around its previous radius.
  const thin = (r: number, angle: number) =>
    density(r * Math.cos(angle), r * Math.sin(angle), 0).thin
  function ridge(degrees: number, previous: number) {
    const angle = (degrees * Math.PI) / 180
    let peak = 0
    let best = 0
    for (let r = previous - 1000; r <= previous + 1000; r += 2) {
      const a = thin(r, angle)
      const b = thin(r, angle + Math.PI / 4)
      const contrast = (a - b) / (a + b)
      if (contrast > best) {
        best = contrast
        peak = r
      }
    }
    expect(best).toBeGreaterThan(0.299)
    return peak
  }
  const sunRay = ridge(0, 8200)
  const ahead = ridge(20, sunRay)
  const radii = [ridge(-20, sunRay), sunRay, ahead, ridge(40, ahead)]
  for (let i = 1; i < radii.length; i++) {
    // On a trailing arm the outer part lags the inner part. A 20° advance
    // along a roughly 12° pitch arm should move inward by about 7–8%.
    const ratio = radii[i]! / radii[i - 1]!
    expect(ratio).toBeGreaterThan(0.91)
    expect(ratio).toBeLessThan(0.94)
  }
})

it('samples Poisson local counts and uniform positions on all signed axes', () => {
  let total = 0,
    sumSquares = 0,
    expected = 0
  const octants = new Uint32Array(8)
  for (let i = 0; i < 4096; i++) {
    const axes = [(i % 32) - 16, 12 + ((i >> 5) % 16), (i >> 9) - 4] as const
    expected += expectation(...axes).mean
    const rows = starsJob(job(...axes))
    total += rows.length / stride
    sumSquares += (rows.length / stride) ** 2
    for (let offset = 0; offset < rows.length; offset += stride) {
      let octant = 0
      for (let axis = 0; axis < 3; axis++) {
        const fraction = rows[offset + 1 + axis]! / sideMetres - axes[axis]!
        if (!(fraction >= 0 && fraction < 1)) throw Error('Escaped signed cell')
        if (fraction >= 0.5) octant |= 1 << axis
      }
      octants[octant]!++
    }
  }
  const mean = total / 4096
  expect(Math.abs(total - expected)).toBeLessThan(4 * Math.sqrt(expected))
  expect(Math.abs(sumSquares / 4096 - mean * mean - mean)).toBeLessThan(0.2)
  for (const n of octants) expect(Math.abs((n * 8) / total - 1)).toBeLessThan(0.1)
})

it('bounds the core and generates plausible masses, temperatures and rarities', () => {
  const counts = new Uint32Array(12)
  let total = 0
  for (let seed = 0; seed < 512; seed++) {
    const rows = starsJob({ ...job(...center), seed })
    const n = rows.length / stride
    if (n < 240 || n > capacity) throw Error('Unexpected central population')
    total += n
    for (let i = 0; i < rows.length; i += stride) {
      const code = rows[i + 4]!,
        mass = rows[i + 5]! / sun.mass,
        t = rows[i + 6]!,
        v = rows[i + 7]!
      counts[code]!++
      if (!(mass >= 0.08 && mass <= 50 && t >= 0 && t <= 900000 && v >= -6 && v <= 99))
        throw Error('Invalid star')
      if (
        code === 2 &&
        Math.abs(mass - 1) < 0.01 &&
        (Math.abs(t - 5772) > 55 || Math.abs(v - 4.83) > 0.1)
      )
        throw Error('Solar calibration')
      if (code === 11 && (mass < 5 || t !== 0 || v !== 99)) throw Error('Luminous BH')
    }
  }
  expect(total / 512).toBeCloseTo(expectation(...center).mean, -1)
  for (const code of [0, 1, 2, 3, 4, 7, 8, 9, 10, 11]) expect(counts[code]).toBeGreaterThan(0)
  expect(counts[0]! / total).toBeCloseTo(0.75, 1)
  expect(counts[8]! / total).toBeCloseTo(0.048, 2)
  expect(counts[10]!).toBeLessThan(15)
  expect(counts[11]! / total).toBeLessThan(0.001)
})

it('publishes exactly the private bytes once and rejects invalid jobs before publication', () => {
  const shared = new SharedArrayBuffer(8 + capacity * stride * 8)
  const header = new Int32Array(shared, 0, 2)
  header[1] = 1
  const input = job(...center)
  for (const patch of [
    { domain: 'terrain' as const },
    { seed: -1 },
    { id: Infinity },
    { key: '0,0,0' },
    { params: new Float64Array(2) },
    job(0.5, 0, 0),
    job(NaN, 0, 0),
    job(-32769, 0, 0),
    job(0, 0, 32768),
  ]) {
    expect(() => starsJob({ ...input, shared, ...patch })).toThrow()
    expect(header[0]).toBe(0)
  }
  expect(() => starsJob({ ...input, shared: new SharedArrayBuffer(16) })).toThrow()
  const copy = starsJob(input)
  const view = starsJob({ ...input, shared })
  expect(view.buffer).toBe(shared)
  expect(view.byteOffset).toBe(8)
  expect([...header]).toEqual([1, 1])
  expect(Buffer.from(shared, 8, view.byteLength)).toEqual(Buffer.from(copy.buffer))
  expect(() => starsJob({ ...input, shared })).toThrow()
  expect(starsJob(job(0, 0, 0))).toHaveLength(0)
  expect(address(starId('-32768,-32768,-32768', 639))).toEqual([-32768, -32768, -32768])
  for (const id of ['gen/1/-0,0,0/0', 'gen/1/1,2,3/640', 'gen/1/0,0,1/01', 'gen/2/1,2,3/1'])
    expect(() => address(id)).toThrow()
})

it('coalesces retryable HYG loads, merges boundary cells once and excludes the closed sphere', async () => {
  const bytes = readFileSync('public/catalogue/hyg-4.4.bin')
  const fetch = vi.fn(async () => new Response(bytes)).mockRejectedValueOnce(Error('offline'))
  vi.stubGlobal('fetch', fetch)
  const cells = createCells(createRandom(11), pool(), sun)
  await cells.cell(20, 0, 0)
  expect(fetch).not.toHaveBeenCalled()
  await expect(cells.cell(0, 0, 0)).rejects.toThrow('offline')
  const [local, proxima] = await Promise.all([cells.cell(-0, 0, 0), cells.byId('hyg/70666')])
  expect(local[0]?.id).toBe('sun')
  expect(proxima?.name).toContain('Proxima')
  expect(cells.stats().submitted).toBe(1)
  let observed = 0,
    mixed = 0
  for (let x = -10; x < 10; x++)
    for (let y = -10; y < 10; y++)
      for (let z = -10; z < 10; z++) {
        const stars = await cells.cell(x, y, z)
        let real = 0
        for (const star of stars) {
          const p = star.position
          const distance = Math.hypot(p.x, p.y, p.z) / sideMetres
          if (star.id.startsWith('gen/')) {
            if (distance <= 10) throw Error('Procedural star inside HYG')
          } else {
            if (distance > 10 || stars[real] !== star) throw Error('Misplaced HYG')
            real++
          }
        }
        observed += real
        if (real && real < stars.length) mixed++
      }
  expect(observed).toBe(4049)
  expect(mixed).toBeGreaterThan(100)
  expect(fetch).toHaveBeenCalledTimes(2)
})

it('rejects corrupt rows and retries without caching a partial result', async () => {
  const rows = starsJob(job(...center))
  const cells = createCells(
    createRandom(22),
    pool(async () => rows),
    sun,
  )
  const first = rows.slice(0, stride)
  for (const [column, value] of [
    [0, -1],
    [1, NaN],
    [2, 0],
    [4, 12],
    [5, 0],
  ] as const) {
    rows[column] = value
    await expect(cells.cell(...center)).rejects.toThrow('Bad generated star')
    rows.set(first)
  }
  expect(cells.stats().cached).toBe(0)
  expect(await cells.cell(...center)).toHaveLength(rows.length / stride)
})

it('coalesces, retries, evicts and reconstructs immutable stars without consuming parent state', async () => {
  const seed = createRandom(22)
  let fail = true
  const jobs = pool(async (job) => {
    if (fail) {
      fail = false
      throw Error('worker failed')
    }
    return starsJob(job)
  })
  const cells = createCells(seed, jobs, sun)
  await expect(cells.cell(...center)).rejects.toThrow('worker failed')
  const [first, second] = await Promise.all([cells.cell(...center), cells.cell(...center)])
  expect(first).toBe(second)
  expect(cells.stats()).toMatchObject({ submitted: 2, joins: 1 })
  expect(
    Object.isFrozen(first) && Object.isFrozen(first[0]) && Object.isFrozen(first[0]!.position),
  ).toBe(true)
  for (let i = 0; i < 128; i++) await cells.cell(10 + i, 1, 1)
  expect(cells.stats().cached).toBe(128)
  expect(await cells.byId(first[0]!.id)).toEqual(first[0])
  expect(await cells.cell(...center)).not.toBe(first)
  expect(await cells.cell(...center)).toEqual(first)
  expect(seed.uint32()).toBe(createRandom(22).uint32())
  const pending = Array.from({ length: 32 }, (_, i) => cells.cell(200 + i, 0, 0))
  const overflow = cells.cell(500, 0, 0)
  cells.dispose()
  cells.dispose()
  await expect(overflow).rejects.toThrow(RangeError)
  await expect(Promise.all(pending)).rejects.toMatchObject({ name: 'AbortError' })
  await expect(cells.cell(...center)).rejects.toMatchObject({ name: 'AbortError' })
  expect(cells.stats()).toMatchObject({ pending: 0, cached: 0, disposed: true })
  expect(jobs.dispose).not.toHaveBeenCalled()
})
