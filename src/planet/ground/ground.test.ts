import { expect, test } from 'vitest'
import type { Body, Job } from '../../core/contracts'
import { terrainJob } from '../terrain.worker'
import { groundSurface, kinds } from './relief'
import { cells, header, maxLevel, stride, tileLength } from './tile'

const radius = 6_371_008.4
const seed = 0xffffffff
const surface = groundSurface(() => seed)

function job(key = 'rocky', face = 0, level = 0, x = 0, y = 0, r = radius): Job {
  return { id: 1, key, domain: 'terrain', seed, params: new Float64Array([r, face, level, x, y]) }
}

function vertex(tile: Float64Array, x: number, y: number) {
  const i = header + stride * (x + y * (cells + 1))
  return tile.subarray(i, i + stride)
}

test('all 12 root edges, 8 corners and matching child samples agree exactly', () => {
  const edges = new Map<string, Float64Array[]>()
  for (let face = 0; face < 6; face++) {
    const root = terrainJob(job('rocky', face))
    const child = terrainJob(job('rocky', face, 1, 0, 0))
    for (let y = 0; y <= cells; y++) {
      for (let x = 0; x <= cells; x++) {
        const v = vertex(root, x, y).subarray(3)
        if (x <= cells / 2 && y <= cells / 2)
          expect(vertex(child, 2 * x, 2 * y).subarray(3)).toEqual(v)
        if (x !== 0 && x !== cells && y !== 0 && y !== cells) continue
        const key = v.subarray(0, 3).join()
        const group = edges.get(key) ?? []
        group.push(v)
        edges.set(key, group)
      }
    }
  }
  const groups = [...edges.values()]
  expect(groups.filter((g) => g.length === 3)).toHaveLength(8)
  expect(groups.filter((g) => g.length === 2)).toHaveLength(12 * (cells - 1))
  for (const group of groups) for (const v of group) expect(v).toEqual(group[0])
})

test.each(kinds)(
  '%s uses the synchronous oracle, SI radii, unit normals and blended weights',
  (kind) => {
    const tile = terrainJob(job(kind))
    const body = { kind, radius } as Body
    let submerged = 0
    let min = Infinity
    let max = -Infinity
    for (let j = 0; j <= cells; j++) {
      for (let i = 0; i <= cells; i++) {
        const v = vertex(tile, i, j)
        const x = v[3]!,
          y = v[4]!,
          z = v[5]!
        const floor = v[6]!
        const contact = v[7]!
        min = Math.min(min, floor)
        max = Math.max(max, floor)
        if (floor < contact) submerged++
        expect(contact).toBe(kind === 'ocean' ? Math.max(0, floor) : floor)
        expect(surface.height(body, { x, y, z })).toBe(contact)
        expect(Math.hypot(x, y, z)).toBeCloseTo(1, 14)
        for (let k = 0; k < 3; k++)
          expect(tile[k]! + v[k]!).toBeCloseTo(v[k + 3]! * (radius + floor), 8)
        expect(Math.hypot(v[8]!, v[9]!, v[10]!)).toBeCloseTo(1, 14)
        expect(x * v[8]! + y * v[9]! + z * v[10]!).toBeGreaterThan(0.7)
        expect(v.subarray(11).every((w) => w >= 0 && w <= 1)).toBe(true)
        expect(v[11]! + v[12]! + v[13]!).toBeCloseTo(1, 14)
      }
    }
    expect(submerged).toBeLessThan((cells + 1) ** 2)
    expect(submerged > 0).toBe(kind === 'ocean')
    expect(max - min).toBeGreaterThan(600)
    expect(Math.max(max, -min)).toBeLessThan(14000)
  },
)

