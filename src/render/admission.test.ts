import { expect, test, vi } from 'vitest'
import {
  BufferAttribute,
  BufferGeometry,
  DataTexture,
  Group,
  HalfFloatType,
  InstancedMesh,
  InterleavedBuffer,
  InterleavedBufferAttribute,
  Mesh,
  MeshBasicNodeMaterial,
  PerspectiveCamera,
  Quaternion,
  RenderTarget,
  Scene,
  SphereGeometry,
  UnsignedInt101111Type,
  type WebGPURenderer,
  Vector3,
} from 'three/webgpu'
import { createResidency, limits } from '../core/runtime/residency'
import { image } from '../core/runtime/resource'
import type { Body } from '../core/contracts'
import {
  backingSize,
  createAdmission,
  earthMaps,
  flightTargetBytes,
  targetBytes,
  targetSamples,
} from './admission'
import { sample } from './precision/route'
import { createReservations } from './reservations'
import { createViewport } from './viewport'

test('a paused Low flight requests another draw when a late table exceeds the remaining allowance', () => {
  const slot = createReservations().reserve('low')
  if (!slot.ok) throw Error(slot.reason)
  const { ticket } = slot
  ticket.bind()
  const initTexture = vi.fn()
  const gpu = { initTexture } as unknown as WebGPURenderer
  const scene = new Scene()
  const view = createViewport(
    scene,
    new PerspectiveCamera(),
    () => ({
      root: new Group(),
      update() {},
      dispose() {},
      stats: () => ({}),
    }),
    undefined,
    undefined,
    gpu,
    undefined,
    undefined,
    ticket,
  )
  const { session, pose } = sample(400000)
  const low = { ...session, settings: { ...session.settings, preset: 'low' as const } }
  expect(view.update(low, pose, 600)).toBe(true)
  // A new scene buffer almost fills this frame. Share the same order
  // table between two meshes and charge its transfer exactly once.
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Uint8Array(1000000), 1))
  const map = new DataTexture(new Uint8Array(65536), 128, 128)
  map.needsUpdate = true
  const material = new MeshBasicNodeMaterial({ map })
  scene.add(new Mesh(geometry, material), new Mesh(geometry, material))
  expect(view.update(low, pose, 600)).toBe(false)
  expect(view.retentionDue()).toBe(true)
  expect(initTexture).toHaveBeenCalledExactlyOnceWith(map)
  expect(view.stats()).toMatchObject({ frameUploadBytes: 65536, stagedDataBytes: 65536 })
  expect(view.update(low, pose, 600)).toBe(true)
  expect(view.stats()).toMatchObject({ frameUploadBytes: 1000000, stagedDataBytes: 0 })
  expect(view.retentionDue()).toBe(false)
  expect(view.update(low, pose, 600)).toBe(true)
  expect(view.stats()).toMatchObject({ frameUploadBytes: 0, uploadMisses: 0 })
  view.dispose()
  ticket.retire(Promise.resolve())
  map.dispose()
  geometry.dispose()
  material.dispose()
})

test('counts shared geometry, interleaved views, instances, mip tails and dirty writes once', () => {
  const scene = new Scene()
  const ledger = createAdmission(scene, new PerspectiveCamera())
  const geometry = new BufferGeometry()
  const data = new InterleavedBuffer(new Float32Array(15), 5)
  geometry.setAttribute('position', new InterleavedBufferAttribute(data, 3, 0))
  geometry.setAttribute('uv', new InterleavedBufferAttribute(data, 2, 3))
  geometry.setIndex([0, 1, 2])
  const map = new DataTexture(new Uint8Array(32), 4, 2)
  map.generateMipmaps = true
  const material = new MeshBasicNodeMaterial({ map })
  const hidden = new Mesh(geometry, material)
  hidden.visible = false
  scene.add(hidden, new InstancedMesh(geometry, material, 2), new Mesh(geometry, material))
  ledger.finish(0)
  expect(ledger.stats()).toMatchObject({
    geometryBytes: 60 + 6 + 128,
    textureBytes: 44,
    decodedImageBytes: 32,
    allocations: 4,
    frameUploadBytes: 60 + 6 + 128 + 32,
  })
  ledger.finish(0)
  expect(ledger.stats().frameUploadBytes).toBe(0)
  data.needsUpdate = true
  ledger.finish(0)
  expect(ledger.stats().frameUploadBytes).toBe(60)
  ledger.dispose()
  expect(ledger.stats().resourceBytes).toBe(0)
})

