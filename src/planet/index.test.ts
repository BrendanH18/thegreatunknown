import { afterEach, expect, test, vi } from 'vitest'
import { Group, Mesh, Texture, TextureLoader, Vector3 } from 'three/webgpu'
import type { Body, JobPool, Random, Settings } from '../core/contracts'
import { createWorldFactory, surface } from './index'

const factory = createWorldFactory({} as JobPool, {} as Random)
const settings = { preset: 'low' } as Settings
const body = {
  id: 'earth',
  kind: 'ocean',
  radius: 6_371_000,
  color: 0x19529a,
  atmosphere: { top: 100_000 },
} as Body
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

test('the physical mean sphere and optical shell share an untransformed body root', async () => {
  const maps = [new Texture<HTMLImageElement>(), new Texture<HTMLImageElement>()]
  const release = maps.map((map) => vi.spyOn(map, 'dispose'))
  vi.spyOn(TextureLoader.prototype, 'loadAsync')
    .mockResolvedValueOnce(maps[0]!)
    .mockResolvedValueOnce(maps[1]!)
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(new Uint8Array([1, 2]))))
  const world = factory(body, settings)
  const { root } = world
  const [ground, sky] = root.children
  if (!(ground instanceof Mesh) || !(sky instanceof Mesh)) throw new Error('missing shells')
  expect(ground.geometry).toBe(sky.geometry)
  expect(ground.geometry.parameters.radius).toBe(1)
  expect(ground.scale.toArray()).toEqual(Array(3).fill(body.radius))
  expect(sky.scale.toArray()).toEqual(Array(3).fill(body.radius + 100_000))
  expect(sky.material.depthWrite).toBe(false)
  const camera = new Vector3(0, 0, body.radius + 400_000)
  const sun = new Vector3(0, 2, 0)
  root.position.set(200, -300, 500)
  root.rotateX(1.2)
  const orientation = root.quaternion.clone()
  for (let i = 0; i < 1000; i++) world.update(camera, sun, i)
  expect(root.position.toArray()).toEqual([200, -300, 500])
  expect(root.quaternion.equals(orientation)).toBe(true)
  expect(sun.toArray()).toEqual([0, 2, 0])
  expect(camera.z).toBe(body.radius + 400_000)
  expect(world.stats().altitude).toBeCloseTo(400_000, 7)
  expect(surface.height(body, camera.normalize())).toBe(0)
  // A corrupt optional atlas leaves a usable lit sphere and releases its siblings.
  await vi.waitFor(() => expect(world.stats()).toMatchObject({ status: 'failed', maps: 0 }))
  const geometry = vi.spyOn(ground.geometry, 'dispose')
  const material = vi.spyOn(ground.material, 'dispose')
  new Group().add(root)
  world.dispose()
  world.dispose()
  expect(root.parent).toBeNull()
  for (const dispose of [geometry, material, ...release]) expect(dispose).toHaveBeenCalledOnce()
})

test('late maps cannot resurrect a retired Earth', async () => {
  let finish!: (map: Texture<HTMLImageElement>) => void
  const pending = new Promise<Texture<HTMLImageElement>>((resolve) => {
    finish = resolve
  })
  const late = new Texture<HTMLImageElement>()
  const dispose = vi.spyOn(late, 'dispose')
  vi.spyOn(TextureLoader.prototype, 'loadAsync')
    .mockReturnValueOnce(pending)
    .mockResolvedValueOnce(new Texture<HTMLImageElement>())
  const fetch = vi.fn().mockResolvedValue(new Response(null, { status: 404 }))
  vi.stubGlobal('fetch', fetch)
  const world = factory(body, settings)
  world.dispose()
  expect(fetch.mock.calls[0]?.[1].signal.aborted).toBe(true)
  finish(late)
  await vi.waitFor(() => expect(dispose).toHaveBeenCalledOnce())
  expect(world.root.children).toHaveLength(0)
  expect(world.stats()).toMatchObject({ status: 'disposed', maps: 0 })
})

test('other bodies use their own radius and never request Earth assets', () => {
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  const load = vi.spyOn(TextureLoader.prototype, 'loadAsync').mockResolvedValue(new Texture())
  const moon = factory({ ...body, id: 'moon', kind: 'rocky', radius: 1_737_400 }, settings)
  expect(moon.root.children).toHaveLength(1)
  expect(moon.root.children[0]?.scale.x).toBe(1_737_400)
  expect(fetch).not.toHaveBeenCalled()
  expect(load).not.toHaveBeenCalled()
  moon.dispose()
})
