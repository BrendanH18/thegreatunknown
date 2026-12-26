import { beforeEach, expect, test, vi } from 'vitest'
import type * as Three from 'three/webgpu'
import {
  ACESFilmicToneMapping,
  DataTexture,
  Group,
  Vector3,
  WebGPUCoordinateSystem,
  WebGPURenderer,
} from 'three/webgpu'
import { createRandom } from '../core'
import type { Star } from '../core/contracts'
import { au, sample } from './precision/route'
import { createRenderer } from './index'
import { sampled } from './admission'
import { createReservations } from './reservations'
import { limits } from './targets'

const mock = vi.hoisted(() => ({
  init: vi.fn().mockResolvedValue(undefined),
  stop: vi.fn(),
  dispose: vi.fn().mockResolvedValue(undefined),
  release: vi.fn(),
  render: vi.fn(),
  unconfigure: vi.fn(),
  maxSize: 0,
}))

vi.mock('three/webgpu', async (load) => {
  const three = await load<typeof Three>()
  return {
    ...three,
    WebGPURenderer: vi.fn(
      class {
        constructor(readonly options: { canvas: HTMLCanvasElement }) {}
        coordinateSystem = three.WebGPUCoordinateSystem
        shadowMap = { enabled: false }
        init = mock.init
        render = mock.render
        dispose = mock.dispose
        backend = {
          dispose: mock.release,
          device: { limits: { maxTextureDimension2D: mock.maxSize }, lost: new Promise(() => {}) },
        }
        xr = { enabled: false }
        setRenderTarget = vi.fn()
        _animation = { stop: mock.stop }
        setClearColor = vi.fn()
        getContext = () => ({ unconfigure: mock.unconfigure })
        setSize(width: number, height: number) {
          this.options.canvas.width = width
          this.options.canvas.height = height
        }
      },
    ),
  }
})

const canvas = () => ({ width: 300, height: 150 }) as HTMLCanvasElement

beforeEach(() => {
  vi.clearAllMocks()
  mock.maxSize = 0
})

test('fourth argument tracks batch identity, physical eye motion and retained sky storage', async () => {
  const { session, pose } = sample(400000)
  const [sun, earth] = session.flight.sources
  const flight = { ...session.flight, sources: [sun!, earth!] }
  const factory = () => ({
    root: new Group(),
    update: vi.fn(),
    dispose: vi.fn(),
    stats: () => ({}),
  })
  const draw = (renderer: Awaited<ReturnType<typeof createRenderer>>) =>
    renderer.draw({ ...session, flight }, pose, 0)
  const plain = await createRenderer(canvas(), factory)
  draw(plain)
  const baseline = plain.stats()
  expect(baseline).not.toHaveProperty('skyDraws')
  plain.dispose()

  let batch: readonly Star[] = []
  const feed = { random: createRandom(702), sample: vi.fn(() => batch) }
  const renderer = await createRenderer(canvas(), factory, undefined, feed)
  draw(renderer)
  const stats = renderer.stats()
  expect(stats).toMatchObject({
    skyStars: 0,
    skyDraws: 1,
    skySourceBytes: 524288,
    skyCpuBytes: 140 + 262144 + 589824 + 524288,
    geometryBytes: Number(baseline.geometryBytes) + 140,
    textureBytes: Number(baseline.textureBytes) + 262144 + 589824,
    frameUploadBytes: Number(baseline.frameUploadBytes) + Number(stats.skyUploadBytes),
  })
  const position = new Vector3()
    .copy(sun!.frame.position)
    .add(earth!.frame.position)
    .add(pose.position)
    .add(new Vector3(au, 0, -4 * au))
  batch = [
    {
      id: 'near',
      name: '',
      temperature: 6000,
      absoluteMagnitude: 1,
      position,
      mass: 1,
      spectralClass: '',
    },
  ]
  draw(renderer)
  expect(renderer.stats()).toMatchObject({ skyStars: 1, skyDraws: 2, frameUploadBytes: 589824 })
  const scene = mock.render.mock.calls.at(-2)![0] as Three.Scene
  const stars = scene.getObjectByName('stars') as Three.Mesh
  if (Array.isArray(stars.material)) throw Error('Expected single star material')
  const table = sampled(stars.material).find((map) => map.name === 'starRay')
  if (!(table instanceof DataTexture)) throw Error('Missing star ray table')
  const rays = table.image.data!
  expect(rays[0]! / -rays[2]!).toBeCloseTo(0.25, 5)
  draw(renderer)
  expect(renderer.stats()).toMatchObject({ skyUploadBytes: 0, frameUploadBytes: 0 })
  batch = batch.slice()
  draw(renderer)
  expect(renderer.stats()).toMatchObject({ skyUploadBytes: 524288, frameUploadBytes: 524288 })
  pose.position.x += 0.5 * au
  draw(renderer)
  expect(rays[0]! / -rays[2]!).toBeCloseTo(0.125, 5)
  expect(renderer.stats().skyUploadBytes).toBe(262144)
  renderer.draw({ ...session, flight: { ...flight, sources: [] } }, pose, 0)
  expect(renderer.stats()).toMatchObject({ skyDraws: 0, skyUploadBytes: 0 })
  batch = []
  draw(renderer)
  expect(renderer.stats()).toMatchObject({ skyStars: 0, skyDraws: 1, skyUploadBytes: 0 })
  renderer.dispose()
  draw(renderer)
  expect(feed.sample).toHaveBeenCalledTimes(6)
  expect(scene.children).toHaveLength(0)
  expect(renderer.stats()).toMatchObject({ resourceBytes: 0, skyCpuBytes: 0, skyDraws: 0 })
})