// Fixture-only injection. No W1 runtime implementation enters the viewport.
function compare(makeLedger: typeof createResidency) {
  const budget = createAdmission(new Scene(), new PerspectiveCamera())
  for (const preset of ['low', 'medium', 'high', 'ultra'] as const) {
    const [width, height] = preset === 'low' ? ([1920, 1080] as const) : ([2560, 1440] as const)
    const w1 = makeLedger(preset, width, height)
    const shape = { width, height }
    const samples = targetSamples(preset, width, height, 4)
    const batch = w1.reserve([
      ...(samples
        ? [
            image('target', { ...shape, format: 'rgba16f', samples }),
            image('target', { ...shape, format: 'depth32f', samples }),
          ]
        : []),
      image('target', { ...shape, format: 'rgba16f' }),
      image('target', { ...shape, format: 'depth32f' }),
      image('target', { ...shape, format: 'rgba8' }),
      image('target', { width: 512, height: 512, format: 'rgba8' }),
      image('target', { width: 512, height: 512, format: 'depth32f' }),
    ])
    expect(batch).toBeDefined()
    budget.begin(preset, width, height, samples)
    expect(budget.stats()).toMatchObject({
      targetBytes: width * height * (samples ? 64 : 16),
      targetOverBudget: !batch,
      textureLimitBytes: limits[preset].texture,
      geometryLimitBytes: limits[preset].geometry,
      targetLimitBytes: limits[preset].target,
      uploadLimitBytes: limits[preset].upload,
    })
    expect(w1.stats().reserved).toBe(budget.stats().targetBytes + 2 * 1024 ** 2)
    w1.dispose()
  }
  budget.dispose()
}
test('compares the managed HDR working set and limits with C601', () => compare(createResidency))

test('includes the retained shadow at both Low thresholds and honours device capabilities', () => {
  expect(targetSamples('low', 1024, 736, 4)).toBe(4)
  expect(targetSamples('low', 1024, 736, 0)).toBe(0)
  expect(targetSamples('low', 1024, 737, 4)).toBe(0)
  expect(targetSamples('low', 2048, 1472, 4)).toBe(0)
  expect(() => targetSamples('low', 2048, 1473, 4)).toThrow(/budget/)
  expect(targetSamples('high', 2560, 1440, 4)).toBe(0)
  expect(targetSamples('high', 2560, 1440, 2 | 4)).toBe(2)
  expect(targetSamples('high', 2560, 1440, 2)).toBe(2)
  expect(targetSamples('ultra', 2560, 1440, 2 | 4)).toBe(4)
  expect(targetSamples('low', 1920, 1080, 2 | 4)).toBe(0)
})

