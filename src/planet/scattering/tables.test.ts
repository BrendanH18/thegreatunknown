import { describe, expect, it } from 'vitest'
import { solarSystem } from '../../universe'
import { DataUtils } from 'three/webgpu'
import {
  diffuse,
  diffuseTable,
  directTable,
  horizon,
  profile,
  sampleSun,
  transmission,
  type Profile,
} from './tables'

// Composite Gauss-Legendre, order eight, integrating in the chord frame.
// Deliberately separate geometry, density evaluation and quadrature.
function oracle(p: Profile, h: number, mu: number) {
  const impact = (p.radius + h) * Math.sqrt(1 - mu * mu)
  const first = mu * (p.radius + h),
    last = Math.sqrt(Math.max(0, (p.radius + p.top) ** 2 - impact ** 2))
  const tau = [0, 0, 0]
  const half = (last - first) / 512
  for (let j = 0; j < 256; j++) {
    for (const [x, w] of [
      [0.1834346424956498, 0.362683783378362],
      [0.525532409916329, 0.3137066458778873],
      [0.7966664774136267, 0.2223810344533745],
      [0.9602898564975363, 0.1012285362903763],
    ] as const) {
      for (const sign of [-1, 1]) {
        const z = Math.hypot(impact, first + (2 * j + 1 + x * sign) * half) - p.radius
        const ozone = Math.max(0, Math.min(z - 10000, 40000 - z) / 15000)
        for (let c = 0; c < 3; c++) {
          tau[c]! +=
            w *
            half *
            (p.gas[c]! / Math.exp(z / p.scale) +
              p.aerosol[c]! / Math.exp(z / p.height) +
              p.ozone[c]! * ozone)
        }
      }
    }
  }
  return tau.map((t) => Math.exp(-t))
}

for (const id of ['earth', 'mars', 'titan']) {
  const p = profile(solarSystem().bodies.find((b) => b.id === id)!)
  describe(id, () => {
    const table = directTable(p)
    const buf = new Float64Array(3)
    it('bounds extinction and preserves the vacuum and zero-length limits', () => {
      expect(transmission(p, p.top, 1)).toEqual([1, 1, 1])
      const zero = [0, 0, 0] as const
      expect(transmission({ ...p, gas: zero, aerosol: zero, ozone: zero }, 0, 0)).toEqual([1, 1, 1])
      expect(table.every((t) => t >= 0 && t <= 1)).toBe(true)
      expect(transmission(p, 0, 1)[0]).toBeGreaterThan(transmission(p, 0, 0)[0])
      expect(sampleSun(p, table, 0, -0.01, buf)).toEqual(new Float64Array(3))
      if (id === 'earth') {
        const noOzone = transmission({ ...p, ozone: zero }, 0, 1)
        const beam = transmission(p, 0, 1)
        expect(-Math.log(beam[1] / noOzone[1])).toBeCloseTo(1.881e-6 * 15000, 5)
      }
    })
    it('matches independent slant columns including the grazing limit', () => {
      let maxColumn = 0,
        maxLut = 0,
        maxJump = 0
      const packed = table.map((x) => DataUtils.fromHalfFloat(DataUtils.toHalfFloat(x)))
      for (const h of [0, 2, 1200, 8500, 25000, 40000, p.top * 0.76, p.top]) {
        const low = horizon(p.radius, h)
        const tangent = sampleSun(p, packed, h, low, buf).slice()
        const near = sampleSun(p, packed, h, low + 1e-8, buf)
        for (let c = 0; c < 3; c++) maxJump = Math.max(maxJump, Math.abs(tangent[c]! - near[c]!))
        if (h > 0) {
          const inward = sampleSun(p, packed, h, -1e-8, buf).slice()
          const outward = sampleSun(p, packed, h, 1e-8, buf)
          for (let c = 0; c < 3; c++) expect(Math.abs(inward[c]! - outward[c]!)).toBeLessThan(1e-6)
        }
        for (const f of [0, 0.00001, 0.00031, 0.0012, 0.008, 0.032, 0.1, 0.47, 1]) {
          const mu = Math.min(1, low + (1 - low) * f)
          const t = oracle(p, h, mu),
            raw = transmission(p, h, mu)
          const lut = sampleSun(p, packed, h, mu, buf)
          for (let c = 0; c < 3; c++) {
            maxColumn = Math.max(maxColumn, Math.abs(t[c]! - raw[c]!))
            maxLut = Math.max(maxLut, Math.abs(t[c]! - lut[c]!))
          }
        }
      }
      console.log({ id, maxColumn, maxLut, maxJump })
      expect(maxColumn).toBeLessThan(0.002)
      expect(maxLut).toBeLessThan(0.004)
      expect(maxJump).toBeLessThan(0.000001)
    })
    it('measures diffuse convergence and preserves night', () => {
      let peak = 0,
        maxError = 0
      const initial = diffuseTable(p, table)
      for (const h of [0, p.scale, 2 * p.scale]) {
        for (const mu of [-0.1, 0, 0.2, 1]) {
          const coarse = diffuse(p, table, h, mu, 6, 32, initial)
          const refined = diffuse(p, table, h, mu, 16, 96, initial)
          for (let c = 0; c < 3; c++) {
            peak = Math.max(peak, refined[c]!)
            maxError = Math.max(maxError, Math.abs(coarse[c]! - refined[c]!))
          }
        }
      }
      console.log({ id, peak, maxError })
      expect(diffuse(p, table, 0, -1, 6, 32, initial)).toEqual(new Float64Array(3))
      expect(peak).toBeGreaterThan(0)
      expect(maxError / peak).toBeLessThan(0.12)
    })
  })
}
