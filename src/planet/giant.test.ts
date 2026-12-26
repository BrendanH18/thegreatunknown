import { expect, it, vi } from 'vitest'
import { Group, Mesh, Quaternion, Vector3 } from 'three/webgpu'
import { bodyRotation, createRandom } from '../core'
import { createEphemeris } from '../physics'
import { createVoyage, solarSystem } from '../universe'
import { starsJob } from '../universe/stars.worker'
import { circulation, giant } from './giant'
import { sampled } from '../render/admission'
import type { StarSystem, Body } from '../core/contracts'

const sol = solarSystem()
const axis = new Vector3(0, 0, 1)
const gas = (id: string) => sol.bodies.find((b) => b.id === id)!
function check(system: StarSystem, b: Body) {
  const snapshot = JSON.stringify(system)
  const tree = createEphemeris(system)
  const primary = system.bodies[0]!
  const m = giant(b, false, primary)
  const p = circulation(b)
  const view = new Vector3(0, 0, 2 * b.radius)
  const light = new Vector3()
  const q = new Quaternion()
  const parent = new Group()
  parent.add(m.root)
  const calls = []
  expect(m.root.children).toHaveLength(b.rings ? 2 : 1)
  for (const mesh of m.root.children) {
    if (!(mesh instanceof Mesh)) throw Error('Missing giant mesh')
    calls.push(vi.spyOn(mesh.geometry, 'dispose'), vi.spyOn(mesh.material, 'dispose'))
    expect(mesh.scale.toArray()).toEqual(Array(3).fill(b.radius))
    if (mesh !== m.root.children[0]) {
      expect(mesh.geometry.parameters.innerRadius * b.radius).toBeCloseTo(b.rings![0], 5)
      expect(mesh.geometry.parameters.outerRadius * b.radius).toBeCloseTo(b.rings![1], 5)
      expect(mesh.quaternion.w).toBe(1)
    }
  }
  const nearGlobe = m.root.children[0] as Mesh
  if (Array.isArray(nearGlobe.material)) throw Error('Expected a single weather material')
  const maps = sampled(nearGlobe.material)
  expect(maps).toHaveLength(1)
  calls.push(vi.spyOn(maps[0]!, 'dispose'))
  const samples = []
  for (const t of [1200, 1200, 1e11, -1e11, 0, 1200]) {
    tree.sample(t)
    bodyRotation(b, t, q)
    m.root.quaternion.copy(q)
    const r = new Vector3().copy(tree.frame(b.id).position)
    const inverse = q.clone().invert()
    light.copy(r).negate().normalize().applyQuaternion(inverse)
    const previous = light.clone()
    m.update(view, light, t, 180)
    const state = m.stats()
    expect(state.maps).toBe(1)
    expect(view.z).toBe(2 * b.radius)
    expect(light.equals(previous)).toBe(true)
    expect(m.root.quaternion.equals(q)).toBe(true)
    expect(axis.clone().applyQuaternion(q).distanceTo(b.pole)).toBeLessThan(1e-12)
    const energy =
      primary.id === 'sun'
        ? 1
        : (primary.temperature / 5772) ** 4 * (primary.radius / 695700000) ** 2
    expect(state.flux).toBeCloseTo(energy * (149597870700 / r.length()) ** 2, 10)
    expect(Math.sin(state.storm)).toBeCloseTo(Math.sin(p.longitude + t * p.drift), 9)
    samples.push(state)
  }
  expect(samples[0]).toEqual(samples[1])
  expect(samples.at(-1)).toEqual(samples[0])
  expect(samples[2]).not.toEqual(samples[3])
  const globe = m.root.children[0] as Mesh
  const near = globe.material
  for (const [diameter, weight] of [
    [166, 1],
    [111, 0.5],
    [56, 0],
    [2, 0],
  ] as const) {
    m.update(view, light, 0, diameter)
    expect(m.stats().detail).toBeCloseTo(weight)
    expect(globe.material === near).toBe(diameter > 56)
  }
  if (Array.isArray(globe.material)) throw Error('Expected one globe material')
  expect(sampled(globe.material)).toHaveLength(0)
  calls.push(vi.spyOn(globe.material, 'dispose'))
  expect(() => m.update(view, light, NaN)).toThrow()
  expect(() => m.update(view, new Vector3(), 0)).toThrow()
  m.dispose()
  m.dispose()
  expect(m.stats().maps).toBe(0)
  expect(parent.children.length).toBe(0)
  expect(() => m.update(view, light, 0)).toThrow()
  for (const call of calls) expect(call).toHaveBeenCalledOnce()
  expect(JSON.stringify(system)).toEqual(snapshot)
}
for (const id of ['jupiter', 'saturn', 'uranus', 'neptune'])
  it(id + ' preserves pose, flux, reversibility, LOD and ownership', () => check(sol, gas(id)))

it('culls only the edge-on sheet and restores it on either side of the ring plane', () => {
  const body = gas('jupiter')
  const model = giant(body, false)
  const [globe, ring] = model.root.children
  const camera = new Vector3(1000 * body.radius, 0, 0)
  try {
    for (const z of [0, body.radius, 0, -body.radius, 0]) {
      camera.z = z
      model.update(camera, axis, 0, 540)
      expect(globe!.visible).toBe(true)
      expect(ring!.visible).toBe(z !== 0)
    }
  } finally {
    model.dispose()
  }
})

it('keeps the retrograde pole convention and adds only the relative drift', () => {
  const b = gas('uranus'),
    p = circulation(b)
  expect(b.spinRate).toBeLessThan(0)
  expect(p.equator).toBeGreaterThan(0)
  expect(p.flank).toBeLessThan(0)
  expect(circulation(gas('jupiter')).curl).toBeGreaterThan(0)
  const dt = 900
  const longitude = (t: number) => {
    const q = new Quaternion()
    bodyRotation(b, t, q)
    const m = giant(b, true)
    m.root.quaternion.copy(q)
    m.update(new Vector3(2 * b.radius, 0, 0), axis, t)
    const a = m.stats().storm
    m.dispose()
    return new Vector3(Math.cos(a), Math.sin(a), 0).applyQuaternion(q)
  }
  const a = longitude(0),
    c = longitude(dt)
  const delta = Math.atan2(a.clone().cross(c).dot(b.pole), a.dot(c))
  expect(delta).toBeCloseTo((b.spinRate + p.drift) * dt, 12)
})

it('uses actual distinct seeded systems and requires their own light source', async () => {
  const v = await createVoyage(
    'sandbox',
    0,
    createRandom(0),
    { submit: async (job) => starsJob(job), stats: () => ({}), dispose() {} },
    new AbortController().signal,
  )
  try {
    const found = []
    for (const [x, k] of [
      [13, 4],
      [17, 3],
    ] as const) {
      const star = (await v.cell(x, 0, 1))[0]!
      const system = v.system(star)
      const b = system.bodies.find((b) => b.id === star.id + '/disk/p' + k)!
      expect(() => giant(b, true)).toThrow()
      expect(() => giant(b, true, sol.bodies[0])).toThrow()
      check(system, b)
      found.push(circulation(b))
    }
    expect(found[0]!.seed).not.toBe(found[1]!.seed)
  } finally {
    v.dispose()
  }
})
