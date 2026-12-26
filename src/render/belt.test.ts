import { expect, test, vi } from 'vitest'
import { Group, type Mesh, PerspectiveCamera, Scene, Vector3 } from 'three/webgpu'
import { createRandom } from '../core'
import { createAdmission, sampled } from './admission'
import { createBelt, population } from './belt'
import { au, sample } from './precision/route'
import { createViewport } from './viewport'

const belt = {
  parentId: 'sun',
  inner: 2 * au,
  outer: 3.2 * au,
  inclinationRms: (11.69 * Math.PI) / 180,
}
const mu = 1.32712440018e20
const random = (seed = 8) => createRandom(seed).fork('belt/sun')

test('each preset draws its full prefix and grows the two orbit tables only as needed', () => {
  const camera = new PerspectiveCamera(60, 1.6)
  const scene = new Scene()
  const batch = createBelt(scene, camera, belt, random())
  const ledger = createAdmission(scene, camera)
  const mesh = scene.getObjectByName('asteroid belt') as Mesh
  if (Array.isArray(mesh.material)) throw Error('Expected single tracer material')
  const maps = sampled(mesh.material)
  expect(maps).toHaveLength(2)
  const offset = new Vector3(0, 0, -4 * au)
  const star = new Vector3()
  ledger.begin('low', 800, 600)
  ledger.finish(0)
  expect(ledger.stats()).toMatchObject({ textureBytes: 65536, frameUploadBytes: 0 })
  let resident = 0
  for (const [preset, height, count] of [
    ['low', 600, 2048],
    ['medium', 900, 4096],
    ['ultra', 420, 4096],
    ['high', 900, 8192],
    ['ultra', 900, 16384],
    ['low', 600, 2048],
  ] as const) {
    ledger.begin(preset, 800, height)
    batch.place(offset, star, mu, 0, preset, height)
    ledger.finish(0)
    const upload = count > resident ? count * 32 : 0
    resident = Math.max(resident, count)
    expect(ledger.stats()).toMatchObject({
      geometryBytes: 0,
      textureBytes: resident * 32,
      frameUploadBytes: upload,
      uploadMisses: 0,
    })
    expect(batch.stats()).toMatchObject({ beltParticles: count, beltTextureBytes: resident * 32 })
    expect(mesh.geometry.drawRange.count).toBe(count * 6)
  }
  const release = maps.map((map) => vi.spyOn(map, 'dispose'))
  batch.dispose()
  for (const dispose of release) expect(dispose).toHaveBeenCalledOnce()
  expect(batch.stats()).toMatchObject({ beltTextureBytes: 0, beltSourceBytes: 0 })
  ledger.dispose()
})

test('repeats complete orbit buffers from the same fork and changes them for a different seed', () => {
  const a = population(belt, random())
  const b = population(belt, random())
  const c = population(belt, random(9))
  expect(a.radii).toEqual(b.radii)
  expect(a.p.array).toEqual(b.p.array)
  expect(a.q.array).toEqual(b.q.array)
  expect(a.radii).not.toEqual(c.radii)
  expect(a.p.getX(0)).not.toEqual(c.p.getX(0))
})

test('all preset prefixes cover the annulus with prograde circular bases and the supplied RMS', () => {
  const { p, q, radii } = population(belt, random())
  expect([p.count, q.count]).toEqual([16384, 16384])
  const a = new Vector3()
  const b = new Vector3()
  const normal = new Vector3()
  const centroid = new Vector3()
  let sum = 0
  let error = 0
  for (let i = 0; i < p.count; i++) {
    a.fromBufferAttribute(p, i)
    b.fromBufferAttribute(q, i)
    centroid.add(a)
    normal.crossVectors(a, b).normalize()
    sum += Math.acos(normal.z) ** 2
    error = Math.max(
      error,
      Math.abs(a.length() - 1),
      Math.abs(b.length() - 1),
      Math.abs(a.dot(b)),
      Math.abs(q.getW(i) - (i % radii.length)),
    )
    if ([2048, 4096, 8192, 16384].includes(i + 1)) {
      expect(Math.sqrt(sum / (i + 1))).toBeCloseTo(belt.inclinationRms, 7)
      expect(centroid.length() / (i + 1)).toBeLessThan(0.05)
    }
  }
  expect(error).toBeLessThan(1e-7)
  expect(Math.min(...radii)).toBeGreaterThanOrEqual(belt.inner)
  expect(Math.max(...radii)).toBeLessThanOrEqual(belt.outer)
  expect(Math.max(...radii) - Math.min(...radii)).toBeGreaterThan(0.92 * (belt.outer - belt.inner))
})

