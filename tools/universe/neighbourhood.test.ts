import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { afterEach, expect, it, vi } from 'vitest'
import type { JobPool, Star } from '../../src/core/contracts'
import { createRandom } from '../../src/core/random'
import { validStar } from '../../src/game/validation'
import { decodeCatalogue } from '../../src/universe/catalogue'
import { formSystem } from '../../src/universe/formation'
import { createNeighbourhood } from '../../src/universe/neighbourhood'
import { solarSystem } from '../../src/universe/sol'
import { sideMetres as side } from '../../src/universe/starSchema'
import { starsJob } from '../../src/universe/stars.worker'

const bytes = Uint8Array.from(readFileSync('public/catalogue/hyg-4.4.bin')).buffer
const pool = (submit: JobPool['submit'] = async (job) => starsJob(job)): JobPool => ({
  submit,
  stats: () => ({}),
  dispose: vi.fn(),
})
const origin = { x: 0, y: 0, z: 0 }
const fetchLocal = () => {
  const fetch = vi.fn(async () => new Response(bytes))
  vi.stubGlobal('fetch', fetch)
  return fetch
}
afterEach(() => vi.unstubAllGlobals())

it('preserves observations and projects all 4,049 authoritative entries with actual C503 availability', async () => {
  const fetch = fetchLocal()
  const random = createRandom(0)
  const sky = await createNeighbourhood(random, pool())
  const sol = (await sky.resolve('sun'))!
  expect(sol.star).toBe(sky.sol.star)
  expect(sky.system(sol.star)).toBe(sky.sol)
  expect(Object.isFrozen(sky.sol.bodies[1]!.pole)).toBe(true)
  expect(fetch).not.toHaveBeenCalled()
  const catalogue = await decodeCatalogue(bytes, solarSystem().star)
  expect(catalogue.all).toHaveLength(4049)
  const atlas = await sky.catalogue()
  expect(atlas.map((s) => s.id)).toEqual(catalogue.all.map((s) => s.id))
  assert(Object.isFrozen(atlas) && atlas.every(validStar))
  const facts = []
  for (const raw of catalogue.all) {
    const { temperature, mass, estimateBasis, ...observed } = raw
    const { id, name, position, spectralClass, absoluteMagnitude } = observed
    const entry = (await sky.resolve(id))!
    assert(
      validStar(entry.star) && Object.isFrozen(entry.star) && Object.isFrozen(entry.star.position),
    )
    assert.deepEqual(entry.star, {
      id,
      name,
      position,
      spectralClass,
      absoluteMagnitude,
      temperature,
      mass,
    })
    facts.push(observed)
    assert.equal(estimateBasis === null, id === 'sun')
    if (id === 'sun') continue
    assert.match(entry.label, /estimated mass and temperature/)
    let disk
    try {
      disk = formSystem(raw, random)
    } catch (e) {
      assert(e instanceof RangeError)
    }
    assert.equal(entry.available, !!disk)
    assert.deepEqual(entry.estimates, disk?.estimates)
    if (disk) assert.deepEqual(sky.system(entry.star), disk.system)
    else assert.throws(() => sky.system(entry.star), RangeError)
  }
  expect(fetch).toHaveBeenCalledOnce()
  expect(createHash('sha256').update(JSON.stringify(facts)).digest('hex')).toBe(
    '95ca28e610eec1d25a5838223883fd64e0e6b646b2f4607ef266b7ee58a3c61e',
  )
  for (const [id, kelvin] of [
    [65173, 8600],
    [28288, 8600],
    [62757, 9700],
    [6672, 8600],
    [61748, 7200],
  ]) {
    expect(catalogue.byId('hyg/' + id)).toMatchObject({
      temperature: kelvin,
      estimateBasis: 'spectrum',
    })
  }
  const ran = (await sky.resolve('hyg/16496'))!
  expect(ran.available).toBe(true)
  expect(() => sky.system({ ...ran.star, mass: 1 })).toThrow(RangeError)
  expect(await sky.resolve('hyg/118511')).toBeUndefined()
  await expect(sky.resolve('gen/1/0,0,0/01')).rejects.toThrow(RangeError)
  sky.dispose()
}, 30000)