test('fits the whole HDR frame without changing the requested lab passes', () => {
  expect(backingSize(1920, 1080, 1, 4096, 'low')).toMatchObject({
    width: 1920,
    height: 1080,
    sizeFallback: 'none',
  })
  expect(backingSize(2560, 1440, 1, 4096, 'high')).toMatchObject({
    width: 2560,
    height: 1440,
    sizeFallback: 'none',
  })
  expect(backingSize(2560, 1440, 1, 2048, 'high')).toMatchObject({
    width: 2048,
    height: 1152,
    sizeFallback: 'device',
  })
  expect(backingSize(8192, 1024, 1, 8192, 'medium')).toMatchObject({
    width: 4096,
    height: 512,
    sizeFallback: 'output',
  })
  expect(backingSize(390, 844, 3, 0, 'low')).toEqual({
    width: 780,
    height: 1688,
    sizeFallback: 'dpr',
    effectiveScale: 2,
  })
  expect(backingSize(4096, 4096, 2, 8192).width ** 2 * 4).toBeLessThanOrEqual(
    limits.low.target - 2 * 1024 ** 2,
  )
  for (const preset of ['low', 'medium', 'high', 'ultra'] as const) {
    for (const width of [390, 430, 1024, 1366, 1920, 2560, 4096, 5120, 8189]) {
      for (const height of [1, 844, 932, 1024, 1366, 1440, 4096]) {
        for (const scale of [0.5, 1, 1.5, 2, 3]) {
          const {
            width: w,
            height: h,
            effectiveScale,
          } = backingSize(width, height, scale, 3980, preset)
          const n = targetSamples(preset, w, h, 2 | 4)
          expect(Math.max(w, h)).toBeLessThanOrEqual(3980)
          expect(Math.abs(w - width * effectiveScale)).toBeLessThanOrEqual(1)
          expect(Math.abs(h - height * effectiveScale)).toBeLessThanOrEqual(1)
          expect(w * h * (16 + n * 12) + 2 * 1024 ** 2).toBeLessThanOrEqual(limits[preset].target)
        }
      }
    }
  }
})

test('four coverage samples fit 1440p High in packed HDR including depth, canvas and shadow', () => {
  const bytes = flightTargetBytes(2560, 1440, 4, true)
  expect(bytes).toBe(2560 * 1440 * (5 * (4 + 4) + 4) + 512 * 512 * 8)
  expect(bytes).toBeLessThan(limits.high.target)
  expect(flightTargetBytes(2560, 1440, 4, false)).toBeGreaterThan(limits.high.target)
  expect(targetSamples('high', 2560, 1440, 4, bytes, true)).toBe(4)
  expect(targetSamples('high', 2560, 1440, 4, bytes - 1, true)).toBe(0)
  const target = new RenderTarget(2560, 1440, { type: UnsignedInt101111Type, samples: 4 })
  expect(targetBytes(target)).toBe(2560 * 1440 * 40)
  target.dispose()
})

test('charges MSAA storage, depth resolve and each colour mip tail only once per layer', () => {
  const target = new RenderTarget(5, 3, {
    type: HalfFloatType,
    count: 2,
    samples: 4,
    depth: 3,
    generateMipmaps: true,
  })
  expect(targetBytes(target)).toBe(3 * (15 * 5 * (4 + 2 * 8) + (2 + 1) * 2 * 8))
  target.dispose()
})

test('rejects an optional upload before submission and falls back to the disc', () => {
  const scene = new Scene()
  const { session, pose } = sample(400000)
  const factory = vi.fn((body: Body) => {
    const root = new Group()
    if (body.id === 'plate') {
      const geometry = new BufferGeometry()
      geometry.setAttribute('position', new BufferAttribute(new Float32Array(300_000), 3))
      root.add(new Mesh(geometry, new MeshBasicNodeMaterial()))
    }
    return { root, stats: () => ({}), update: vi.fn(), dispose: vi.fn() }
  })
  const view = createViewport(scene, new PerspectiveCamera(), factory)
  const low = { ...session, settings: { ...session.settings, preset: 'low' as const } }
  view.update(
    { ...low, flight: { ...low.flight, sources: low.flight.sources.slice(0, 2) } },
    pose,
    540,
  )
  view.update(low, pose, 540)
  expect(factory.mock.results.at(-1)!.value.dispose).toHaveBeenCalledOnce()
  expect(view.stats()).toMatchObject({
    admissionDenials: 1,
    details: 1,
    points: 1,
    uploadMisses: 0,
  })
  view.dispose()
})