test('tracks independent Kepler periods and reversible warp far from J2000', () => {
  const { radii, turns, sample } = population(belt, random())
  const year = 2 * Math.PI * au * Math.sqrt(au / mu)
  for (const i of [0, 120, radii.length - 1]) {
    const r = radii[i]!
    const rotation = turns[i]!
    const period = year * (r / au) ** 1.5
    sample(mu, period / 4)
    expect(rotation.x / r).toBeCloseTo(0, 12)
    expect(rotation.y / r).toBeCloseTo(1, 12)
    sample(4 * mu, period / 4)
    expect(rotation.x / r).toBeCloseTo(-1, 12)
    for (const time of [-1e14, 1e14]) {
      sample(mu, time)
      const before = rotation.clone()
      const step = 100000 / 60
      sample(mu, time + step)
      const delta = Math.atan2(before.cross(rotation), before.dot(rotation))
      expect(delta).toBeCloseTo((2 * Math.PI * step) / period, 8)
      sample(mu, time)
      expect(rotation).toEqual(before)
    }
  }
})

function setup(parentId = 'sun') {
  const scene = new Scene()
  const camera = new PerspectiveCamera(60, 1.6)
  const factory = () => ({ root: new Group(), update() {}, dispose() {}, stats: () => ({}) })
  const viewport = createViewport(scene, camera, factory, {
    belt: { ...belt, parentId },
    random: random(),
  })
  const { session, pose } = sample(400000)
  const parent = session.flight.sources[0]!
  const sources = [{ ...parent, body: { ...parent.body, mu } }]
  const position = new Vector3(0, 0, 4 * au)
  const polar = { ...pose, frame: parent.frame, position, attitude: { x: 0, y: 0, z: 0, w: 1 } }
  const flight = { ...session.flight, sources }
  return { scene, viewport, session: { ...session, flight }, polar }
}

test('hides stale instances on parent loss, culls distant and rear views and disposes both buffers and material', () => {
  const { scene, viewport, session, polar } = setup()
  const mesh = scene.getObjectByName('asteroid belt') as Mesh
  expect(mesh.visible).toBe(false)
  viewport.update(session, polar, 900)
  expect(viewport.stats()).toMatchObject({ beltParticles: 8192, beltDraws: 1 })
  const absent = { ...session, flight: { ...session.flight, sources: [] } }
  viewport.update(absent, polar, 900)
  expect(viewport.stats()).toMatchObject({ beltParticles: 0, beltDraws: 0 })
  viewport.update(session, polar, 450)
  expect(viewport.stats().beltParticles).toBe(4096)
  viewport.update(session, { ...polar, attitude: { x: 1, y: 0, z: 0, w: 0 } }, 900)
  expect(mesh.visible).toBe(false)
  for (const z of [au, 16 * au]) {
    polar.position.z = z
    viewport.update(session, polar, 900)
    expect(mesh.visible).toBe(false)
  }
  if (Array.isArray(mesh.material)) throw new Error('Expected a single batch')
  const maps = sampled(mesh.material)
  expect(maps).toHaveLength(2)
  const release = [mesh.geometry, mesh.material, ...maps].map((node) => vi.spyOn(node, 'dispose'))
  viewport.dispose()
  for (const dispose of release) expect(dispose).toHaveBeenCalledOnce()
  expect(scene.children).toHaveLength(0)
})

test('follows a moving non-root parent across a frame change with a 1e21 m ancestor', () => {
  const { viewport, session, polar } = setup('host')
  const sun = session.flight.sources[0]!
  const host = {
    id: 'host',
    parent: sun.frame,
    position: new Vector3(20 * au, 0, 0),
    velocity: new Vector3(),
  }
  session.flight.sources.push({
    ...sun,
    frame: host,
    body: { ...sun.body, parentId: 'sun', id: 'host' },
  })
  const local = {
    id: 'local/host/1',
    parent: host,
    position: polar.position.clone(),
    velocity: new Vector3(),
  }
  viewport.update(session, { ...polar, frame: local, position: new Vector3() }, 900)
  expect(viewport.stats().beltParticles).toBe(8192)
  polar.position.add(host.position)
  viewport.update(session, polar, 900)
  expect(viewport.stats()).toMatchObject({ beltParticles: 8192, rebases: 2 })
  host.position.x += 20 * au
  viewport.update(session, polar, 900)
  expect(viewport.stats().beltDraws).toBe(0)
  viewport.dispose()
})
