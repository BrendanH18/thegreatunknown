import { Vector3 } from 'three/webgpu'
import { expect, test } from 'vitest'
import { channel, sand } from './noise'
import { crater } from './relief'

const bands = [
  [6, 1, false],
  [7, 5, false],
  [5, 1, true],
  [11, 3, true],
] as const

test('a nearby crater rim and another world cannot inherit an empty sample', () => {
  // Key 86 has a radius 0.32004464 feature at (0.49900, 0.08292, 0.03811).
  // Straddle its diagonal rim with a step smaller than the reuse box on
  // every axis. Key 87 has no feature here.
  const outside = [0.6872425116378131, 0.2711658514815631, 0.22635078800500058] as const
  const inside = [0.6803143084075376, 0.2642376482512876, 0.21942258477472507] as const
  expect(crater(86, ...outside, false)).toBe(0)
  expect(crater(86, ...inside, false)).toBeGreaterThan(0)
  expect(crater(87, ...inside, false)).toBe(0)
  expect(crater(86, ...inside, false)).toBeGreaterThan(0)
})

// With one centre per unit volume in expectation, P[covered] is about
// 1 - exp(-4π E[r³]/3) = 0.058. R2 dropped to zero in entire axial belts.
test.each(bands)('band %i covers both axial and oblique rings', (band, frequency, shield) => {
  const radius = (6371008.4 * frequency) / 480000
  const axes = [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1],
    [1, 2, 3],
  ]
  const means = []
  for (const axis of axes) {
    const w = new Vector3().fromArray(axis).normalize()
    const u = new Vector3(1, -1, 2).cross(w).normalize()
    const v = w.clone().cross(u)
    let total = 0
    const degrees = [9.5, 11, 12.5, 14, 18, 24, 32, 48, 60]
    for (const angle of degrees) {
      const t = (angle * Math.PI) / 180
      let hits = 0
      for (let i = 0; i < 96; i++) {
        const phi = (2 * Math.PI * i) / 96
        const p = w
          .clone()
          .multiplyScalar(radius * Math.cos(t))
          .addScaledVector(u, radius * Math.sin(t) * Math.cos(phi))
          .addScaledVector(v, radius * Math.sin(t) * Math.sin(phi))
        for (let seed = 341; seed < 381; seed++)
          hits += Number(crater(channel(seed, band), p.x, p.y, p.z, shield) !== 0)
      }
      const fraction = hits / (40 * 96)
      expect(fraction).toBeGreaterThan(0.025)
      expect(fraction).toBeLessThan(0.095)
      total += fraction
    }
    means.push(total / degrees.length)
  }
  const oblique = means.pop()!
  for (const axial of means) expect(Math.abs(axial - oblique)).toBeLessThan(0.012)
})

// Test inside individual worlds too. Even a random rotation of R2 would
// leave its original planes empty in the feature generator's own frame.
test.each(bands)('band %i crosses cell planes smoothly in each seed', (band, _, shield) => {
  for (const seed of [341, 342, 7345, 1106]) {
    const key = channel(seed, band)
    // Include the actual planes where the neighbouring cell enters/leaves.
    for (const phase of [0, 0.25, 0.5, 0.323, 1 - 0.323, 0.34, 1 - 0.34]) {
      let hits = 0,
        error = 0,
        peak = 0
      const h = 1e-5
      for (let i = -48; i < 48; i++)
        for (let j = -48; j < 48; j++) {
          const sample = (d: number) => crater(key, phase + d, i + 0.19, j + 0.83, shield)
          const value = sample(0)
          peak = Math.max(peak, Math.abs(value))
          if (value !== 0) hits++
          error = Math.max(error, Math.abs(sample(h) + sample(-h) - 2 * value))
        }
      expect(hits / (96 * 96)).toBeGreaterThan(0.042)
      expect(hits / (96 * 96)).toBeLessThan(0.075)
      expect(error).toBeLessThan(1e-7)
      expect(peak).toBeLessThan(0.323)
    }
  }
})

test('desert grain has no common preferred axis across worlds', () => {
  const energy = [0, 0, 0]
  for (let seed = 341; seed < 469; seed++)
    for (let i = 0; i < 128; i++) {
      const x = i * 0.031,
        y = i * 0.071,
        z = -i * 0.103,
        d = 1e-5
      const value = sand(seed, x, y, z)
      energy[0]! += (sand(seed, x + d, y, z) - value) ** 2
      energy[1]! += (sand(seed, x, y + d, z) - value) ** 2
      energy[2]! += (sand(seed, x, y, z + d) - value) ** 2
    }
  expect(Math.max(...energy) / Math.min(...energy)).toBeLessThan(1.2)
})