it('retains the nearest and brightest halves independently across all 125 core cells', async () => {
  const fetch = fetchLocal()
  const sky = await createNeighbourhood(createRandom(29), pool())
  const eye = { x: -147 * side, y: -2658 * side, z: -259 * side }
  const candidates: Star[] = []
  for (let i = -149; i <= -145; i++)
    for (let j = -2660; j <= -2656; j++)
      for (let k = -261; k <= -257; k++) candidates.push(...(await sky.cell(i, j, k)))
  const primary = candidates[0]!
  const batch = await sky.sample(eye, primary.id)
  const ids = new Set(batch.map((s) => s.id))
  expect(Object.isFrozen(batch)).toBe(true)
  expect(batch.length).toBe(16384)
  expect(ids.size).toBe(16384)
  expect(ids.has(primary.id)).toBe(false)
  expect(batch.every((s) => validStar(s))).toBe(true)
  expect(fetch).not.toHaveBeenCalled()
  const ranked = [sky.sol.star, ...candidates.slice(1)]
    .filter((s) => s.temperature > 0)
    .map((s) => {
      const d = Math.hypot(s.position.x - eye.x, s.position.y - eye.y, s.position.z - eye.z)
      return { id: s.id, d, m: s.absoluteMagnitude + 5 * Math.log10(d / 3.085677581491367e17) }
    })
  expect(ranked.length).toBeGreaterThan(40000)
  for (const key of ['d', 'm'] as const) {
    ranked.sort((a, b) => a[key] - b[key])
    assert(ranked.slice(0, 8192).every((s) => ids.has(s.id)))
  }
  expect(sky.stats()).toMatchObject({
    submitted: 125,
    hits: 125,
    cached: 125,
    selected: 16384,
    candidates: ranked.length,
  })
  const edge = await sky.sample({ x: 32767 * side, y: -32768 * side, z: 32767 * side }, 'sun')
  expect(edge.length).toBeLessThan(16384)
  expect(sky.stats().cached).toBe(128)
  await expect(sky.sample({ ...eye, x: NaN }, 'sun')).rejects.toThrow(RangeError)
  await expect(sky.sample({ ...eye, z: 32768 * side }, 'sun')).rejects.toThrow(RangeError)
  sky.dispose()
})

it('retains coincident rows and continuous local coverage on both sides of the 100 ly cut', async () => {
  const fetch = fetchLocal()
  const sky = await createNeighbourhood(createRandom(0), pool())
  for (const x of [0, 9.999, 10, 10.001, -10.001, -10, -9.999]) {
    const eye = { ...origin, x: x * side }
    const pending = sky.sample(eye, 'sun')
    eye.x = 90 * side
    const batch = await pending
    const ids = new Set(batch.map((s) => s.id))
    expect(ids.size).toBe(batch.length)
    expect(batch.filter((s) => s.id.startsWith('hyg/'))).toHaveLength(4048)
    expect(ids.has('sun')).toBe(false)
    expect(ids.has('hyg/118136') && ids.has('hyg/118137')).toBe(true)
    if (x) expect(batch.length).toBeGreaterThan(4048)
  }
  expect(fetch).toHaveBeenCalledOnce()
  sky.dispose()
})

