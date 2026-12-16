import { Vector3 } from 'three/webgpu'
import { expect, test } from 'vitest'
import { earthGround, earthRadius as R, maskBytes } from './earth'
import { reliefMask, reliefSpan, verifyRelief } from './earthRelief'
import { cells, header, stride } from './tile'

const seed = 596
// Known quadratic shoreline through +X. Only the eastern half is solid.
const bits = new Uint8Array(maskBytes)
for (let j = 128; j < 3968; j++) bits.fill(255, 1024 * j + 512, 1024 * j + 1024)
const oracle = earthGround(bits, seed)
const job = {
  domain: 'terrain',
  key: 'ocean',
  id: 1,
  seed,
  params: new Float64Array([R, 0, 12, 2048, 2048]),
} as const

test('a structurally valid substitute mask cannot claim C905 registration', async () => {
  await expect(reliefMask(bits)).rejects.toThrow('digest')
  await expect(reliefMask(bits.subarray(1))).rejects.toThrow('bits')
})

test('a transferred cut must match the surface owner, address and seam samples', () => {
  const tile = oracle.tile(job.params)
  verifyRelief(oracle, job, tile)
  expect(() => verifyRelief(oracle, { ...job, seed: seed + 1 }, tile)).toThrow()
  expect(() => verifyRelief(oracle, job, earthGround(bits, seed + 1).tile(job.params))).toThrow()
  expect(() =>
    verifyRelief(oracle, job, oracle.tile(new Float64Array([R, 0, 12, 2047, 2048]))),
  ).toThrow()
  expect(() => verifyRelief(oracle, job, tile.slice(1))).toThrow()
  for (const edge of [4, 7 * (cells + 1), cells * (cells + 1) + 6, 3 * (cells + 1) + cells]) {
    for (const k of [0, 3, 6, 7]) {
      const changed = tile.slice()
      const index = header + stride * edge + k
      changed[index] = changed[index]! + 0.001
      expect(() => verifyRelief(oracle, job, changed)).toThrow('Unregistered')
    }
  }
})

test('water remains signed in the mesh, clamped only in the eye check', () => {
  const sea = new Vector3(0, -1, 0)
  const dry = new Vector3(0, 1, 0)
  expect(oracle.bed(0, -1, 0)).toBeLessThan(-30)
  expect(oracle.height(sea)).toBe(0)
  const water = { ...job, params: new Float64Array([R, 3, 14, 8192, 8192]) }
  const tile = oracle.tile(water.params)
  verifyRelief(oracle, water, tile)
  expect(tile[header + 6]).toBeLessThan(0)
  expect(tile[header + 7]).toBe(0)
  tile[header + 6] = 0
  expect(() => verifyRelief(oracle, water, tile)).toThrow('Unregistered')
  expect(reliefSpan(oracle, sea, -10, 0.02)).toBe('submerged')
  expect(reliefSpan(oracle, sea, 5, 0.02)).toBe('clearance')
  expect(reliefSpan(oracle, sea, 7, 0.02)).toBe('local')
  expect(reliefSpan(oracle, dry, oracle.height(dry) + 6, 0.02)).toBe('clearance')
  expect(reliefSpan(oracle, dry, 5000, 0.02)).toBe('local')
  expect(reliefSpan(oracle, dry, 5001, 0.02)).toBe('smooth')
  expect(reliefSpan(oracle, new Vector3(0, 0, -1), 800, 0.02)).toBe('polar')
})
