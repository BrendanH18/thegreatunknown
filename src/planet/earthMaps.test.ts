import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import {
  DataTexture,
  GLSLNodeBuilder,
  LinearFilter,
  LinearMipmapLinearFilter,
  type Mesh,
  PerspectiveCamera,
  RedFormat,
  RepeatWrapping,
  Scene,
  SRGBColorSpace,
  TextureLoader,
  Vector3,
  WebGPURenderer,
  WGSLNodeBuilder,
  type Texture,
} from 'three/webgpu'
import type { Body, JobPool, Random, Settings, EarthMaps } from '../core/contracts'
import { sampled } from '../render/admission'
import { createWorldFactory } from './index'

const factory = createWorldFactory({} as JobPool, {} as Random)
const earth = { id: 'earth', radius: 6371000, color: 0x194666 } as Body
const low = { preset: 'low' } as Settings
const high = { preset: 'high' } as Settings

function texture(width: number, red = false) {
  const map = new DataTexture(null, width, width / 2, red ? RedFormat : undefined)
  map.magFilter = LinearFilter
  map.minFilter = LinearMipmapLinearFilter
  map.wrapS = RepeatWrapping
  map.generateMipmaps = true
  map.mipmapsAutoUpdate = false
  map.source.dataReady = false
  map.needsUpdate = true
  vi.spyOn(map, 'dispose')
  return map
}
function set(width = 4096, cloud = texture(2048)) {
  const day = texture(width)
  day.colorSpace = SRGBColorSpace
  return { day, lights: texture(width, true), cloud }
}
function pending() {
  let resolve!: (maps: EarthMaps<Texture>) => void, reject!: () => void
  const promise = new Promise<EarthMaps<Texture>>((yes, no) => {
    resolve = yes
    reject = no
  })
  return { promise, resolve, reject }
}

