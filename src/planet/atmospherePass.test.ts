import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RedFormat,
  RepeatWrapping,
  SRGBColorSpace,
  Vector3,
  Scene,
  RenderTarget,
  HalfFloatType,
  PerspectiveCamera,
} from 'three/webgpu'
import { expect, test, vi } from 'vitest'
import { createAtmospherePass } from './atmospherePass'
import { solarSystem } from '../universe/sol'
import { createSunset, type SunsetMaps } from './sunset'
import { sunsetMaterial } from '../../shaders/planet/sunset'

vi.mock('../../shaders/planet/sunset', async (load) => {
  const real = await load<{ sunsetMaterial: typeof sunsetMaterial }>()
  const build: typeof sunsetMaterial = (...args) => {
    const u = real.sunsetMaterial(...args)
    return u.composite ? { ...u, composite: vi.fn(u.composite) } : u
  }
  return { ...real, sunsetMaterial: vi.fn(build) }
})

const body = solarSystem().bodies.find((b) => b.id === 'earth')!
function map(width: number, red = false) {
  const t = new DataTexture(null, width, width / 2, red ? RedFormat : undefined)
  t.magFilter = LinearFilter
  t.minFilter = LinearMipmapLinearFilter
  t.wrapS = RepeatWrapping
  t.generateMipmaps = true
  return t
}
function setup(sky = new RenderTarget(512, 256, { type: HalfFloatType, depthBuffer: false })) {
  const day = map(4096)
  day.colorSpace = SRGBColorSpace
  const maps = { day, lights: map(4096, true), cloud: map(2048) }
  const coast = { bits: new DataTexture(null, 1024, 4096), area: map(2048) }
  const tables = { direct: map(192), diffuse: map(64) }
  const life = new AbortController()
  let resolve!: (maps: SunsetMaps['earth']) => void, reject!: (error: Error) => void
  const promise = new Promise<SunsetMaps['earth']>((yes, no) => {
    resolve = yes
    reject = no
  })
  const delivery = { resolve, reject, promise }
  const inputs = {
    earth: delivery.promise,
    coast: Promise.resolve(coast),
    tables: Promise.resolve(tables),
  }

  const pass = createAtmospherePass(body, 4096, inputs, life.signal, sky)
  const camera = new PerspectiveCamera(42, 2, 0.02, 1e10)
  const source = { id: 'sun', position: new Vector3(), velocity: new Vector3(), parent: null }
  const primary = {
    ...source,
    id: 'earth',
    position: new Vector3(149597870700, 0, 0),
    parent: source,
  }
  const observer = {
    ...source,
    id: 'observer',
    position: new Vector3(0, 0, body.radius + 3),
    parent: primary,
  }
  const frame = { camera, source, primary, observer, time: 0, pixelHeight: 256, allowance: 0 }
  const renderer = {
    getRenderTarget: () => null,
    setRenderTarget: vi.fn(),
    render: vi.fn(),
    logarithmicDepthBuffer: true,
    reversedDepthBuffer: false,
    autoClear: true,
    autoClearDepth: true,
    autoClearColor: true,
  }
  return { sky, inputs, pass, life, renderer, frame, maps, delivery }
}

test('admission requires a linear single-sample target and a complete generation', async () => {
  const { pass, sky, inputs, delivery, life, renderer, frame, maps } = setup()
  for (const options of [
    { depthBuffer: false },
    { type: HalfFloatType },
    { depthBuffer: false, type: HalfFloatType, samples: 4 },
  ]) {
    const invalid = new RenderTarget(512, 256, options)
    expect(() => createAtmospherePass(body, 4096, inputs, life.signal, invalid)).toThrow(/RGBA16F/)
    invalid.dispose()
  }
  expect(() => pass.prepare(renderer, new Scene(), frame)).toThrow(/unavailable/)
  delivery.resolve(maps)
  await pass.ready
  const root = pass.root!
  expect(root.visible).toBe(false)
  const far = new Scene()
  const release = vi.spyOn(maps.day, 'dispose')
  pass.prepare(renderer, far, frame)
  expect(renderer.setRenderTarget.mock.calls).toEqual([[sky], [null]])
  expect(renderer.render).toHaveBeenCalledWith(far, frame.camera)
  expect(pass.stats()).toMatchObject({
    draws: 1,
    targetBytes: 512 * 256 * 8,
    view: { visible: true },
  })
  const material = vi.spyOn(root.material, 'dispose')
  far.add(root)
  sky.setSize(256, 256)
  expect(pass.root).toBeUndefined()
  expect(far.children).toHaveLength(0)
  life.abort()
  pass.dispose()
  expect(material).toHaveBeenCalledOnce()
  expect(release).not.toHaveBeenCalled()
})