test.each([30, 60, 120])('bounds near-surface denials and recovers at %i Hz', (hz) => {
  const scene = new Scene()
  const { session, pose } = sample(400000)
  const plate = session.flight.sources[2]!
  const low = { ...session, settings: { ...session.settings, preset: 'low' as const } }
  let reject = true
  let attempts = 0
  let releases = 0
  const view = createViewport(scene, new PerspectiveCamera(), (body) => {
    const root = new Group()
    const denied = body.id === plate.body.id && reject
    if (denied) {
      attempts++
      const geometry = new BufferGeometry()
      geometry.setAttribute('position', new BufferAttribute(new Float32Array(300_000), 3))
      root.add(new Mesh(geometry, new MeshBasicNodeMaterial()))
    }
    return {
      root,
      stats: () => ({}),
      update() {},
      dispose() {
        if (denied) releases++
      },
    }
  })
  const eye = { ...pose, frame: plate.frame, attitude: new Quaternion(), position: new Vector3() }
  view.update(
    { ...low, flight: { ...low.flight, sources: low.flight.sources.slice(0, 2) } },
    eye,
    540,
    540,
    0,
    0,
  )
  const surface = scene.getObjectByName('Temporary surface') as Mesh
  const disposed = vi.fn()
  surface.geometry.addEventListener('dispose', disposed)
  const baseline = view.stats().geometryBytes
  for (let i = 0; i < 240; i++) {
    // At contact, submerged, exactly at the centre and inside the near clip.
    eye.position.z = [plate.body.radius, 0.25, 0, plate.body.radius + 0.01][i % 4]!
    view.update(low, eye, 540, 540, 0, (i * 1000) / hz)
    expect(surface.visible).toBe(true)
    expect(surface.position.length()).toBeCloseTo(2)
    expect(Number.isFinite(surface.quaternion.length())).toBe(true)
    expect(view.stats().geometryBytes).toBe(baseline)
  }
  expect(attempts).toBeGreaterThan(1)
  expect(attempts).toBeLessThanOrEqual(7)
  expect(releases).toBe(attempts)
  expect(view.stats()).toMatchObject({
    admissionDenials: attempts,
    lastDenialReason: 'upload',
    lastDeniedBody: 'plate',
    surfaceFallback: 'plate',
    surfaceFallbackFrames: 240,
    retryingDetails: 1,
    frameUploadBytes: 0,
  })
  reject = false
  eye.position.z = 0.25
  view.update(low, eye, 540, 540, 0, (240 * 1000) / hz + 4000)
  expect(surface.visible).toBe(false)
  expect(view.stats()).toMatchObject({ surfaceFallback: '', retryingDetails: 0, details: 2 })
  view.dispose()
  expect(disposed).toHaveBeenCalledOnce()
  expect(view.stats().resourceBytes).toBe(0)
})

test('keeps the last valid surface when a replacement exceeds the budget', () => {
  const scene = new Scene()
  const { session, pose } = sample(0)
  const factory = vi.fn(() => {
    const root = new Group()
    const geometry = new BufferGeometry()
    const material = new MeshBasicNodeMaterial()
    if (factory.mock.calls.length === 2) {
      geometry.setAttribute('position', new BufferAttribute(new Float32Array(1_200_000), 3))
      root.add(new Mesh(geometry, material))
    }
    return {
      root,
      stats: () => ({}),
      update: vi.fn(),
      dispose: vi.fn(() => {
        geometry.dispose()
        material.dispose()
      }),
    }
  })
  const view = createViewport(scene, new PerspectiveCamera(), factory)
  const flight = { ...session.flight, sources: session.flight.sources.slice(0, 2) }
  view.update({ ...session, flight }, pose, 540, 540, 0, 0)
  const low = { ...session, flight, settings: { ...session.settings, preset: 'low' as const } }
  view.update(low, pose, 540, 540, 0, 10)
  view.update(low, pose, 540, 540, 0, 100)
  const original = factory.mock.results[0]!.value
  expect(original.root.visible).toBe(true)
  expect(original.update).toHaveBeenCalledTimes(3)
  expect(factory.mock.results[1]!.value.dispose).toHaveBeenCalledOnce()
  expect(view.stats()).toMatchObject({
    admissionDenials: 1,
    earthDetail: 'full',
    lastDeniedBody: 'earth',
    surfaceFallbackFrames: 0,
  })
  view.update(low, pose, 540, 540, 0, 135)
  expect(original.dispose).toHaveBeenCalledOnce()
  expect(view.stats()).toMatchObject({ earthDetail: 'compact', retryingDetails: 0 })
  view.dispose()
})