it('recovers the assisted home after eviction, Sol and a new session, without trusting saved fields', async () => {
  const fetch = fetchLocal()
  const sky = await createNeighbourhood(createRandom(0), pool(), true)
  const { home } = sky
  expect(home.id).toBe('gen/1/10,-1,1/1')
  const start = sky.system(home)
  const planet = start.bodies[1]!
  expect(planet.kind).toBe('ocean')
  expect(planet.atmosphere!.top).toBeLessThan(400000)
  expect(start.bodies.some((b) => b.parentId === planet.id)).toBe(false)
  expect(fetch).not.toHaveBeenCalled()
  const away = await sky.sample(home.position, home.id)
  expect(away.filter((s) => s.id === 'sun')).toHaveLength(1)
  expect(away.some((s) => s.id === home.id)).toBe(false)
  const other = away.find((s) => s.id.startsWith('gen/') && /^[FGKM] V$/.test(s.spectralClass))!
  const disk = sky.system(other)
  for (let i = 0; i < 129; i++) await sky.cell(42 + i, 1, 1)
  expect(sky.system((await sky.resolve('sun'))!.star)).toBe(sky.sol)
  expect(sky.system((await sky.resolve(other.id))!.star)).toEqual(disk)
  expect(sky.system((await sky.resolve(home.id))!.star)).toEqual(start)
  const reload = await createNeighbourhood(createRandom(0), pool(), true)
  expect(() => reload.system(home)).toThrow(RangeError)
  const loaded = (await reload.resolve(home.id))!
  expect(loaded.startId).toBe(planet.id)
  expect(reload.system(loaded.star)).toEqual(start)
  const normal = await createNeighbourhood(createRandom(0), pool())
  expect(normal.system((await normal.resolve(home.id))!.star)).not.toEqual(start)
  const otherSeed = await createNeighbourhood(createRandom(1), pool())
  expect((await otherSeed.resolve(home.id))?.star).not.toEqual(home)
  for (const u of [normal, otherSeed, reload, sky]) u.dispose()
  await expect(sky.resolve(home.id)).rejects.toMatchObject({ name: 'AbortError' })
  expect(() => sky.system(home)).toThrow()
})

it('cancels cold and superseded samples promptly without poisoning shared work', async () => {
  let release!: (response: Response) => void
  vi.stubGlobal(
    'fetch',
    () =>
      new Promise((resolve) => {
        release = resolve
      }),
  )
  const jobs = pool()
  const sky = await createNeighbourhood(createRandom(9), jobs)
  const first = sky.sample(origin, 'sun')
  await vi.waitFor(() => expect(release).toBeDefined())
  const controller = new AbortController()
  const second = sky.sample(origin, 'sun', controller.signal)
  await expect(first).rejects.toMatchObject({ name: 'AbortError' })
  const joined = sky.resolve('hyg/16496')
  controller.abort()
  await expect(second).rejects.toMatchObject({ name: 'AbortError' })
  release(new Response(bytes))
  expect((await joined)?.available).toBe(true)
  const last = sky.sample({ ...origin, x: 100 * side }, 'sun')
  await Promise.resolve()
  sky.dispose()
  sky.dispose()
  await expect(last).rejects.toMatchObject({ name: 'AbortError' })
  expect(sky.stats()).toMatchObject({
    disposed: true,
    sampling: false,
    catalogue: false,
    cached: 0,
    pending: 0,
  })
  expect(jobs.dispose).not.toHaveBeenCalled()
  await expect(
    createNeighbourhood(
      createRandom(3),
      pool(async () => new Float64Array()),
      true,
    ),
  ).rejects.toThrow('No generated home')
})

it('coalesces rapid travel and aborts a pending Unknown startup without disposing the pool', async () => {
  const jobs = pool()
  const sky = await createNeighbourhood(createRandom(1), jobs)
  const trips = Array.from({ length: 64 }, (_, i) =>
    sky.sample({ ...origin, x: (50 + i) * side }, 'sun'),
  )
  const results = await Promise.allSettled(trips)
  assert(
    results.slice(0, -1).every((r) => r.status === 'rejected' && r.reason.name === 'AbortError'),
  )
  expect(results.at(-1)?.status).toBe('fulfilled')
  expect(sky.stats().submitted).toBe(125)
  sky.dispose()
  const abort = new AbortController()
  let stopped = false
  const slow = pool(
    (_, signal) =>
      new Promise((_, reject) => {
        signal!.addEventListener('abort', () => {
          stopped = true
          reject(signal!.reason)
        })
      }),
  )
  const opening = createNeighbourhood(createRandom(0), slow, true, abort.signal)
  abort.abort()
  await expect(opening).rejects.toMatchObject({ name: 'AbortError' })
  expect(stopped).toBe(true)
  expect(slow.dispose).not.toHaveBeenCalled()
})
