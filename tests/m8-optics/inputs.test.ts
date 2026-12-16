import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { DataTexture, type WebGPURenderer } from 'three/webgpu'
import { afterEach, expect, test, vi } from 'vitest'
import { createRandom } from '../../src/core/random'
import { targets } from '../../src/observatory/contracts'
import { lensSky } from '../../src/planet/lensSky'
import { createTelescope } from '../../src/render/telescope'
import { transfer } from '../../src/universe/deflection'
import { starsJob } from '../../src/universe/stars.worker'
import { createVoyage } from '../../src/universe/voyage'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function digest(texture: DataTexture) {
  return createHash('sha256').update(texture.image.data!).digest('hex')
}

test('release station retains every input texture and retires each exactly once', async () => {
  const life = new AbortController()
  const { id, seed } = targets[0]
  const catalogue = readFileSync('public/catalogue/hyg-4.4.bin')
  vi.stubGlobal('fetch', async () => new Response(new Uint8Array(catalogue)))
  const voyage = await createVoyage(
    'sandbox',
    seed,
    createRandom(seed),
    { submit: async (job) => starsJob(job), stats: () => ({}), dispose() {} },
    life.signal,
  )
  const spectrum = new Float32Array(new Uint8Array(readFileSync('public/lens.bin')).buffer)
  const renderer = { backend: {} } as WebGPURenderer
  const retired = vi.spyOn(DataTexture.prototype, 'dispose')
  try {
    const telescope = createTelescope(
      renderer,
      voyage,
      seed,
      transfer(),
      { x: 0, y: 0, z: 1 },
      life.signal,
      spectrum,
    )
    const { source } = await telescope.prepare(id, 0, 'compact')
    expect(source).toMatchObject({
      rows: 8281,
      catalogue: 3224,
      flux: 0.004131273975047851,
      storedFlux: 0.004129638035921038,
      underflow: 257822,
      decoded: 4194304,
      bytes: 5592408,
    })
    expect(retired).not.toHaveBeenCalled()
    life.abort()
    telescope.dispose()
    expect(telescope.stats()).toMatchObject({ disposed: true, pending: false, bytes: 0 })
    expect(retired).toHaveBeenCalledTimes(4)
    // SHA-256 of every texel on 2757a719, including alpha and half-float rounding.
    const hashes = Object.fromEntries(
      retired.mock.contexts.map((texture) => {
        if (!(texture instanceof DataTexture)) throw Error('Unexpected texture owner')
        return [texture.image.width + 'x' + texture.image.height, digest(texture)]
      }),
    )
    expect(hashes).toEqual({
      '512x128': 'b131eac9d7416923213a134af4f363eb7301d8d694883d479741e7e05d30bbc7',
      '512x512': 'f0086e49e92af1dd972998f75c5575d3d37650e7b25f0ca75f546b462b637992',
      '2048x258': '2f1cf0d4d407360a6c8bd87a7e74a248ef3864650ee25777967d37cc93abe0d6',
      '1024x512': '36ad5a58ae40960a2bf1c34e1411e28e3bb171a1ff259692b331858941ff4599',
    })
  } finally {
    life.abort()
    voyage.dispose()
  }
})

test.each([
  ['compact', 'b20fcf1ae8e5d350497ff4343835a0d6e56f280945096228399c9cf1369a5b80'],
  ['detail', '1e0a327a74e3af0e6103e6032d712db81b6daed77b95b3d31607f4eef5a5d1f2'],
] as const)('polar caps, seam and overlapping stars at %s', async (tier, expected) => {
  const eye = { x: 0, y: 0, z: 0 }
  const pc = 3.085677581491367e16
  const directions = [
    [0, 0, 9],
    [-10, 0, 0],
    [0.02, 0.01, -10],
    [-10, 0.001, 0.002],
    [0, 0, -10],
    [1, 3, 4],
  ] as const
  const stars = directions.map(([x, y, z], i) => ({
    id: 'hyg/' + i,
    name: 'test',
    position: { x: x * pc, y: y * pc, z: z * pc },
    spectralClass: 'G',
    temperature: 3000 + i * 1500,
    absoluteMagnitude: i,
    mass: 2e30,
  }))
  const { texture, proof } = await lensSky(stars, eye, '', tier, new AbortController().signal)
  try {
    expect(digest(texture)).toBe(expected)
    expect(proof.scratch).toBe(12 * proof.width * (proof.height + 9))
    expect(proof.scratch).toBeLessThan(16 * proof.width * proof.height)
  } finally {
    texture.dispose()
  }
})

test('cancellation during half conversion prevents publishing the texture', async () => {
  const owner = new AbortController()
  vi.spyOn(performance, 'now').mockReturnValueOnce(0).mockReturnValueOnce(0).mockReturnValue(7)
  const result = lensSky([], { x: 0, y: 0, z: 0 }, '', 'compact', owner.signal)
  owner.abort()
  await expect(result).rejects.toMatchObject({ name: 'AbortError' })
})
