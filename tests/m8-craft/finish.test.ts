import { readFileSync } from 'node:fs'
import {
  BufferAttribute,
  BufferGeometry,
  Group,
  Mesh,
  MeshBasicNodeMaterial,
  PerspectiveCamera,
  Scene,
  type WebGPURenderer,
} from 'three/webgpu'
import { afterEach, expect, test, vi } from 'vitest'
import { createAdmission } from '../../src/render/admission'
import { createCraftAtlas } from '../../src/render/craftAtlas'
import { sample } from '../../src/render/precision/route'
import { createReservations } from '../../src/render/reservations'
import { createViewport } from '../../src/render/viewport'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function serve() {
  const fetcher = vi.fn(async () => new Response(readFileSync('public/craft.bin')))
  vi.stubGlobal('fetch', fetcher)
  return fetcher
}

test('a full Low frame defers the verified array without dirtying or re-uploading the primer', async () => {
  const fetcher = serve()
  const atlas = createCraftAtlas()
  const { map } = atlas
  const primer = map.image
  const version = map.version
  const source = map.source.version
  const dispose = vi.spyOn(map, 'dispose')
  const material = new MeshBasicNodeMaterial({ map })
  const geometry = new BufferGeometry()
  const scene = new Scene()
  scene.add(new Mesh(geometry, material), new Mesh(geometry, material))
  const budget = createAdmission(scene, new PerspectiveCamera())
  budget.begin('low', 390, 844)
  budget.finish(0)
  await atlas.request()
  const apply = () => atlas.apply((image) => budget.admitTexture('low', map, image))
  const bytes = 524380
  geometry.setAttribute('position', new BufferAttribute(new Uint8Array(bytes), 1))
  apply()
  expect(atlas.due()).toBe(true)
  expect(map.image).toBe(primer)
  expect(map.version).toBe(version)
  expect(map.source.version).toBe(source)
  expect(dispose).not.toHaveBeenCalled()
  budget.finish(0)
  expect(budget.stats()).toMatchObject({
    lastDenialReason: 'upload',
    textureBytes: 10912,
    frameUploadBytes: bytes,
    uploadMisses: 0,
  })
  apply()
  expect(atlas.stats()).toEqual({ craftFinish: 'baked', craftTextureBytes: 699040 })
  expect(atlas.due()).toBe(false)
  expect(map.version).toBe(version + 1)
  expect(dispose).toHaveBeenCalledOnce()
  budget.finish(0)
  expect(budget.stats()).toMatchObject({
    frameUploadBytes: 524288,
    textureBytes: 699040,
    uploadMisses: 0,
  })
  atlas.request()
  apply()
  budget.finish(0)
  expect(budget.stats().frameUploadBytes).toBe(0)
  expect(fetcher).toHaveBeenCalledOnce()
  atlas.dispose()
  budget.dispose()
  geometry.dispose()
  material.dispose()
})

test.each(['reject', 'throw', 'busy', 'retire'])('%s ends pending work', async (kind) => {
  const fetcher = serve()
  const atlas = createCraftAtlas()
  const { map } = atlas
  const primer = map.image
  const version = map.version
  await atlas.request()
  const trial = vi.fn(() => {
    if (kind === 'throw') throw Error('failed trial')
    if (kind === 'retire') {
      atlas.dispose()
      return 'admit' as const
    }
    return kind === 'busy' ? ('defer' as const) : ('reject' as const)
  })
  for (let i = 0; i < 32; i++) atlas.apply(trial)
  expect(trial).toHaveBeenCalledTimes(kind === 'busy' ? 16 : 1)
  expect(atlas.due()).toBe(false)
  expect(atlas.stats().craftFinish).toBe(kind === 'retire' ? 'disposed' : 'fallback')
  expect(map.image).toBe(primer)
  expect(map.version).toBe(version)
  atlas.request()
  expect(fetcher).toHaveBeenCalledOnce()
  atlas.dispose()
})

test('an exception clears the prospective charge and preserves the live scene', () => {
  const atlas = createCraftAtlas()
  const scene = new Scene()
  const mesh = new Mesh(new BufferGeometry(), new MeshBasicNodeMaterial({ map: atlas.map }))
  scene.add(mesh)
  const budget = createAdmission(scene, new PerspectiveCamera())
  budget.begin('low', 390, 844)
  budget.finish(0)
  vi.spyOn(budget, 'admit').mockImplementationOnce(() => {
    throw Error('interrupted')
  })
  expect(() =>
    budget.admitTexture('low', atlas.map, { width: 128, height: 128, depth: 8 }),
  ).toThrow()
  budget.finish(0)
  expect(budget.stats()).toMatchObject({ textureBytes: 10912, frameUploadBytes: 0 })
  expect(budget.admitTexture('low', atlas.map, { width: 8192, height: 8192 })).toBe('reject')
  budget.finish(0)
  expect(budget.stats()).toMatchObject({ textureBytes: 10912, frameUploadBytes: 0 })
  budget.dispose()
  mesh.geometry.dispose()
  mesh.material.dispose()
  atlas.dispose()
})

test.each([false, true])('paused redraw after a full frame, retiring %s', async (retire) => {
  const fetcher = serve()
  const owner = createReservations().reserve('low')
  if (!owner.ok) throw Error(owner.reason)
  const { ticket } = owner
  ticket.bind()
  const scene = new Scene()
  const view = createViewport(
    scene,
    new PerspectiveCamera(),
    () => ({ root: new Group(), update() {}, dispose() {}, stats: () => ({ status: 'ready' }) }),
    undefined,
    undefined,
    {} as WebGPURenderer,
    undefined,
    undefined,
    ticket,
  )
  const { session, pose } = sample(400000)
  const paused = { ...session, settings: { ...session.settings, preset: 'low' as const } }
  expect(paused.flight.paused).toBe(true)
  const draw = () => {
    expect(view.update(paused, pose, 844)).toBe(true)
    view.submitted()
  }
  draw()
  expect(fetcher).not.toHaveBeenCalled()
  ticket.presented(view.ready('earth'))
  expect(ticket.adopt().ok).toBe(true)
  draw()
  await vi.waitFor(() => expect(view.stats().craftFinish).toBe('pending'))
  expect(view.retentionDue()).toBe(true)
  const burst = new Mesh(new BufferGeometry(), new MeshBasicNodeMaterial())
  burst.geometry.setAttribute('position', new BufferAttribute(new Float32Array(150000), 3))
  scene.add(burst)
  draw()
  expect(view.stats()).toMatchObject({
    craftFinish: 'pending',
    lastDenialReason: 'upload',
    frameUploadBytes: 600000,
    uploadMisses: 0,
  })
  expect(view.retentionDue()).toBe(true)
  if (!retire) {
    draw()
    expect(view.stats()).toMatchObject({ craftFinish: 'baked', frameUploadBytes: 524288 })
    expect(view.retentionDue()).toBe(false)
  }
  view.dispose()
  expect(view.retentionDue()).toBe(false)
  expect(view.stats()).toMatchObject({ craftFinish: 'disposed', craftTextureBytes: 0 })
  expect(fetcher).toHaveBeenCalledOnce()
  burst.geometry.dispose()
  burst.material.dispose()
  ticket.retire(Promise.resolve())
  await ticket.done
})
