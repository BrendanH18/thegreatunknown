import { Triangle, Vector3 } from 'three/webgpu'
import { expect, test } from 'vitest'
import { exclusion, facet, padExclusions, patchBytes, preparePatch, type Patch } from './contact'
import { floorHeight } from './relief'

const radius = 6371008.4
const axis = new Vector3(1, -0.1795714285714286, 0).normalize()

function build(kind: string, seed: number, direction: Vector3, r = radius) {
  const job = preparePatch(kind, r, seed, direction)
  let patch: Patch | null = null
  for (let i = Math.ceil(job.stats().total / 128); i && !patch; i--) patch = job.advance(128)
  if (!patch) throw Error('Incomplete patch')
  expect(job.stats().completed).toEqual(job.stats().total)
  expect(() => job.advance(1)).toThrow(/delivered/)
  return patch
}

test('reject invalid requests and cancel without publishing partial faces', () => {
  for (const r of [6200, 1e8, NaN]) expect(() => preparePatch('ice', r, 0, axis)).toThrow()
  expect(() => preparePatch('gas', radius, 0, axis)).toThrow()
  expect(() => preparePatch('rocky', radius, -1, axis)).toThrow()
  expect(() => preparePatch('ocean', radius, 0, new Vector3())).toThrow()
  const job = preparePatch('ice', radius, 7345, axis)
  for (const n of [NaN, 0, 0.5, 129]) expect(() => job.advance(n)).toThrow()
  for (let i = 0; i < 150; i++) expect(job.advance(127)).toBeNull()
  job.cancel()
  expect(() => job.advance(1)).toThrow(expect.objectContaining({ name: 'AbortError' }))
  expect(job.stats().completed).toBe(150 * 127)
})

function expand(p: Patch, x: number, y: number, z: number) {
  return new Vector3()
    .copy(p.up)
    .multiplyScalar(p.radius + p.height + z)
    .addScaledVector(p.east, x)
    .addScaledVector(p.north, y)
}

test('quarter-metre polar mesh covers 1024 m² with upward normals and effective radii', () => {
  const p = build('rocky', 341, new Vector3(0, 0, -1), 1e6)
  expect(p.east.y).toBe(1)
  expect(p.north.x).toBe(1)
  const { vertices: v, indices: t, excluded: e } = p
  expect(v.byteLength + t.byteLength + e.byteLength).toBe(patchBytes)
  let area = 0,
    min = Infinity,
    max = 0
  const tri = new Triangle(),
    n = new Vector3(),
    center = new Vector3()
  for (let i = 0; i < t.length; i += 3) {
    tri.a.fromArray(v, 3 * t[i]!)
    tri.b.fromArray(v, 3 * t[i + 1]!)
    tri.c.fromArray(v, 3 * t[i + 2]!)
    tri.getMidpoint(center)
    const z = facet(p, center.x, center.y, n)
    const normal = tri.getNormal(new Vector3())
    min = Math.min(min, normal.z)
    area += tri.getArea() * normal.z
    max = Math.max(max, Math.abs(z - center.z), normal.distanceTo(n))
    const a = tri.a
    const point = expand(p, a.x, a.y, a.z)
    const h = point.length() - p.radius
    point.normalize()
    max = Math.max(
      max,
      Math.abs(h - floorHeight('rocky', p.radius, p.seed, point.x, point.y, point.z)),
    )
  }
  expect(min).toBeGreaterThan(0.9)
  expect(area).toBeCloseTo(1024, 8)
  expect(max).toBeLessThan(1e-6)
  expect(() => facet(p, 16, 0, n)).toThrow()
  expect(() => padExclusions(p, 15.75, 0)).toThrow()
  expect(() => padExclusions(p, 0, NaN)).toThrow()
})

test('exclude mixed shore faces, unresolved contact, lava and a steep ice wall', () => {
  const shore = build('ocean', 596, new Vector3(1, 0.2804020177673173, 1).normalize())
  expect(padExclusions(shore, 0, 0)).toBe(exclusion.coast | exclusion.undersampled)
  expect(shore.excluded.every((mask) => mask & exclusion.coast)).toBe(true)
  expect(facet(shore, -3, 0, new Vector3())).toBeCloseTo(-9 / (2 * radius), 8)
  expect(facet(shore, 3, 0, new Vector3())).toBeGreaterThan(0.1)
  const dry = build('ocean', 596, new Vector3(1, -0.83276, 1).normalize())
  expect(padExclusions(dry, 0, 0) & exclusion.coast).toBe(0)
  expect(build('lava', 3695, axis).excluded.every((mask) => mask & exclusion.lava)).toBe(true)
  const cliff = build(
    'ice',
    7345,
    new Vector3(1, 0.7555110220440882, -0.9534372501998402).normalize(),
  )
  expect(padExclusions(cliff, 0, 0)).toBe(exclusion.steep)
})

// Distance from the same spherical pad to every triangle, independent of
// the height lookup and diagonal convention. No rigid solver or pose snap.
function clearance(p: Patch, bodyPoint: Vector3) {
  const d = bodyPoint.clone().sub(expand(p, 0, 0, 0))
  const center = new Vector3(d.dot(p.east), d.dot(p.north), d.dot(p.up))
  expect(padExclusions(p, center.x, center.y)).toBe(0)
  const tri = new Triangle(),
    near = new Vector3()
  let gap = Infinity
  for (let i = 0; i < p.indices.length; i += 3) {
    tri.a.fromArray(p.vertices, 3 * p.indices[i]!)
    tri.b.fromArray(p.vertices, 3 * p.indices[i + 1]!)
    tri.c.fromArray(p.vertices, 3 * p.indices[i + 2]!)
    gap = Math.min(gap, tri.closestPointToPoint(center, near).distanceTo(center) - 0.25)
  }
  return gap
}

test('a loaded A015 stance stays in contact after a fractional ENU re-anchor', () => {
  const p = build('ice', 7345, axis)
  const next = build('ice', 7345, expand(p, 1.37, -2.19, 0).normalize())
  // Static trial only. Fit the small-angle balance plane of four identical
  // vertical springs under 12 t. Keep every body-fixed centre during swap.
  const weight = 12000 * 9.81,
    stiffness = 6e7
  const pads = [-3, 3].flatMap((x) =>
    [-3, 3].map((y) => ({ x, y, h: facet(p, x, y, new Vector3()) })),
  )
  const mean = pads.reduce((sum, a) => sum + a.h, 0) / 4
  const east = pads.reduce((sum, a) => sum + a.h * a.x, 0) / 36
  const north = pads.reduce((sum, a) => sum + a.h * a.y, 0) / 36
  let initial = 0,
    replaced = 0
  for (const { x, y } of pads) {
    const com = 8 + mean - weight / (4 * stiffness)
    const point = expand(p, x, y, com - 7.75 + x * east + y * north)
    const before = clearance(p, point),
      after = clearance(next, point)
    initial -= before * stiffness
    replaced -= after * stiffness
    expect(before).toBeLessThan(0)
    expect(after).toBeLessThan(0)
    expect(Math.min(before, after)).toBeGreaterThan(-0.001)
    expect(Math.abs(before - after)).toBeLessThan(0.0001)
  }
  expect(Math.abs(initial / weight - 1)).toBeLessThan(0.05)
  expect(Math.abs(replaced / weight - 1)).toBeLessThan(0.1)
})