test('deepest polar seams keep centimetre detail and normals perpendicular to local slopes', () => {
  const half = 2 ** (maxLevel - 1)
  for (const face of [4, 5]) {
    const a = terrainJob(job('rocky', face, maxLevel, half, half))
    const b = terrainJob(job('rocky', face, maxLevel, half - 1, half))
    const pole = vertex(a, 0, 0)
    expect(pole.subarray(3)).toEqual(vertex(terrainJob(job('rocky', face)), 8, 8).subarray(3))
    expect(pole[5]).toBe(face === 4 ? 1 : -1)
    expect(vertex(a, 8, 8).subarray(0, 3)).toEqual(new Float64Array(3))
    for (let j = 0; j <= cells; j++) {
      const center = vertex(a, 0, j)
      expect(center.subarray(3)).toEqual(vertex(b, cells, j).subarray(3))
      const west = vertex(b, cells - 1, j)
      const east = vertex(a, 1, j)
      const dx = east[0]! + a[0]! - (west[0]! + b[0]!)
      const dy = east[1]! + a[1]! - (west[1]! + b[1]!)
      const dz = east[2]! + a[2]! - (west[2]! + b[2]!)
      expect(dx).toBeCloseTo((4 * radius) / (cells * 2 ** maxLevel), 3)
      expect(dx * center[8]! + dy * center[9]! + dz * center[10]!).toBeCloseTo(0, 4)
      expect(Math.abs(east[6]! - west[6]!)).toBeLessThan(0.1)
    }
  }
})

test('Deimos-scale body retains one shared edge sample from orbit through all levels', () => {
  const body = { kind: 'rocky', radius: 6200 } as Body
  const ref = vertex(terrainJob(job(body.kind, 0, 0, 0, 0, body.radius)), cells, 5).subarray(3)
  expect(ref[3]).toBe(surface.height(body, { x: ref[0]!, y: ref[1]!, z: ref[2]! }))
  expect(Math.abs(ref[3]!)).toBeLessThan(30)
  for (let level = 0; level <= maxLevel; level++) {
    const row = (5 * 2 ** level) / cells
    const tile = terrainJob(job(body.kind, 2, level, 0, Math.floor(row), body.radius))
    expect(vertex(tile, 0, (row % 1) * cells).subarray(3)).toEqual(ref)
  }
})

test('fixed footprint, deterministic regeneration and atomic publication at the last possible tile', () => {
  const last = 2 ** maxLevel - 1
  const input = job('lava', 5, maxLevel, last, last, 1e8)
  const a = terrainJob(input)
  expect(a.byteLength).toBe(32392)
  expect(a.buffer.byteLength).toBe(a.byteLength)
  expect(a.every(Number.isFinite)).toBe(true)
  expect(terrainJob({ ...input, seed: 0 })).not.toEqual(a)
  const shared = new SharedArrayBuffer(8 + tileLength * 8)
  const flags = new Int32Array(shared, 0, 2)
  flags[1] = 1
  const b = terrainJob({ ...input, shared })
  expect(b.byteOffset).toBe(8)
  expect(b.buffer).toBe(shared)
  expect(Atomics.load(flags, 0)).toBe(1)
  expect(flags[1]).toBe(1)
  expect(b).toEqual(a)
  expect(() => terrainJob({ ...input, shared })).toThrow()
  expect(terrainJob(input)).toEqual(a)
})

test('malformed jobs never publish', () => {
  const shared = new SharedArrayBuffer(8 + tileLength * 8)
  for (const input of [
    job('gas'),
    job('rocky', 6),
    job('ice', 0, -1),
    job('ice', 0, maxLevel + 1),
    job('ocean', 1, 1, 2),
    job('rocky', 0, 1, 0, 0.5),
    job('ice', 0, 0, 0, 0, NaN),
    { ...job(), seed: -1 },
    { ...job(), params: new Float64Array() },
  ])
    expect(() => terrainJob({ ...input, shared })).toThrow(RangeError)
  expect(Atomics.load(new Int32Array(shared), 0)).toBe(0)
  expect(() => terrainJob({ ...job(), shared: new SharedArrayBuffer(16) })).toThrow()
})
