import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { setImmediate } from 'node:timers/promises'
import { queryObjects } from 'node:v8'
import { afterEach, expect, it, vi } from 'vitest'
import { createRandom, relativeState } from '../../src/core'
import type { Job, JobPool, Star, Vec3 } from '../../src/core/contracts'
import { arrivalTime } from '../../src/flight/arrival'
import { insertion } from '../../src/flight/journeyOrbit'
import { createEphemeris } from '../../src/physics'
import { createVoyage } from '../../src/universe'
import { decodeCatalogue } from '../../src/universe/catalogue'
import { createCells, type CellJobs } from '../../src/universe/cells'
import { skyDepth } from '../../src/universe/skyDepth'
import { solarSystem } from '../../src/universe/sol'
import { sideMetres } from '../../src/universe/starSchema'
import { starsJob } from '../../src/universe/stars.worker'
import { localSky } from '../../tools/universe/return-catalogue/hold'

const bytes = readFileSync('public/catalogue/hyg-4.4.bin')
const jobs: JobPool = {
  submit: async (job: Job) => starsJob(job),
  stats: () => ({}),
  dispose() {},
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('leaves aliases cold until the first search and shares the frozen index thereafter', async () => {
  const sun = solarSystem().star
  const normalize = vi.spyOn(String.prototype, 'normalize')
  const catalogue = await decodeCatalogue(Uint8Array.from(bytes).buffer, sun)
  const star = catalogue.byId('hyg/16496')!
  expect(catalogue.all).toContain(star)
  expect(catalogue.cell(0, 0, 0)).toContain(catalogue.byId('sun'))
  expect(normalize).not.toHaveBeenCalled()
  const group = catalogue.byName('  Alpha  Centauri ')
  expect(group.map((s) => s.name)).toEqual(['Toliman', 'Rigil Kentaurus'])
  expect(Object.isFrozen(group)).toBe(true)
  normalize.mockClear()
  expect(catalogue.byName('ALPHA CENTAURI')).toBe(group)
  expect(normalize).toHaveBeenCalledOnce()
  catalogue.releaseIndexes()
  expect(catalogue.byId('hyg/16496')).toBe(star)
  expect(catalogue.cell(0, 0, 0)).toContain(catalogue.byId('sun'))
  expect(catalogue.byName('alpha centauri')).toEqual(group)
  expect(catalogue.byName('alpha centauri')[0]).toBe(group[0])
})

async function open(pool = jobs) {
  vi.stubGlobal('fetch', async () => new Response(bytes))
  const random = createRandom(1)
  const depth = random.fork('sky/depth/1')
  const fork = vi.spyOn(depth, 'fork')
  const root = random.fork
  random.fork = (key) => (key === 'sky/depth/1' ? depth : root(key))
  const voyage = await createVoyage('sol', 1, random, pool, new AbortController().signal)
  const ship = insertion(voyage.sol, (await voyage.resolve('sun'))!)
  const tree = createEphemeris(voyage.sol)
  tree.sample(arrivalTime)
  const state = { position: { x: 0, y: 0, z: 0 }, velocity: { x: 0, y: 0, z: 0 } }
  relativeState(tree.frame(ship.frameId), tree.frame('sun').parent!, state)
  const eye = state.position
  eye.x += ship.position.x
  eye.y += ship.position.y
  eye.z += ship.position.z
  return { voyage, eye, fork }
}

// SHA-256 over the complete ordered, projected records at 725f63f7.
const opening = '34ae5336d8efb1ed6ef14f3ba1a18ca66dc5da4397847178096c2a9b4c957099'
const digest = (field: unknown) => createHash('sha256').update(JSON.stringify(field)).digest('hex')

it('retains primary evidence without pinning the other catalogue rows or a disposed image', async () => {
  class CatalogueImage extends Blob {}
  // WeakRef targets live through the current job. V8 can also keep a row
  // alive briefly during compilation, especially when tests run out of order.
  async function settle(done: (images: number) => boolean) {
    let images = -1
    for (let turn = 0; turn < 5; turn++) {
      await setImmediate()
      images = queryObjects(CatalogueImage, { format: 'count' })
      if (done(images)) break
    }
    return images
  }
  vi.stubGlobal('Blob', CatalogueImage)
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
  const rows = new Map<string, WeakRef<Star>>()
  const pool: CellJobs = {
    ...jobs,
    async [localSky](sun) {
      const table = await decodeCatalogue(Uint8Array.from(bytes).buffer, sun)
      for (const id of ['hyg/16496', 'hyg/71456']) rows.set(id, new WeakRef(table.byId(id)!))
      return table
    },
  }
  const { voyage, eye } = await open(pool)
  try {
    const field = await voyage.sample(eye, 'sun')
    vi.advanceTimersByTime(5 * 60_000)
    expect(await settle(() => !rows.get('hyg/71456')!.deref())).toBe(1)
    expect(rows.get('hyg/16496')!.deref()).toBeDefined()
    expect(rows.get('hyg/71456')!.deref()).toBeUndefined()
    expect(await voyage.sample(eye, 'sun')).toBe(field)
  } finally {
    voyage.dispose()
  }
  expect(await settle((images) => images === 0)).toBe(0)
  expect(voyage.stats().disposed).toBe(true)
}, 20_000)

it('reopens a retired catalogue from one private handover and shares concurrent reads', async () => {
  const data = Uint8Array.from(bytes)
  const sun = solarSystem().star
  const held = vi.fn(() => decodeCatalogue(data.buffer, sun))
  const fetch = vi.fn(() => Promise.reject(Error('No second transfer')))
  vi.stubGlobal('fetch', fetch)
  const cells = createCells(createRandom(1), { ...jobs, [localSky]: held }, sun)
  try {
    const first = await cells.observations()
    data.fill(0)
    expect(cells.trim()).toBe(true)
    expect(cells.stats().catalogue).toBe(false)
    const next = cells.observations()
    const lookup = cells.byId('hyg/16496')
    expect(cells.trim()).toBe(false)
    const restored = await next
    expect(restored).not.toBe(first)
    expect(digest(restored)).toBe(digest(first))
    expect(await lookup).toBe(restored.find((star) => star.id === 'hyg/16496'))
    expect(cells.trim()).toBe(true)
    vi.spyOn(Blob.prototype, 'stream').mockImplementationOnce(() => {
      throw Error('Interrupted decode')
    })
    await expect(cells.observations()).rejects.toThrow('Interrupted decode')
    expect(digest(await cells.observations())).toBe(digest(first))
    expect(cells.trim()).toBe(true)
    const last = cells.observations()
    cells.dispose()
    await expect(last).rejects.toMatchObject({ name: 'AbortError' })
    expect(cells.stats().catalogue).toBe(false)
    expect(held).toHaveBeenCalledOnce()
    expect(fetch).not.toHaveBeenCalled()
  } finally {
    cells.dispose()
  }
})

it('retires idle lookup data without losing the flight sky, navigation or authenticated rows', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
  const { voyage, eye } = await open()
  const fetch = vi.spyOn(globalThis, 'fetch')
  const idle = 5 * 60_000
  try {
    const first = await voyage.sample(eye, 'sun')
    const destination = await voyage.resolve('hyg/16496')
    expect(destination?.available).toBe(true)
    const star = first.find((row) => row.id === destination!.star.id)!
    const binary = first.find((row) => row.id === 'hyg/71456')!
    const original = voyage.system(star)
    expect(binary.name).toBe('Rigil Kentaurus')
    expect(() => voyage.system(binary)).toThrow(RangeError)
    expect(voyage.stats()).toMatchObject({ depthCells: 1611, cached: 128, cacheTrims: 0 })
    vi.advanceTimersByTime(idle - 1)
    expect(await voyage.resolve(star.id)).toEqual(destination)
    vi.advanceTimersByTime(idle - 1)
    expect(voyage.stats().cacheTrims).toBe(0)
    vi.advanceTimersByTime(1)
    expect(voyage.stats()).toMatchObject({
      cacheTrims: 1,
      cached: 0,
      catalogue: false,
      depthCells: 0,
      depthStars: 0,
      selected: first.length,
    })
    expect(await voyage.sample(eye, 'sun')).toBe(first)
    expect(voyage.system(star)).toEqual(original)
    expect(() => voyage.system(binary)).toThrow(RangeError)
    expect(() => voyage.system({ ...star })).toThrow(RangeError)
    expect(voyage.stats().catalogue).toBe(false)
    expect(await voyage.resolve(star.id)).toEqual(destination)
    expect(voyage.stats().catalogue).toBe(true)
    const drift = await voyage.sample({ ...eye, x: eye.x + 0.006 * sideMetres }, 'sun')
    expect(digest(drift)).toBe('37c058e7376ba2e538bd063f5b3b5b4941dbdefb0cd66a3432cb8bb1275b8bb7')
    expect(voyage.stats()).toMatchObject({ depthHits: 0, depthCells: 1611 })
    expect(digest(await voyage.sample(eye, 'sun'))).toBe(opening)
    expect(fetch).toHaveBeenCalledOnce()
    vi.advanceTimersByTime(idle)
    expect(voyage.stats().cacheTrims).toBe(2)
    await voyage.resolve(star.id)
    expect(vi.getTimerCount()).toBe(1)
  } finally {
    voyage.dispose()
  }
  expect(vi.getTimerCount()).toBe(0)
})

