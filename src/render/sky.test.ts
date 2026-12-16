import { expect, test, vi } from 'vitest'
import { Group, type Mesh, PerspectiveCamera, Scene, Vector3 } from 'three/webgpu'
import { createRandom } from '../core'
import { au, sample } from './precision/route'
import { createSky, daylight, dustVolume } from './sky'
import { createViewport } from './viewport'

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

test('a full batch translates through one uniform, with a bounded rebase on close approach', () => {
  const { sky, ray } = setup()
  const eye = new Vector3()
  const far = star(new Vector3(pc, 0, -pc))
  const near = star(new Vector3(0, 0, -100 * au))
  const corner = new Vector3(74, 46, -100).multiplyScalar(au)
  sky.setStars([near, star(corner), ...Array<typeof far>(16382).fill(far)])
  sky.update(eye, camera, 900, 0)
  const focal = 450 * camera.projectionMatrix.elements[5]
  const travel = new Vector3(2, -3, 4).setLength(au)
  for (let i = 1; i <= 100; i++) {
    eye.copy(travel).multiplyScalar(i / 100)
    sky.update(eye, camera, 900, 0)
    expect(sky.stats().skyUploadBytes).toBe(0)
    expect(sky.stats().skyTranslationErrorPx).toBeGreaterThan(0)
    expect(sky.stats().skyTranslationErrorPx).toBeLessThan(0.01)
    // Isolate the subtraction bound from sampling and half-float rounding.
    const translated = (a: number, d: number) => Math.fround(a - Math.fround(d / (1000 * pc)))
    const x = translated(ray.getX(1), eye.x)
    const y = translated(ray.getY(1), eye.y)
    const z = translated(ray.getZ(1), eye.z)
    const exact = corner.clone().sub(eye)
    const error = focal * Math.hypot(x / z - exact.x / exact.z, y / z - exact.y / exact.z)
    expect(error).toBeLessThan(sky.stats().skyTranslationErrorPx)
  }
  // Cumulative displacement, even on a stationary final frame.
  eye.set(4 * au, 0, 0)
  sky.update(eye, camera, 900, 1)
  expect(sky.stats().skyUploadBytes).toBe(262144)
  expect(ray.getX(0) / -ray.getZ(0)).toBeCloseTo(-0.04, 7)
  sky.update(eye, camera, 900, 0)
  expect(sky.stats().skyUploadBytes).toBe(0)
  eye.x += au
  sky.update(eye, camera, 200000, 0)
  expect(sky.stats().skyUploadBytes).toBe(262144)
  sky.dispose()
})

test('invalid replacements preserve both buffers, even across a subsequent rebase', () => {
  const { sky, ray, tint } = setup()
  const observer = new Vector3()
  const cool = star(new Vector3(0, 0, -au), 1, 3000)
  const hot = star(new Vector3(au, au, -au), 2, 20000)
  sky.setStars([cool])
  sky.update(observer, camera, 900, 0)
  for (const bad of [
    { ...hot, absoluteMagnitude: -Infinity },
    { ...hot, temperature: NaN },
    { ...hot, position: new Vector3(1, NaN, 0) },
  ])
    expect(() => sky.setStars([hot, bad])).toThrow(RangeError)
  observer.x = au
  sky.update(observer, camera, 900, 0)
  expect(sky.stats()).toMatchObject({ skyRejectedBatches: 3, skyStars: 1 })
  expect(ray.getX(0) / -ray.getZ(0)).toBeCloseTo(-1)
  expect(tint.getX(0)).toBeGreaterThan(tint.getZ(0))
  sky.setStars([hot])
  sky.update(observer, camera, 900, 0)
  expect(ray.getX(0)).toBe(0)
  expect(tint.getX(0)).toBeLessThan(tint.getZ(0))
  sky.dispose()
})

test('a bad immutable feed publication is rejected once and the next one is drawn', () => {
  const { session, pose } = sample(400000)
  const source = star(new Vector3(0, 0, -pc))
  let batch = [source]
  const view = createViewport(
    new Scene(),
    camera.clone(),
    () => ({
      root: new Group(),
      update() {},
      dispose() {},
      stats: () => ({}),
    }),
    undefined,
    { random: createRandom(17), sample: () => batch },
  )
  view.update(session, pose, 900)
  batch = Array<typeof source>(16385).fill(source)
  for (let i = 0; i < 3; i++) {
    pose.position.x += 1000
    view.update(session, pose, 900)
    expect(view.stats()).toMatchObject({ skyStars: 1, skyRejectedBatches: 1, skyUploadBytes: 0 })
  }
  batch = [source, star(new Vector3(pc, 0, 0))]
  view.update(session, pose, 900)
  expect(view.stats()).toMatchObject({ skyStars: 2, skyRejectedBatches: 1, skyUploadBytes: 524288 })
  view.dispose()
})
