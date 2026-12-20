import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { DataTexture, type WebGPURenderer } from 'three/webgpu'
import { afterEach, expect, test, vi } from 'vitest'
import type { Job } from '../../src/core/contracts'
import { createRandom } from '../../src/core/random'
import { targets, type ObservationContext } from '../../src/observatory/contracts'
import { prepare } from '../../src/observatory/hole'
import { stationSky, type StationSky } from '../../src/observatory/stationSky'
import { transfer } from '../../src/universe/deflection'
import { createObservationIndex } from '../../src/universe/observationIndex'
import { starsJob } from '../../src/universe/stars.worker'
import { createVoyage } from '../../src/universe/voyage'

const target = targets[0]
const catalogue = '/catalogue/hyg-4.4.bin'
const assets = new Map<string, Uint8Array>([
  [catalogue, readFileSync('public' + catalogue)],
  ['/lens.bin', readFileSync('public/lens.bin')],
  ['/v1.r32f', new Uint8Array(transfer().buffer)],
])

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

async function select(life: AbortController) {
  const { signal } = life
  const jobs = { submit: async (job: Job) => starsJob(job), stats: () => ({}), dispose() {} }
  const voyage = await createVoyage('sandbox', 0, createRandom(0), jobs, signal)
  const index = createObservationIndex(voyage, 0, signal)
  const page = await index.page({ kind: 'exact', id: target.id }, null, signal)
  const proof = await index.select(page.rows[0]!, 0, signal)
  const sample = vi.fn(voyage.sample)
  const catalogue = vi.fn(voyage.catalogue)
  const context: ObservationContext = {
    target,
    proof,
    voyage: { ...voyage, sample, catalogue },
    signal,
    renderer: { backend: {} } as WebGPURenderer,
    settings: { preset: 'high', palette: 'standard', reducedMotion: false },
    check() {
      signal.throwIfAborted()
      if (!index.isCurrent(proof)) throw Error('Expired proof')
    },
  }
  return { context, sample, catalogue }
}

test('new Sandbox visits produce the reference sky once and reauthenticate every input', async () => {
  const cache: StationSky = {}
  let corrupt = ''
  const fetch = vi.fn(async (url: string) => {
    const bytes = new Uint8Array(assets.get(url)!)
    if (corrupt === url) bytes[0] = bytes[0]! ^ 1
    return new Response(bytes)
  })
  vi.stubGlobal('fetch', fetch)
  const retired = vi.spyOn(DataTexture.prototype, 'dispose')
  for (const stage of ['cold', 'warm', catalogue, '/v1.r32f']) {
    const life = new AbortController()
    const { context, sample, catalogue: expand } = await select(life)
    const previous = cache.field
    corrupt = stage
    fetch.mockClear()
    retired.mockClear()
    try {
      const pending = prepare(context, cache)
      if (stage === catalogue) {
        await expect(pending).rejects.toThrow('Invalid HYG catalogue')
      } else {
        const open = await pending
        expect(cache.field).toBe(previous)
        if (stage === '/v1.r32f') await expect(open(context)).rejects.toThrow('Incorrect C1303')
        else {
          const instrument = await open(context)
          expect(instrument.caption).toContain('enhanced colour')
          instrument.dispose()
          const sky = retired.mock.contexts.find(
            (texture) => texture instanceof DataTexture && texture.image.width === 1024,
          ) as DataTexture
          expect(createHash('sha256').update(sky.image.data!).digest('hex')).toBe(
            '36ad5a58ae40960a2bf1c34e1411e28e3bb171a1ff259692b331858941ff4599',
          )
        }
      }
      expect(sample).toHaveBeenCalledTimes(stage === 'cold' ? 1 : 0)
      expect(expand).not.toHaveBeenCalled()
      expect(fetch.mock.calls.map(([url]) => url).sort()).toEqual([...assets.keys()].sort())
      if (previous) expect(cache.field).toBe(previous)
    } finally {
      life.abort()
    }
    expect(context.voyage.stats().disposed).toBe(true)
    expect(cache.field?.stars).toHaveLength(8281)
    expect(Object.isFrozen(cache.field!.stars)).toBe(true)
  }
})

test('a failed or cancelled catalogue check cannot reuse or replace the station field', async () => {
  const life = new AbortController()
  const { context, sample } = await select(life)
  const { voyage } = context
  const eye = { x: 1, y: 2, z: 3 }
  const field = { eye, stars: Object.freeze([]) }
  const cache = { field }
  try {
    vi.stubGlobal('fetch', async () => new Response(null, { status: 503 }))
    await expect(stationSky(cache, voyage, eye, life.signal)).rejects.toThrow(
      'HYG catalogue HTTP 503',
    )
    vi.stubGlobal('fetch', async () => {
      life.abort()
      return new Response(new Uint8Array(assets.get(catalogue)!))
    })
    await expect(stationSky(cache, voyage, eye, life.signal)).rejects.toMatchObject({
      name: 'AbortError',
    })
    expect(sample).not.toHaveBeenCalled()
    expect(cache.field).toBe(field)
  } finally {
    life.abort()
  }
})

test('reuse is exact, limited to the station and cannot publish after cancellation', async () => {
  const life = new AbortController()
  const { context, sample } = await select(life)
  const { voyage, signal } = context
  const cache: StationSky = {}
  const position = { x: 1, y: 2, z: 3 }
  sample.mockResolvedValue(Object.freeze([]))
  try {
    const first = await stationSky(cache, voyage, position, signal)
    await first.telescope.sample(position, target.id, signal)
    expect(sample).toHaveBeenCalledOnce()
    await first.telescope.sample(position, 'sun', signal)
    await first.telescope.sample({ ...position, z: 4 }, target.id, signal)
    expect(sample).toHaveBeenCalledTimes(3)
    first.publish()
    const previous = cache.field
    const second = await stationSky(cache, voyage, { ...position, x: 2 }, signal)
    expect(sample).toHaveBeenCalledTimes(4)
    await expect(
      stationSky(
        cache,
        { ...voyage, authority: { ...voyage.authority, seed: 1 } },
        position,
        signal,
      ),
    ).rejects.toThrow('v1 Sandbox')
    life.abort()
    expect(() => second.publish()).toThrow()
    await expect(first.telescope.sample(position, target.id)).rejects.toThrow()
    expect(cache.field).toBe(previous)
  } finally {
    life.abort()
  }
})
