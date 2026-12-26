import { readFileSync } from 'node:fs'
import { afterEach, expect, test, vi } from 'vitest'
import type { Mesh } from 'three/webgpu'
import { NoColorSpace, Scene } from 'three/webgpu'
import { createCraftAtlas, readCraft } from '../../src/render/craftAtlas'
import { createCockpit } from '../../src/render/cockpit'
import { createVehicle } from '../../src/render/vehicle'
import { sampled } from '../../src/render/admission'

afterEach(() => {
  vi.unstubAllGlobals()
})

test('one UV layout per flat triangle with continuous tank wraps, preserving glass, lights and digits', () => {
  const scene = new Scene()
  const ship = createVehicle(scene, undefined, true)
  const cabin = createCockpit(ship.material, ship.cabin)
  const body = scene.getObjectByName('survey craft')!.children[0] as Mesh
  const seen = new Set<number>()
  const glass = new Set<number>()
  const lamps = new Set<number>()
  for (const mesh of [body, cabin.housing]) {
    const material = mesh.material
    if (Array.isArray(material)) throw Error('Unexpected material group')
    expect(sampled(material)).toEqual([ship.atlas!.map])
    const geometry = mesh.geometry
    const uv = geometry.getAttribute('uv')
    const plate = geometry.getAttribute('craftPlate')
    const finish = geometry.getAttribute('finish')
    const index = geometry.getIndex()!
    expect(uv.count).toBe(geometry.getAttribute('position').count)
    expect(index.count).toBeGreaterThan(uv.count)
    let collapsed = 0
    let largestFold = 0
    for (let i = 0; i < index.count; i += 3) {
      const a = index.getX(i),
        b = index.getX(i + 1),
        c = index.getX(i + 2)
      const id = plate.getX(a)
      seen.add(id)
      if (Math.abs(finish.getY(a) - 0.12) < 1e-3) glass.add(id)
      if (finish.getZ(a) > 0.25) lamps.add(id)
      const u = uv.getX(a),
        v = uv.getY(a)
      const ux = uv.getX(b) - u,
        uy = uv.getY(b) - v
      const vx = uv.getX(c) - u,
        vy = uv.getY(c) - v
      if (!(Math.abs(ux * vy - uy * vx) > 1e-10) || plate.getX(b) !== id || plate.getX(c) !== id)
        collapsed++
      if (id === 2) largestFold = Math.max(largestFold, Math.abs(ux), Math.abs(vx))
    }
    expect(collapsed).toBe(0)
    expect(largestFold).toBeLessThan(0.5)
  }
  expect(seen).toEqual(new Set([-1, 0, 1, 2, 3]))
  expect(glass).toEqual(new Set([-1]))
  expect(lamps).toEqual(new Set([-1]))
  expect((cabin.root.getObjectByName('instruments') as Mesh).material).not.toBe(ship.material)
  expect(ship.atlas!.map.colorSpace).toBe(NoColorSpace)
  const release = vi.spyOn(ship.atlas!.map, 'dispose')
  cabin.dispose()
  expect(release).not.toHaveBeenCalled()
  ship.dispose()
  expect(release).toHaveBeenCalledOnce()
})

test('a late response cannot resurrect a retired atlas or request another copy', async () => {
  let respond!: (response: Response) => void
  const pending = new Promise<Response>((resolve) => {
    respond = resolve
  })
  const fetcher = vi.fn(() => pending)
  vi.stubGlobal('fetch', fetcher)
  const atlas = createCraftAtlas()
  expect(fetcher).not.toHaveBeenCalled()
  const done = atlas.request()
  atlas.request()
  expect(fetcher).toHaveBeenCalledOnce()
  const dispose = vi.spyOn(atlas.map, 'dispose')
  atlas.dispose()
  const request = vi.mocked(fetch).mock.calls[0]!
  expect(request[1]!.signal?.aborted).toBe(true)
  respond(new Response(new Uint8Array(readFileSync('public/craft.bin'))))
  await done
  atlas.request()
  expect(fetcher).toHaveBeenCalledOnce()
  expect(atlas.due()).toBe(false)
  expect(atlas.stats()).toEqual({ craftFinish: 'disposed', craftTextureBytes: 0 })
  atlas.dispose()
  expect(dispose).toHaveBeenCalledOnce()
})

test('the loader cancels an oversized stream before reading its unbounded tail', async () => {
  const cancel = vi.fn()
  const response = new Response(
    new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array(524320))
        controller.enqueue(new Uint8Array(1))
      },
      cancel,
    }),
    { headers: { 'Content-Length': '524320' } },
  )
  vi.stubGlobal('fetch', async () => response)
  await expect(readCraft(new AbortController().signal)).rejects.toThrow('Oversize')
  expect(cancel).toHaveBeenCalledOnce()
})

test.each([404, 200])(
  'an unavailable or forged body (%i) keeps the primer and ends retries',
  async (status) => {
    const body = status === 404 ? readFileSync('public/craft.bin') : new Uint8Array(524320)
    const fetcher = vi.fn(async () => new Response(new Uint8Array(body), { status }))
    vi.stubGlobal('fetch', fetcher)
    const atlas = createCraftAtlas()
    const primer = atlas.map.image
    await atlas.request()
    atlas.request()
    expect(fetcher).toHaveBeenCalledOnce()
    expect(atlas.map.image).toBe(primer)
    expect(atlas.stats().craftFinish).toBe('fallback')
    expect(atlas.due()).toBe(false)
    atlas.dispose()
  },
)