test('intersects exact GL colour and depth sample counts and all backing limits', () => {
  const gl = {
    MAX_TEXTURE_SIZE: 1,
    MAX_RENDERBUFFER_SIZE: 2,
    MAX_VIEWPORT_DIMS: 3,
    RGBA16F: 4,
    DEPTH_COMPONENT24: 5,
    R11F_G11F_B10F: 6,
    getParameter: (key: number) => [0, 8192, 4096, [3072, 2560]][key],
    getExtension: () => true,
    getInternalformatParameter: (_: unknown, format: number) =>
      new Int32Array(format === 4 ? [4, 2] : [2]),
  }
  const gpu = { getContext: () => gl } as unknown as Three.WebGPURenderer
  expect(limits(gpu)).toMatchObject({
    maxTextureSize: 8192,
    maxTargetSize: 2560,
    halfFloat: true,
    msaa: 2,
    packedMSAA: 2,
  })
  gl.getInternalformatParameter = (_, format) => new Int32Array(format === 4 ? [4] : [2])
  expect(limits(gpu).msaa).toBe(0)
  gl.getExtension = (key?: string) => key === 'EXT_color_buffer_half_float'
  expect(limits(gpu)).toMatchObject({ halfFloat: true, packedMSAA: 0 })
})

test('requires both packed renderability and multisampling on the active WebGPU device', () => {
  const features = new Set<string>()
  const backend = { device: { features }, compatibilityMode: false }
  const gpu = {
    coordinateSystem: WebGPUCoordinateSystem,
    backend,
  } as unknown as Three.WebGPURenderer
  expect(limits(gpu).packedMSAA).toBe(0)
  features.add('rg11b10ufloat-renderable')
  expect(limits(gpu).packedMSAA).toBe(4)
  backend.compatibilityMode = true
  expect(limits(gpu).packedMSAA).toBe(0)
})

function streamingDevice(samples = 4) {
  return mock.init.mockImplementationOnce(function (this: { backend: { device: object } }) {
    Object.assign(this.backend, {
      isWebGPUBackend: true,
      compatibilityMode: samples === 0,
      get: vi.fn(),
    })
    Object.assign(this.backend.device, {
      features: new Set(['rg11b10ufloat-renderable']),
      lost: new Promise(() => {}),
      queue: { writeTexture: vi.fn(), onSubmittedWorkDone: async () => {} },
      pushErrorScope: vi.fn(),
      popErrorScope: vi.fn(),
    })
    return Promise.resolve()
  })
}