test('stale and failed sky draws cannot appear on the new camera', async () => {
  const { pass, renderer, frame, delivery, maps } = setup()
  const far = new Scene()
  delivery.resolve(maps)
  await pass.ready
  pass.prepare(renderer, far, frame)
  for (const key of ['reversedDepthBuffer', 'autoClear', 'logarithmicDepthBuffer'] as const) {
    renderer[key] = !renderer[key]
    expect(() => pass.prepare(renderer, far, frame)).toThrow(/viewport/)
    renderer[key] = !renderer[key]
  }
  expect(() => pass.prepare({ ...renderer }, far, frame)).toThrow(/viewport/)
  expect(() => pass.prepare(renderer, far, { ...frame, pixelHeight: 255 })).toThrow(/viewport/)
  expect(pass.root!.visible).toBe(false)
  renderer.render.mockImplementationOnce(() => {
    throw Error('GPU interrupted')
  })
  expect(() => pass.prepare(renderer, far, frame)).toThrow('GPU interrupted')
  expect(renderer.setRenderTarget).toHaveBeenLastCalledWith(null)
  expect(pass.root!.visible).toBe(false)
  renderer.render.mockImplementationOnce(pass.dispose)
  expect(() => pass.prepare(renderer, far, frame)).toThrow(/Retired/)
  expect(pass.root).toBeUndefined()
  expect(pass.stats().draws).toBe(1)
})

test('abort while a newer generation owns the scene never releases borrowed targets', async () => {
  const old = setup(),
    next = setup(old.sky)
  const release = vi.spyOn(old.sky, 'dispose')
  const scene = new Scene()
  next.delivery.resolve(next.maps)
  await next.pass.ready
  const root = next.pass.root!
  scene.add(root)
  old.life.abort()
  await expect(old.pass.ready).rejects.toMatchObject({ name: 'AbortError' })
  old.delivery.resolve(old.maps)
  await old.delivery.promise
  expect(old.pass.root).toBeUndefined()
  expect(next.pass.root).toBe(root)
  expect(root.parent).toBe(scene)
  next.pass.prepare(next.renderer, new Scene(), next.frame)
  expect(root.visible).toBe(true)
  next.life.abort()
  expect(next.pass.root).toBeUndefined()
  expect(release).not.toHaveBeenCalled()
})

// The opt-in is read once. Neither mutable caller settings nor replacement
// of a concurrent generation may change the active graph mid-frame.
test('integrated sky binding is generation-local and defaults remain independent', async () => {
  const { life, inputs, sky, maps, frame, renderer, delivery, pass } = setup()
  const options = { cloudDepth: true }
  const linked = createAtmospherePass(body, 4096, inputs, life.signal, sky, options)
  const graph = vi.fn<NonNullable<Parameters<typeof createSunset>[4]>>()
  const active = createSunset(body, 4096, inputs, life.signal, graph, options)
  options.cloudDepth = false
  const original = createSunset(body, 4096, inputs, life.signal, graph)
  delivery.resolve(maps)
  await Promise.all([linked.ready, active.ready, original.ready, pass.ready])
  expect(graph).toHaveBeenCalledTimes(2)
  const integrated = graph.mock.calls.find(
    ([u]) => u.material === active.current()?.root.material,
  )![0]
  const shell = graph.mock.calls.find(([u]) => u.material === original.current()?.root.material)![0]
  expect(integrated.composite).toBeTypeOf('function')
  expect(shell.composite).toBeUndefined()
  const built = vi.mocked(sunsetMaterial).mock.results.map((r) => r.value)
  const shader = built.find((u) => u.material === linked.root!.material)!
  expect(shader.composite).toHaveBeenCalledExactlyOnceWith(sky.texture)
  expect(built.find((u) => u.material === pass.root!.material)!.composite).toBeUndefined()
  active.current()!.clearAir(true)
  expect(integrated.clouds.value).toBe(0)
  expect(shell.clouds.value).toBe(1)
  const far = new Scene()
  pass.prepare(renderer, far, frame)
  linked.prepare(renderer, far, frame)
  const dispose = vi.spyOn(linked.root!.material, 'dispose')
  const release = vi.spyOn(sky, 'dispose')
  pass.dispose()
  expect(linked.root?.visible).toBe(true)
  life.abort()
  expect(dispose).toHaveBeenCalledOnce()
  expect(release).not.toHaveBeenCalled()
  expect(linked.root).toBeUndefined()
  expect(active.current()).toBeUndefined()
  expect(original.current()).toBeUndefined()
  sky.dispose()
})