it('preserves the exact flight sample at Sol and across signed block and catalogue boundaries', async () => {
  const { voyage, eye, fork } = await open()
  const sample = (point: Vec3) => voyage.sample(point, 'sun')
  try {
    const first = await sample(eye)
    expect(digest(first)).toBe(opening)
    expect(voyage.stats()).toMatchObject({
      submitted: 1404,
      packets: 713,
      packetCells: 1404,
      depthCells: 1611,
      selected: 7152,
      pending: 0,
    })
    expect(fork.mock.calls.length).toBeLessThan(4941)
    expect(await sample(eye)).toBe(first)
    const draws = fork.mock.calls.length
    const drift = await sample({ ...eye, x: eye.x + 0.006 * sideMetres })
    expect(fork.mock.calls).toHaveLength(draws)
    expect(voyage.stats()).toMatchObject({ depthHits: 1611, submitted: 1404 })
    // Same plan, different eye. Check the complete re-ranked v1 records.
    expect(digest(drift)).toBe('37c058e7376ba2e538bd063f5b3b5b4941dbdefb0cd66a3432cb8bb1275b8bb7')
    const edge = await sample({ x: -9.5 * sideMetres, y: sideMetres / 2, z: -sideMetres / 2 })
    expect(digest(edge)).toBe('803a5e3804ea6512b476727dc27d86cd15c1dff258013ee06af81e14d484be94')
    await sample({ x: 32767.25 * sideMetres, y: -32768 * sideMetres, z: 0 })
    expect(voyage.stats().depthCells).toBe(896)
    expect(digest(await sample(eye))).toBe(opening)
  } finally {
    voyage.dispose()
  }
})