test.each([0, 4])('clips only the hidden cockpit at %i samples', async (samples) => {
  mock.maxSize = 8192
  const init = streamingDevice(samples)
  const slot = createReservations().reserve('high')
  if (!slot.ok) throw Error(slot.reason)
  const { ticket } = slot
  const view = Object.assign(canvas(), {
    inert: true,
    isConnected: true,
    style: { visibility: 'hidden' },
  })
  const renderer = await createRenderer(
    view,
    () => ({ root: new Group(), update() {}, dispose() {}, stats: () => ({}) }),
    undefined,
    undefined,
    { decode: vi.fn(), stats: () => ({}), dispose() {} },
    undefined,
    ticket,
  )
  renderer.resize(960, 600, 1)
  const { session, pose } = sample(400000)
  const flight = { ...session.flight, sources: [], primary: session.flight.sources[0]! }
  const draw = (view: 'cockpit' | 'chase') => renderer.draw({ ...session, view, flight }, pose, 0)
  const gpu = init.mock.contexts.at(-1) as Three.WebGPURenderer
  const bindings = vi.mocked(gpu.setRenderTarget)
  const current = () => bindings.mock.calls.at(-1)?.[0]
  const checkWarm = () => {
    expect(current()).toMatchObject({
      width: 960,
      height: 600,
      samples,
      resolveDepthBuffer: false,
      storeMultisampledDepthBuffer: false,
      storeMultisampledColorBuffer: false,
      scissorTest: true,
    })
    expect(current()?.scissor.toArray()).toEqual([0, 0, 8, 8])
  }
  mock.render.mockImplementationOnce(() => {
    checkWarm()
    throw Error('interrupted')
  })
  expect(() => draw('cockpit')).toThrow('interrupted')
  expect(current()).toBeNull()
  expect(bindings.mock.calls.at(-2)?.[0]?.scissorTest).toBe(false)
  const checkFull = () => {
    expect(current()?.scissorTest).toBe(false)
    expect(current()?.scissor.toArray()).toEqual([0, 0, 960, 600])
  }
  function step(view: 'cockpit' | 'chase', check: () => void) {
    const submit = vi.fn(check)
    mock.render.mockImplementationOnce(submit)
    draw(view)
    expect(submit).toHaveBeenCalledOnce()
  }
  step('cockpit', checkWarm)
  expect(ticket.adopt().ok).toBe(false)
  step('chase', checkFull)
  expect(ticket.adopt().ok).toBe(true)
  step('cockpit', checkFull)
  expect(current()).toBeNull()
  // A resize reserves memory before the next draw configures the target.
  // Its receipt must describe the last draw until that handover.
  if (samples === 4) {
    const half = { hdrFormat: 'rgba16float', sampleCount: 4 }
    const packed = { hdrFormat: 'rg11b10ufloat', sampleCount: 4 }
    renderer.resize(2560, 1440, 1)
    expect(renderer.stats()).toMatchObject(half)
    draw('chase')
    expect(renderer.stats()).toMatchObject(packed)
    renderer.resize(960, 600, 1)
    expect(renderer.stats()).toMatchObject(packed)
    draw('chase')
    expect(renderer.stats()).toMatchObject(half)
  }
  renderer.dispose()
  await ticket.done
})

test('retains the original request across device limits, DPR and preset-only changes', async () => {
  mock.maxSize = 3072
  const view = canvas()
  const renderer = await createRenderer(view, () => ({
    root: new Group(),
    dispose: vi.fn(),
    update: vi.fn(),
    stats: () => ({}),
  }))
  expect(renderer.stats().maxTextureSize).toBe(3072)
  renderer.resize(2048, 200, 2)
  expect(renderer.stats()).toMatchObject({
    requestedWidth: 4096,
    width: 3072,
    height: 300,
    sizeFallback: 'device',
    effectiveScale: 1.5,
  })
  renderer.resize(640, 360, 3)
  expect(renderer.stats()).toMatchObject({
    requestedWidth: 1920,
    requestedHeight: 1080,
    requestedScale: 3,
    width: 1280,
    height: 720,
    sizeFallback: 'dpr',
    effectiveScale: 2,
    outputBytes: 1280 * 720 * 4,
    sceneTargetBytes: 0,
  })
  renderer.resize(2560, 1440, 1)
  const { session, pose } = sample(400000)
  const low = { ...session, settings: { ...session.settings, preset: 'low' as const } }
  const high = { ...session, settings: { ...session.settings, preset: 'high' as const } }
  for (let cycle = 0; cycle < 10; cycle++) {
    renderer.draw(low, pose, 0)
    expect(renderer.stats()).toMatchObject({
      sizeFallback: 'budget',
      requestedWidth: 2560,
      requestedHeight: 1440,
      width: view.width,
      height: view.height,
      sampleCount: 1,
      targetOverBudget: false,
    })
    expect(view.width).toBeLessThan(2560)
    renderer.draw(high, pose, 0)
    expect(renderer.stats()).toMatchObject({
      sizeFallback: 'none',
      width: 2560,
      height: 1440,
      sampleCount: 1,
      aaFallback: 'budget',
      targetOverBudget: false,
    })
    expect(view).toMatchObject({ width: 2560, height: 1440 })
  }
  renderer.dispose()
  expect(renderer.stats().targetBytes).toBe(0)
})