beforeEach(() => {
  vi.spyOn(TextureLoader.prototype, 'loadAsync').mockRejectedValue(new Error('legacy'))
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('legacy')))
})
afterEach(() => {
  try {
    expect(TextureLoader.prototype.loadAsync).not.toHaveBeenCalled()
    expect(fetch).not.toHaveBeenCalled()
  } finally {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})

test('only an explicit mip-tail lease admits the small globe and all three matching tails', async () => {
  const tails = set(1024, texture(512))
  const maps = Promise.resolve(tails)
  const distant = factory(earth, low, maps, 'mip-tail')
  const implicit = factory(earth, low, maps)
  const mixed = factory(earth, low, Promise.resolve(set(1024)), 'mip-tail')
  await Promise.resolve()
  await Promise.resolve()
  expect(distant.stats()).toMatchObject({
    status: 'ready',
    segments: 128,
    maps: 3,
    reservedMaps: 0,
    opticalTables: false,
  })
  expect(implicit.stats().status).toBe('failed')
  expect(mixed.stats().status).toBe('failed')
  expect(() => factory(earth, low, undefined, 'mip-tail')).toThrow(RangeError)
  expect(() => factory(earth, high, maps, 'mip-tail')).toThrow(RangeError)
  for (const globe of [distant, implicit, mixed]) globe.dispose()
  for (const map of Object.values(tails)) expect(map.dispose).not.toHaveBeenCalled()
})

test('one atomic material change after a delayed owner transfer', async () => {
  const request = pending()
  const world = factory(earth, low, request.promise)
  const globe = world.root.children[0] as Mesh
  if (Array.isArray(globe.material)) throw new Error('Expected a single globe material')
  const plain = globe.material
  const release = vi.spyOn(plain, 'dispose')
  world.update(new Vector3(0, 0, earth.radius + 400000), new Vector3(1, 0, 0), 0)
  await Promise.resolve()
  expect(world.stats()).toMatchObject({ status: 'loading', maps: 0, segments: 256 })
  expect(globe.material).toBe(plain)
  expect(release).not.toHaveBeenCalled()
  const maps = set()
  for (const map of Object.values(maps)) Object.freeze(map)
  request.resolve(maps)
  await request.promise
  expect(world.stats()).toMatchObject({ status: 'ready', maps: 3 })
  expect(globe.material).not.toBe(plain)
  expect(release).toHaveBeenCalledOnce()
  const borrowed = new Set<Texture>(Object.values(maps))
  const reserved = sampled(globe.material).filter((map) => !borrowed.has(map))
  expect(reserved).toHaveLength(3)
  expect(world.stats()).toMatchObject({ reservedMaps: 3, opticalTables: true })
  // Both shells now integrate two altitude ranges. They must share
  // exactly the two optical tables and retain a single cloud packet.
  const air = world.root.children[1] as Mesh
  if (Array.isArray(air.material)) throw new Error('Expected a single limb material')
  const atmosphere = sampled(air.material)
  expect(atmosphere).toHaveLength(2)
  for (const table of atmosphere) expect(reserved).toContain(table)
  expect(reserved.filter((table) => !atmosphere.includes(table))).toMatchObject([
    { image: { width: 256, height: 256 } },
  ])
  for (const map of reserved) {
    expect(map.source.dataReady).toBe(false)
    expect(map).toMatchObject({ image: { data: null } })
    vi.spyOn(map, 'dispose')
  }
  const remove = vi.spyOn(globe.material, 'dispose')
  world.dispose()
  world.dispose()
  expect(remove).toHaveBeenCalledOnce()
  expect(world.root.children).toHaveLength(0)
  expect(world.stats()).toMatchObject({ status: 'disposed', maps: 0 })
  for (const map of reserved) expect(map.dispose).toHaveBeenCalledOnce()
  for (const map of Object.values(maps)) expect(map.dispose).not.toHaveBeenCalled()
})

test.each([true, false])(
  'keeps geography derivatives outside the night and shadow branches (forceWebGL=%s)',
  async (forceWebGL) => {
    const maps = set()
    const world = factory(earth, low, Promise.resolve(maps))
    await Promise.resolve()
    const globe = world.root.children[0] as Mesh
    if (Array.isArray(globe.material)) throw Error('Expected a single globe material')
    // Admission walks the graph before shader generation, including reads
    // that happen to be inactive at the first camera or lighting angle.
    const textures = sampled(globe.material)
    expect(textures).toHaveLength(6)
    for (const map of Object.values(maps)) expect(textures).toContain(map)

    // Generate source offline. No device features or shared bind group
    // cache are needed. r187 omits the build outputs from its declarations.
    const renderer = new WebGPURenderer({
      canvas: { width: 960, height: 600 } as HTMLCanvasElement,
      forceWebGL,
      logarithmicDepthBuffer: true,
    })
    Object.assign(renderer, { _bindings: undefined, hasFeature: () => false })
    const Builder = forceWebGL ? GLSLNodeBuilder : WGSLNodeBuilder
    const builder = new Builder(globe, renderer) as InstanceType<typeof Builder> & {
      scene: Scene
      build(): void
      fragmentShader: string
    }
    builder.scene = new Scene()
    builder.camera = new PerspectiveCamera()
    builder.build()

    // Day and night share one projection. The advected clouds and their
    // shadows each use another. Compute these derivatives on full quads
    // and use explicit levels even for the conditional night/solar reads.
    const derivatives = []
    const bindings = new Set<string>()
    let depth = 0
    const tokens = /[{}]|(?:dF|dp)d[xy]\s*\(|texture(\w*)\s*\(\s*(\w+)/g
    for (const [token, operation, binding] of builder.fragmentShader.matchAll(tokens)) {
      if (token === '{') depth++
      else if (token === '}') depth--
      else if (binding) {
        expect(operation).toBe(forceWebGL ? 'Lod' : 'SampleLevel')
        bindings.add(binding)
      } else derivatives.push(depth)
    }
    expect(derivatives).toEqual([1, 1, 1, 1, 1, 1])
    expect(bindings.size).toBe(textures.length)
    world.dispose()
  },
)

test('rejection and invalid sets leave the fallback intact without a second request', async () => {
  const maps = set()
  const flipped = set()
  flipped.cloud.flipY = true
  const badSampler = set()
  badSampler.day.anisotropy = 4
  const incomplete = set()
  incomplete.lights.generateMipmaps = false
  const nonlinear = set()
  nonlinear.lights.colorSpace = SRGBColorSpace
  for (const result of [
    undefined,
    set(8192),
    flipped,
    badSampler,
    incomplete,
    nonlinear,
    { ...maps, lights: maps.day },
    { ...maps, cloud: null } as unknown as EarthMaps<Texture>,
  ]) {
    const request = pending()
    const world = factory(earth, low, request.promise)
    const globe = world.root.children[0] as Mesh
    const plain = globe.material
    if (result) request.resolve(result)
    else request.reject()
    await request.promise.catch(() => {})
    expect(world.stats()).toMatchObject({ status: 'failed', maps: 0 })
    expect(globe.material).toBe(plain)
    expect(world.root.children).toHaveLength(2)
    world.dispose()
    if (result)
      for (const map of Object.values(result)) if (map) expect(map.dispose).not.toHaveBeenCalled()
  }
})

test('retired visuals ignore late success, synchronous settlement and rejection', async () => {
  const late = set()
  const access = vi.spyOn(late.day, 'width', 'get')
  for (const when of ['early', 'late', 'error']) {
    const request = pending()
    const world = factory(earth, low, request.promise)
    if (when === 'early') request.resolve(late)
    world.dispose()
    if (when === 'error') request.reject()
    else request.resolve(late)
    await Promise.resolve()
    await Promise.resolve()
    expect(world.stats()).toMatchObject({ status: 'disposed', maps: 0 })
    expect(world.root.children).toHaveLength(0)
  }
  expect(access).not.toHaveBeenCalled()
  for (const map of Object.values(late)) expect(map.dispose).not.toHaveBeenCalled()
})

test('quality reversals and repeat visits share a cloud lease without freeing it', async () => {
  const compact = set()
  const full = set(8192, compact.cloud)
  full.day.anisotropy = 4
  const first = factory(earth, low, Promise.resolve(compact))
  const promoted = factory(earth, high, Promise.resolve(full))
  const again = factory(earth, { ...low, preset: 'medium' }, Promise.resolve(compact))
  await Promise.resolve()
  for (const world of [promoted, first, again]) {
    expect(world.stats()).toMatchObject({ status: 'ready', maps: 3 })
    world.dispose()
    for (const map of [...Object.values(compact), ...Object.values(full)]) {
      expect(map.dispose).not.toHaveBeenCalled()
      expect(map.version).toBe(1)
    }
  }
  expect(full.day.anisotropy).toBe(4)
  expect(compact.cloud.anisotropy).toBe(1)
})