test('keeps the opening Earth load interruptible even at a one-pixel initial size', () => {
  const { session, pose } = sample(400000)
  const dispose = vi.fn()
  const view = createViewport(new Scene(), new PerspectiveCamera(), () => ({
    root: new Group(),
    stats: () => ({ status: 'loading' }),
    update: vi.fn(),
    dispose,
  }))
  view.update(session, pose, 1)
  expect(view.stats().reservedBytes).toBe(earthMaps(true))
  view.dispose()
  expect(dispose).toHaveBeenCalledOnce()
  expect(view.stats().reservedBytes).toBe(0)
})

test('keeps coverage through failed or superseded replacements, including disposal mid-swap', () => {
  const { session, pose } = sample(400000)
  const scene = new Scene()
  const factory = vi.fn(() => {
    const state = { status: 'loading' }
    return { root: new Group(), state, stats: () => state, update: vi.fn(), dispose: vi.fn() }
  })
  const view = createViewport(scene, new PerspectiveCamera(), factory)
  function draw(preset: 'high' | 'low', wallMs = 0) {
    view.update(
      {
        ...session,
        flight: { ...session.flight, sources: session.flight.sources.slice(0, 2) },
        settings: { ...session.settings, preset },
      },
      pose,
      540,
      540,
      0,
      wallMs,
    )
  }
  draw('high')
  const original = factory.mock.results[0]!.value
  original.state.status = 'ready'
  draw('low')
  expect(original.root.visible).toBe(true)
  expect(view.stats().overlapBytes).toBe(earthMaps(true) + earthMaps(false))
  draw('high')
  expect(factory.mock.results[1]!.value.dispose).toHaveBeenCalledOnce()
  draw('low')
  factory.mock.results[2]!.value.state.status = 'failed'
  draw('low')
  expect(original.root.parent).toBe(scene)
  expect(view.stats().reservedBytes).toBe(0)
  draw('low', 1999)
  expect(view.stats().reservedBytes).toBe(0)
  draw('low', 2000)
  expect(view.stats().reservedBytes).toBe(earthMaps(true))
  view.dispose()
  for (const result of factory.mock.results) expect(result.value.dispose).toHaveBeenCalledOnce()
})

test.each([30, 60, 120])(
  'retains brief reversals and expires after five seconds at %i Hz',
  (hz) => {
    const { session, pose } = sample(400000)
    const rear = {
      ...pose,
      attitude: new Quaternion()
        .copy(pose.attitude)
        .multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI)),
    }
    const factory = vi.fn((body: Body) => ({
      root: new Group(),
      id: body.id,
      stats: () => ({}),
      update: vi.fn(),
      dispose: vi.fn(),
    }))
    const view = createViewport(new Scene(), new PerspectiveCamera(), factory)
    function draw(away: boolean, wallMs: number) {
      view.update(session, away ? rear : pose, 540, 540, 0, wallMs)
    }
    draw(true, 0)
    expect(factory.mock.calls.map(([body]) => body.id)).toEqual(['earth'])
    draw(false, 0)
    for (let i = 0; i < 2 * hz; i++) draw(true, (1000 * i) / hz)
    draw(false, 2000)
    expect(factory).toHaveBeenCalledTimes(2)
    expect(view.stats()).toMatchObject({ earthDetail: 'full', evictions: 0 })
    for (let i = 0; i < 5 * hz; i++) draw(true, 2100 + (1000 * i) / hz)
    expect(view.stats().retainedDetails).toBe(2)
    draw(true, 7100)
    expect(view.stats().retainedDetails).toBe(0)
    for (let i = 0; i < 100; i++) {
      const start = 8000 + 6000 * i
      draw(false, start)
      draw(true, start + 100)
      expect(view.stats().retainedDetails).toBe(2)
      draw(true, start + 5100)
      expect(view.stats().retainedDetails).toBe(0)
    }
    expect(view.stats().evictions).toBe(202)
    for (const result of factory.mock.results) expect(result.value.dispose).toHaveBeenCalledOnce()
    view.dispose()
  },
)