test('bounds the backing buffer, skips redundant resizes and reuses the empty scene', async () => {
  const view = canvas()
  const renderer = await createRenderer(view)
  expect(renderer.stats().maxTextureSize).toBe(0)
  expect(WebGPURenderer).toHaveBeenCalledWith(
    expect.objectContaining({ canvas: view, logarithmicDepthBuffer: true }),
  )
  expect(vi.mocked(WebGPURenderer).mock.instances[0]?.toneMapping).toBe(ACESFilmicToneMapping)
  renderer.resize(0, 0, 1)
  renderer.resize(Infinity, 1, 1)
  renderer.resize(150, 75, 3)
  renderer.resize(150, 75, 2)
  expect(renderer.stats()).toMatchObject({ width: 300, height: 150, draws: 1 })
  renderer.resize(8192, 4096, 2)
  expect(renderer.stats()).toMatchObject({ width: 4096, height: 2048, draws: 2 })
  renderer.resize(1, 1, NaN)
  expect(renderer.stats()).toMatchObject({ width: 1, height: 1, draws: 3 })
  expect(mock.render.mock.calls[0]?.[0]).toBe(mock.render.mock.calls[2]?.[0])
  expect(mock.render.mock.calls[0]?.[1]).toBe(mock.render.mock.calls[2]?.[1])
  expect(mock.stop).toHaveBeenCalledTimes(3)
  renderer.dispose()
  renderer.dispose()
  renderer.resize(100, 50, 1)
  expect(mock.render).toHaveBeenCalledTimes(3)
  expect(mock.unconfigure).toHaveBeenCalledTimes(1)
  expect(mock.dispose).toHaveBeenCalledTimes(1)
})

test('releases the partial backend and rejects with the initialization failure', async () => {
  const cause = new Error('context creation failed')
  mock.init.mockRejectedValueOnce(cause)
  await expect(createRenderer(canvas())).rejects.toBe(cause)
  expect(mock.release).toHaveBeenCalledOnce()
  expect(mock.render).not.toHaveBeenCalled()
})

test('an uncaptured error during init rejects and retires the initialized backend', async () => {
  mock.init.mockImplementationOnce(function (this: Three.WebGPURenderer) {
    this.onError('init failure')
    return Promise.resolve()
  })
  await expect(createRenderer(canvas())).rejects.toThrow('Graphics backend error')
  expect(mock.dispose).toHaveBeenCalledOnce()
  expect(mock.render).not.toHaveBeenCalled()
})

test('delivers one loss reason for the root to handle', async () => {
  const renderer = await createRenderer(canvas())
  const gpu = vi.mocked(WebGPURenderer).mock.instances[0]!
  gpu.onError('backend failure')
  renderer.resize(800, 600, 1)
  expect(mock.render).not.toHaveBeenCalled()
  await expect(renderer.lost).resolves.toBe('Graphics backend error')
  renderer.dispose()
})

test('stops the internal frame callback even if drawing fails', async () => {
  const renderer = await createRenderer(canvas())
  mock.render.mockImplementationOnce(() => {
    throw new Error('submission failed')
  })
  expect(() => renderer.resize(800, 600, 1)).toThrow('submission failed')
  expect(mock.stop).toHaveBeenCalledOnce()
  renderer.dispose()
  expect(mock.dispose).toHaveBeenCalledOnce()
})

test('losing an optional renderer aborts every pending layer after retiring the borrower', async () => {
  mock.maxSize = 8192
  const signals: AbortSignal[] = []
  const disposed = vi.fn()
  const decoder = {
    decode: vi.fn((_: string, signal: AbortSignal) => {
      signals.push(signal)
      return new Promise<never>((_, reject) =>
        signal.addEventListener('abort', () => reject(signal.reason)),
      )
    }),
    stats: () => ({}),
    dispose: vi.fn(),
  }
  const factory = vi.fn(() => ({
    root: new Group(),
    stats: () => ({ status: 'loading' }),
    update: vi.fn(),
    dispose: () => {
      expect(signals.every((s) => !s.aborted)).toBe(true)
      disposed()
    },
  }))
  const init = streamingDevice()
  const renderer = await createRenderer(canvas(), factory, undefined, undefined, decoder)
  const { session, pose } = sample(400000)
  renderer.draw(
    { ...session, flight: { ...session.flight, sources: session.flight.sources.slice(0, 2) } },
    pose,
    0,
  )
  await Promise.resolve()
  expect(signals).toHaveLength(3)
  const gpu = init.mock.contexts.at(-1) as Three.WebGPURenderer
  gpu.onError('device error')
  await renderer.lost
  expect(disposed).toHaveBeenCalledOnce()
  expect(signals.every((s) => s.aborted)).toBe(true)
  expect(renderer.stats()).toMatchObject({ resourceBytes: 0, mapLayers: 0, mapDecodedBytes: 0 })
  renderer.dispose()
  expect(decoder.dispose).not.toHaveBeenCalled()
})
