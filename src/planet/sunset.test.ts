import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RedFormat,
  RepeatWrapping,
  SRGBColorSpace,
  Vector3,
  Group,
  PerspectiveCamera,
  Quaternion,
} from 'three/webgpu'
import { expect, test, vi } from 'vitest'
import { bodyRotation } from '../core/frames'
import { solarSystem } from '../universe/sol'
import { createSunset, type SunsetMaps } from './sunset'

const body = solarSystem().bodies.find((b) => b.id === 'earth')!
function map(width: number, red = false) {
  const t = new DataTexture(null, width, width / 2, red ? RedFormat : undefined)
  t.magFilter = LinearFilter
  t.minFilter = LinearMipmapLinearFilter
  t.wrapS = RepeatWrapping
  t.generateMipmaps = true
  return t
}
function setup() {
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
  const adapter = createSunset(body, 4096, inputs, life.signal)
  return { life, inputs, adapter, maps, delivery }
}

test('late imagery cannot win after loss, even when the next generation has been admitted', async () => {
  const a = setup(),
    b = setup()
  const released = vi.spyOn(b.maps.day, 'dispose')
  b.delivery.resolve(b.maps)
  await b.adapter.ready
  expect(a.adapter.current()).toBeUndefined()
  a.life.abort()
  await expect(a.adapter.ready).rejects.toMatchObject({ name: 'AbortError' })
  a.delivery.resolve(a.maps)
  await a.delivery.promise
  expect(a.adapter.current()).toBeUndefined()
  const { root } = b.adapter.current()!
  const scene = new Group()
  scene.add(root)
  const dispose = vi.spyOn(root.material, 'dispose')
  b.life.abort()
  b.adapter.dispose()
  expect(scene.children).toHaveLength(0)
  expect(dispose).toHaveBeenCalledOnce()
  expect(released).not.toHaveBeenCalled()
  expect(b.adapter.current()).toBeUndefined()
})

test('partial sets, invalid mip settings and rejected loans stay invisible', async () => {
  for (const spoil of [
    ({ lights }: SunsetMaps['earth']) => (lights.wrapS = lights.wrapT),
    ({ cloud }: SunsetMaps['earth']) => (cloud.generateMipmaps = false),
    ({ day }: SunsetMaps['earth']) => (day.minFilter = LinearFilter),
    (maps: SunsetMaps['earth']) => Reflect.deleteProperty(maps, 'cloud'),
  ]) {
    const { adapter, maps, delivery } = setup()
    spoil(maps)
    delivery.resolve(maps)
    await expect(adapter.ready).rejects.toThrow('Incompatible Earth maps')
    expect(adapter.current()).toBeUndefined()
  }
  const { adapter, delivery } = setup()
  delivery.reject(Error('lost'))
  await expect(adapter.ready).rejects.toThrow('lost')
  expect(adapter.current()).toBeUndefined()
})

test('one inertial timestamp controls height and elevation, independent of camera roll or translation', async () => {
  const a = setup()
  a.delivery.resolve(a.maps)
  await a.adapter.ready
  const view = a.adapter.current()!
  const sun = { id: 'sun', position: new Vector3(), parent: null, velocity: new Vector3() }
  const primary = { ...sun, id: 'earth', position: new Vector3(-149597870700, 0, 0), parent: sun }
  const observer = { ...sun, id: 'eye', position: new Vector3(), parent: primary }
  const camera = new PerspectiveCamera(52, 1.6, 0.01, 1e9)
  expect(view.root.visible).toBe(false)
  for (const time of [0, 21000, 43000]) {
    const spin = new Quaternion()
    bodyRotation(body, time, spin)
    const local = new Vector3(1, 0, 0).applyQuaternion(spin)
    observer.position.copy(local).multiplyScalar(body.radius + 1.25)
    const frame = { source: sun, primary, observer, camera, time, pixelHeight: 720, allowance: 0 }
    view.update(frame)
    const stats = view.stats()
    expect(stats.height).toBeCloseTo(1.25, 7)
    expect(stats.flux).toBeCloseTo(1, 12)
    expect(stats.elevation).toBeCloseTo(Math.asin(local.x), 12)
    camera.rotateZ(0.93)
    camera.position.set(1e6, 0, -1e6)
    view.update(frame)
    expect(view.stats()).toEqual(stats)
    expect(() => view.update({ ...frame, time: NaN })).toThrow()
    expect(view.root.visible).toBe(false)
    observer.position.setScalar(0)
    expect(() => view.update(frame)).toThrow()
  }
  a.adapter.dispose()
})
