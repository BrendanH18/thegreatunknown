import { expect, test, vi } from 'vitest'
import { type Mesh, PerspectiveCamera, Scene, Vector3 } from 'three/webgpu'
import { createRandom } from '../core'
import { au, sample } from './precision/route'
import { createSky, daylight, dustVolume } from './sky'

const pc = 3.085677581491367e16
const camera = new PerspectiveCamera(51, 1.6, 0.02, 1e14)

test('solar cue follows local stellar flux and partial eclipse at the camera', () => {
  const [source, planet] = sample(400000).session.flight.sources
  const sun = { ...source!.body, radius: 695700000, temperature: 5772 }
  const earth = planet!.body
  const ray = new Vector3(au, 0, 0)
  const down = new Vector3(earth.radius * 2, 0, 0)
  expect(daylight(sun, ray, earth, down)).toBe(0)
  down.y = earth.radius
  expect(daylight(sun, ray, earth, down)).toBeCloseTo(0.5)
  down.x *= -1
  expect(daylight(sun, ray, earth, down)).toBe(1)
  ray.x *= 10
  expect(daylight(sun, ray, sun, ray)).toBeCloseTo(0.01, 8)
  expect(daylight({ ...sun, temperature: 2886 }, ray, earth, down)).toBeCloseTo(0.01 / 16, 8)
})
function star(position: Vector3, absoluteMagnitude = 0, temperature = 6600) {
  return {
    position,
    absoluteMagnitude,
    temperature,
    id: 'test',
    name: '',
    mass: 1,
    spectralClass: '',
  }
}
function setup() {
  const scene = new Scene()
  const sky = createSky(scene, createRandom(42))
  const mesh = scene.getObjectByName('stars') as Mesh
  const ray = mesh.geometry.getAttribute('starRay')
  const tint = mesh.geometry.getAttribute('starLight')
  return { scene, sky, ray, tint }
}

test('apparent V follows inverse square and the magnitude scale without changing tint luminance', () => {
  const { sky, ray, tint } = setup()
  const v = new Vector3(0, 0, -10 * pc)
  sky.setStars([star(v, 0, 3100), star(v.clone().multiplyScalar(2)), star(v, 5, 18000)])
  v.setScalar(0)
  sky.update(new Vector3(), camera, 900, 0)
  expect(ray.getW(0)).toBeCloseTo(1)
  expect(ray.getW(1)).toBeCloseTo(0.25)
  expect(ray.getW(2)).toBeCloseTo(0.01)
  expect(tint.getX(0)).toBeGreaterThan(tint.getZ(0))
  expect(tint.getX(2)).toBeLessThan(tint.getZ(2))
  for (let i = 0; i < 3; i++)
    expect(0.2126 * tint.getX(i) + 0.7152 * tint.getY(i) + 0.0722 * tint.getZ(i)).toBeCloseTo(1)
  sky.dispose()
})

test.each([au, 22000 * pc])('preserves ecliptic bearings and continuous parallax at %d m', (x) => {
  const { sky, ray } = setup()
  const observer = new Vector3(x, 0, 0)
  const v = observer.clone().add(new Vector3(au, 0, -10 * au))
  sky.setStars([star(v), star(observer.clone())])
  const projection = camera.clone()
  for (let i = 0; i <= 20; i++) {
    observer.x = x + i * 0.1 * au
    projection.rotateY(0.03)
    sky.update(observer, projection, 900, 0)
    const offset = new Vector3().fromBufferAttribute(ray, 0)
    expect(offset.x / -offset.z).toBeCloseTo(0.1 - i * 0.01, 6)
    expect(offset.y).toBe(0)
    expect(offset.z).toBeLessThan(0)
    if (i === 0) expect(ray.getW(1)).toBe(0)
  }
  sky.dispose()
})

test('dust repeats independently of parent consumption', () => {
  const random = createRandom(15)
  const a = dustVolume(random)
  random.next()
  const b = dustVolume(random)
  const c = dustVolume(createRandom(16))
  expect(a.image.data!.every((v, i) => v === b.image.data![i])).toBe(true)
  expect(a.image.data!.some((v, i) => v !== c.image.data![i])).toBe(true)
  for (const map of [a, b, c]) map.dispose()
})

test('bounded admission, daylight suppression, batch retirement and idempotent teardown', () => {
  const { sky, scene } = setup()
  const observer = new Vector3()
  const source = star(new Vector3(0, 0, -pc))
  sky.setStars([source])
  expect(() => sky.setStars(Array(16385).fill(source))).toThrow(RangeError)
  sky.update(observer, camera, 900, 1)
  expect(sky.stats()).toMatchObject({ skyStars: 1, skyDraws: 2 })
  expect(sky.stats().skyExposure).toBeLessThan(0.1)
  sky.setStars([])
  sky.update(observer, camera, 900, 0)
  expect(sky.stats()).toMatchObject({ skyStars: 0, skyDraws: 1, skyExposure: 1 })
  const dispose = vi.fn()
  for (const mesh of scene.children as Mesh[]) {
    if (Array.isArray(mesh.material)) throw new Error('Expected a single material')
    expect(mesh.material.depthTest).toBe(true)
    expect(mesh.material.depthWrite).toBe(false)
    mesh.geometry.addEventListener('dispose', dispose)
    mesh.material.addEventListener('dispose', dispose)
  }
  sky.dispose()
  sky.dispose()
  sky.update(observer, camera, 900, 0)
  expect(dispose).toHaveBeenCalledTimes(4)
  expect(scene.children).toHaveLength(0)
  expect(sky.stats()).toMatchObject({ skyDraws: 0, skyTextureBytes: 0, skyBufferBytes: 0 })
})