test.each([true, false])(
  'evicts hidden detail on the first pressured draw (holder first %s)',
  (first) => {
    const { session, pose } = sample(400000)
    const [sun, earth, plate] = session.flight.sources
    const low = { ...session, settings: { ...session.settings, preset: 'low' as const } }
    const view = createViewport(new Scene(), new PerspectiveCamera(), () => {
      // Invisible reservations exceed Low only in combination.
      const map = new DataTexture(null, 4096, 3072)
      const mesh = new Mesh(new BufferGeometry(), new MeshBasicNodeMaterial({ map }))
      mesh.visible = false
      return {
        root: new Group().add(mesh),
        stats: () => ({}),
        update() {},
        dispose() {
          map.dispose()
          mesh.material.dispose()
          mesh.geometry.dispose()
        },
      }
    })
    const a = { ...earth!, body: { ...earth!.body, id: 'a' } }
    const b = { ...plate!, body: { ...plate!.body, id: 'b' } }
    function draw(visible: string, ms: number) {
      const pair = (first ? [a, b] : [b, a]).map((source) => ({
        ...source,
        frame: {
          ...source.frame,
          parent: pose.frame,
          position: new Vector3(
            0,
            0,
            source.body.radius * (visible.includes(source.body.id) ? -3 : 3),
          )
            .applyQuaternion(pose.attitude)
            .add(pose.position),
        },
      }))
      view.update(
        { ...low, flight: { ...low.flight, sources: [sun!, ...pair] } },
        pose,
        540,
        540,
        0,
        ms,
      )
    }
    draw('a', 0)
    draw('b', 1)
    expect(view.stats()).toMatchObject({
      details: 1,
      evictions: 1,
      retryingDetails: 0,
      admissionDenials: 0,
    })
    draw('a', 2)
    expect(view.stats()).toMatchObject({ details: 1, evictions: 2 })
    draw('ab', 3)
    expect(view.stats().retryingDetails).toBe(1)
    draw('b', 4)
    expect(view.stats()).toMatchObject({ details: 1, evictions: 3, retryingDetails: 0 })
    view.dispose()
  },
)

test('stages an already-ready Low sphere without a permanent upload refusal', () => {
  const { session, pose } = sample(400000)
  const low = { ...session, settings: { ...session.settings, preset: 'low' as const } }
  const writes: number[] = []
  const gpu = {
    _attributes: {
      update(buffer: BufferAttribute) {
        writes.push(buffer.array.byteLength)
      },
    },
  }
  const view = createViewport(
    new Scene(),
    new PerspectiveCamera(),
    () => {
      const geometry = new SphereGeometry(1, 256, 128)
      return {
        root: new Mesh(geometry),
        stats: () => ({ status: 'ready' }),
        update() {},
        dispose() {
          geometry.dispose()
        },
      }
    },
    undefined,
    undefined,
    gpu as unknown as WebGPURenderer,
  )
  view.update({ ...low, flight: { ...low.flight, sources: [] } }, pose, 540)
  for (let i = 0; i < 5; i++) {
    view.update(
      { ...low, flight: { ...low.flight, sources: low.flight.sources.slice(0, 2) } },
      pose,
      540,
    )
    expect(view.stats().frameUploadBytes).toBeLessThanOrEqual(1048576)
  }
  expect(writes).toHaveLength(4)
  expect(writes.reduce((a, b) => a + b, 0)).toBeGreaterThan(1048576)
  expect(view.stats()).toMatchObject({
    earthDetail: 'compact',
    admissionDenials: 0,
    uploadMisses: 0,
  })
  view.dispose()
})
