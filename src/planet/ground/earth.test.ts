import { expect, test } from 'vitest'
import { exclusion, facet, padExclusions, patchBytes } from './contact'
import { earthGround, earthRadius as radius, maskBytes } from './earth'
import { earthPatch } from './earthContact'
import { cells, header, stride } from './tile'

// Eastern half land, two exactly known shorelines at 0 and ±180°.
// Uniform caps like the generated data.
const mask = new Uint8Array(maskBytes)
for (let j = 128; j < 3968; j++) mask.fill(255, j * 1024 + 512, j * 1024 + 1024)
mask.fill(255, 3968 * 1024)
const ground = earthGround(mask, 596)

test('east-positive pixel centres, wrapped date line, unambiguous caps and input checks', () => {
  expect(() => earthGround(mask.subarray(1), 0)).toThrow()
  expect(() => earthGround(mask, -1)).toThrow()
  expect(() => ground.tile(new Float64Array([radius + 1, 0, 0, 0, 0]))).toThrow()
  expect(() => ground.tile(new Float64Array([radius, 6, 0, 0, 0]))).toThrow()
  expect(() => ground.height({ x: 0, y: 0, z: 0 })).toThrow()
  for (const x of [-1, 1]) {
    expect(ground.bed(x, 0, 0)).toBe(0)
    expect(ground.bed(x, -0, 0)).toBe(0)
    for (const y of [-1e-8, 1e-8]) {
      const a = Math.sqrt(1 - y * y) * x
      const bed = ground.bed(a, y, 0)
      expect(Math.sign(bed)).toBe(Math.sign(y))
      expect(ground.height({ x: a, y, z: 0 })).toBe(Math.max(0, bed))
    }
  }
  expect(ground.bed(0, 0, 1)).toBeLessThan(0)
  expect(ground.bed(0, 0, -1)).toBeGreaterThan(0)
})

test('one isolated texel survives at its centre and no seed moves the coastline', () => {
  const bits = new Uint8Array(maskBytes)
  const col = 5693,
    row = 1261
  bits[row * 1024 + (col >> 3)] = 1 << (col & 7)
  const lat = Math.PI * (0.5 - (row + 0.5) / 4096)
  for (const seed of [0, 596, 0xffffffff]) {
    const world = earthGround(bits, seed)
    for (const offset of [-1, 0, 1]) {
      const lon = Math.PI * ((col + offset + 0.5) / 4096 - 1)
      const x = Math.cos(lat) * Math.cos(lon),
        y = Math.cos(lat) * Math.sin(lon)
      expect(world.bed(x, y, Math.sin(lat)) > 0).toBe(offset === 0)
      expect(world.dry(x, y, Math.sin(lat))).toBe(false)
    }
  }
})

test('C305 samples, normals and weights agree across all cube joins and child edges', () => {
  const seen = new Map<string, Float64Array>()
  let repeats = 0
  for (let face = 0; face < 6; face++) {
    const tile = ground.tile(new Float64Array([radius, face, 0, 0, 0]))
    const child = ground.tile(new Float64Array([radius, face, 1, 0, 0]))
    for (let j = 0; j <= cells; j++)
      for (let i = 0; i <= cells; i++) {
        const offset = stride * (j * (cells + 1) + i)
        const s = header + offset
        const v = tile.subarray(s + 3, s + stride)
        const x = v[0]!,
          y = v[1]!,
          z = v[2]!
        const key = [x, y, z].join()
        if (seen.has(key)) {
          repeats++
          expect(v).toEqual(seen.get(key))
        }
        seen.set(key, v)
        if (i <= 8 && j <= 8)
          expect(child.subarray(header + 2 * offset + 3, header + 2 * offset + stride)).toEqual(v)
        expect(v[3]).toBe(ground.bed(x, y, z))
        expect(v[4]).toBe(ground.height({ x, y, z }))
        expect(Math.hypot(v[5]!, v[6]!, v[7]!)).toBeCloseTo(1, 13)
        expect(v[8]! + v[9]! + v[10]!).toBeCloseTo(1, 13)
        for (let k = 0; k < 3; k++)
          expect(tile[k]! + tile[s + k]!).toBeCloseTo(v[k]! * (radius + v[3]!), 8)
      }
  }
  expect(repeats).toBe(12 * 15 + 8 * 2)
  const data = ground.tile(new Float64Array([radius, 0, 22, 2 ** 21, 2 ** 21]))
  const gain = (ground.bed(1, 0.25 / radius, 0) - ground.bed(1, -0.25 / radius, 0)) / 0.5
  expect(-data[header + 9]! / data[header + 8]!).toBeCloseTo(gain, 6)
})

test('contact facets clamp submerged vertices and exclude pads even on positive uncertain bed', () => {
  const normal = { x: 0, y: 0, z: 0 }
  for (const y of [0, 0.0001, 1, -1]) {
    const p = earthPatch(ground, { x: Math.sqrt(1 - y * y), y, z: 0 })
    expect(p.vertices.byteLength + p.indices.byteLength + p.excluded.byteLength).toBe(patchBytes)
    if (y > 0) expect(p.height).toBeGreaterThan(6)
    for (const east of [-3, 3])
      for (const north of [-3, 3]) {
        expect(padExclusions(p, east, north) & exclusion.coast).toBe(y === 1 ? 0 : 1)
        const h = facet(p, east, north, normal)
        if (y === 0 && east > 0) expect(h).toBeGreaterThan(0.1)
        if (y < 0 || (y === 0 && east < 0)) expect(h).toBeCloseTo(-9 / radius, 8)
      }
  }
})