it('bounds plan reuse at stencil crossings and cumulative motion through the star cutoff', async () => {
  const signal = new AbortController().signal
  const rng = createRandom(17)
  const draws = vi.spyOn(rng, 'fork')
  const star = solarSystem().star
  // Synthetic dense groups force the four-cell cutoff before the plan ends.
  const read = (x: number, y: number, z: number) =>
    Array<typeof star>(120).fill({ ...star, id: 'gen/1/' + [x, y, z].join(',') + '/0' })
  const depth = skyDepth(rng, read)
  const point = (x: number) => ({ x: x * sideMetres, y: 0, z: 0 })
  async function collect(field: typeof depth, eye: Vec3) {
    const ids: string[] = []
    const commit = await field.extend(eye, signal, (row) => ids.push(row.id))
    commit()
    expect(field.stats().depthStars).toBeGreaterThanOrEqual(24_576)
    return digest(ids)
  }
  try {
    for (const [x, reuse] of [
      [24.00001, false],
      [24.00002, true],
      [23.99999, false], // crossed the local stencil
      [23.99399, true],
      [23.98799, false], // movement since the full plan exceeds its margin
    ] as const) {
      const prior = draws.mock.calls.length
      const eye = point(x)
      const fresh = skyDepth(createRandom(17), read)
      const actual = await collect(depth, eye)
      expect(draws.mock.calls.length === prior).toBe(reuse)
      expect(actual).toBe(await collect(fresh, eye))
      fresh.dispose()
    }
    const before = depth.stats()
    const cancel = new AbortController()
    await expect(
      depth.extend(point(23.98799), cancel.signal, () => {
        if (!cancel.signal.aborted) cancel.abort()
      }),
    ).rejects.toMatchObject({ name: 'AbortError' })
    expect(depth.stats()).toEqual(before)
  } finally {
    depth.dispose()
  }
})

it('matches the complete nearest and brightest halves in order at the bulge', async () => {
  const { voyage } = await open()
  try {
    const eye = { x: -147 * sideMetres, y: -2658 * sideMetres, z: -259 * sideMetres }
    const field = await voyage.sample(eye, 'sun')
    expect(field).toHaveLength(16_384)
    expect(voyage.stats().candidates).toBeGreaterThan(40_000)
    expect(digest(field)).toBe('73705d4023dad39caf09dec4cae9d7c49ba9cab3a4705ff44f91e1bbf8321f16')
  } finally {
    voyage.dispose()
  }
})

function barrier() {
  let resolve!: () => void
  const promise = new Promise<void>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

it('withdraws four stalled sky reads and ignores late replies through retry and teardown', async () => {
  const waiting = barrier()
  const late = barrier()
  const signals: AbortSignal[] = []
  let cells = 0
  const { voyage, eye } = await open({
    ...jobs,
    async submit(job, signal) {
      if (cells < 4) {
        cells += job.key.startsWith('sky/1/') ? job.params.length / 4 : 1
        signals.push(signal!)
        if (cells >= 4) waiting.resolve()
        await late.promise
      }
      return starsJob(job)
    },
  })
  const controller = new AbortController()
  try {
    const pending = voyage.sample(eye, 'sun', controller.signal)
    await waiting.promise
    expect(cells).toBe(4)
    expect(voyage.stats().pending).toBe(4)
    expect(signals.length).toBeGreaterThan(0)
    controller.abort()
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    expect(signals.every((s) => s.aborted)).toBe(true)
    expect(voyage.stats()).toMatchObject({ pending: 0, abandoned: 4, depthCells: 0, selected: 0 })
    const first = await voyage.sample(eye, 'sun')
    expect(digest(first)).toBe(opening)
    late.resolve()
    expect(await voyage.sample(eye, 'sun')).toBe(first)
  } finally {
    late.resolve()
    voyage.dispose()
  }
  expect(voyage.stats()).toMatchObject({ disposed: true, depthCells: 0, cached: 0, pending: 0 })
})
