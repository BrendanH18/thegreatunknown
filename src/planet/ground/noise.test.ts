import { expect, test } from 'vitest'
import { channel, lattice, noise, simplex } from './noise'
import { floorHeight, kinds, scale } from './relief'

test('gradient reuse respects simplex rank, cell, band and world changes', () => {
  const origin = [0.08, 0.16, 0.24] as const
  const points = [
    origin,
    [0.08, 0.24, 0.16],
    [0.16, 0.08, 0.24],
    [0.16, 0.24, 0.08],
    [0.24, 0.08, 0.16],
    [0.24, 0.16, 0.08],
    origin,
    [1.08, 0.16, 0.24],
    origin,
    [0.08, 1.16, 0.24],
    origin,
    [0.08, 0.16, 1.24],
  ] as const
  const cold = points.map(([x, y, z]) => {
    simplex(101, x, y, z)
    return simplex(102, x, y, z)
  })
  expect(points.map(([x, y, z]) => simplex(102, x, y, z))).toEqual(cold)
  expect(simplex(101, ...origin)).not.toBe(simplex(102, ...origin))
  const a = noise(341, 32, 0, 0, 0)
  const b = noise(342, 32, 0, 0, 0)
  expect(a).not.toBe(b)
  noise(341, 33, 0, 0, 0) // same cache slot as 32
  expect(noise(341, 32, 0, 0, 0)).toBe(a)
  expect(noise(342, 32, 0, 0, 0)).toBe(b)
})

test('the old 1553-cell translation, seed offsets and octave shifts no longer copy the field', () => {
  const [a, b, c] = [569, 1097, 940] as const
  expect((73856093 * a + 19349663 * b + 83492791 * c) >>> 0).toBe(0)
  const bands = [0, 1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 8, 32, 128, 512, 2048, 8192, 32768]
  const keys = new Set<number>()
  for (const seed of [0, 1, 341, 342, 0xffffffff]) {
    for (const band of bands) {
      const key = channel(seed, band)
      keys.add(key)
      let agreement = 0
      for (let i = -256; i < 256; i++) {
        const j = i * i,
          k = 1 - i
        const h = lattice(key, i, j, k)
        agreement += Number(h >>> 24 === lattice(key, i + a, j + b, k + c) >>> 24)
      }
      expect(agreement).toBeLessThan(16)
    }
  }
  expect(keys.size).toBe(bands.length * 5)
  // The same translation at the old wavelengths, in continuous coordinates.
  for (const f of [2048, 32768]) {
    let energy = 0,
      cross = 0
    for (let i = 0; i < 4096; i++) {
      const x = i * 1.37,
        y = -i * 0.71,
        z = i % 31
      const n = noise(341, f, x, y, z)
      const other = noise(341, f, x + a, y + b, z + c)
      energy += n * n
      cross += n * other
    }
    expect(Math.abs(cross / energy)).toBeLessThan(0.08)
  }
})

test('values and first derivatives meet at simplex rank ties and skew cell faces', () => {
  for (const [x, y, z] of [
    [0.31, 0.31, 0.12],
    [-0.2, 0.4, 0.4],
    [0.24, 0.24, 0.24],
    [0.25, -0.875, -0.125],
  ] as const) {
    const value = (t: number) => simplex(123, x + t, y - t, z + 2 * t)
    const h = 1e-5
    const left = (3 * value(0) - 4 * value(-h) + value(-2 * h)) / (2 * h)
    const right = (4 * value(h) - value(2 * h) - 3 * value(0)) / (2 * h)
    expect(left).toBeCloseTo(right, 6)
  }
})

// Bound an entire simplex, independently of the random directions. Split
// the ordered skew cube into boxes. Unskew contracts along (1,1,1) and
// preserves transverse lengths, so a box radius also bounds world distance.
test('compact gradient lobes respect the C405 height and C805 shore envelopes', () => {
  const n = 64,
    dr = Math.sqrt(3) / (2 * n)
  let amplitude = 0,
    gradient = 0
  for (let i = 0; i < n; i++)
    for (let j = 0; j <= i; j++)
      for (let k = 0; k <= j; k++) {
        let h = 0,
          g = 0
        for (let corner = 0; corner < 4; corner++) {
          const x = (i + 0.5) / n - Number(corner >= 1)
          const y = (j + 0.5) / n - Number(corner >= 2)
          const z = (k + 0.5) / n - Number(corner >= 3)
          const shift = (x + y + z) / 6
          const r = Math.hypot(x - shift, y - shift, z - shift)
          const lo = Math.min(1, 2 * Math.max(0, r - dr) ** 2)
          const hi = Math.min(1, 2 * (r + dr) ** 2)
          // t=2r². Maximise r(1-t)^4 and both radial and tangent
          // eigenvalue magnitudes of the derivative over [lo,hi].
          const t = Math.max(lo, Math.min(hi, 1 / 9))
          const u = Math.max(lo, Math.min(hi, 1 / 3))
          h += Math.sqrt(t / 2) * (1 - t) ** 4
          g += Math.max((1 - lo) ** 4, (9 * u - 1) * (1 - u) ** 3)
        }
        amplitude = Math.max(amplitude, 5 * h)
        gradient = Math.max(gradient, 5 * g)
      }
  expect(amplitude).toBeLessThan(1)
  expect(gradient).toBeLessThan(6)
  const erosion = (3000 * 1.65) / 6
  const hot = 2600 + 625 + 1200 + (19000 + 7400 + 3700 * 1.2) * 0.323
  expect(Math.max(hot, 6900 + 2350 + 2900) + erosion).toBeLessThan(16000)
  const warp = 1 + Math.sqrt(3) * 0.22 * 0.65 * 6
  const fold = 1.65 + Math.sqrt(3) * 0.105 * 6 * 6
  const bed = (6900 + 2900 * 1.5) * 0.3 + 2900 * 2.25 * fold
  const grooves = 7 * 3000 * 0.55 * (1 + 0.65 * 4.5 + (1.65 * 2.7) / 4)
  const grade = ((bed + grooves) * 6 * warp) / 480000
  expect(grade).toBeLessThan(4)
  expect(grade * 1.02 * Math.SQRT2 * 0.25).toBeLessThan(6)
  for (const radius of [1, 6200, 1e6, 6371008.4, 1e8])
    for (const kind of kinds) {
      let peak = 0
      for (let i = 0; i < 1024; i++) {
        const z = i / 512 - 1,
          r = Math.sqrt(1 - z * z)
        const h = floorHeight(
          kind,
          radius,
          Math.imul(i, 0x9e3779b9) >>> 0,
          r * Math.cos(i),
          r * Math.sin(i),
          z,
        )
        peak = Math.max(peak, Math.abs(h))
      }
      expect(peak).toBeLessThan(16000 * scale(radius))
    }
})

// Eight compass samples remove the leading square-stencil bias. The
// fourth angular harmonic detects alignment to *any* orthogonal grid.
test.each(['ice', 'ocean', 'lava'] as const)(
  '%s has low fourfold alignment across 12 relief mosaics',
  (kind) => {
    const radius = 6371008.4
    let re = 0,
      im = 0,
      total = 0
    for (let seed = 341; seed < 353; seed++) {
      const h = (x: number, y: number) => {
        const r = Math.sqrt(radius * radius + x * x + y * y)
        return floorHeight(kind, radius, seed, radius / r, x / r, y / r)
      }
      for (let x = -768000; x <= 768000; x += 32000)
        for (let y = -768000; y <= 768000; y += 32000) {
          const weight = kind === 'ocean' ? Math.max(0, 1 - Math.abs(h(x, y)) / 400) : 1
          if (!weight) continue
          const step = 6000,
            d = step / Math.SQRT2
          const a = h(x + d, y + d) - h(x - d, y - d),
            b = h(x - d, y + d) - h(x + d, y - d)
          const dx = h(x + step, y) - h(x - step, y) + (a - b) / Math.SQRT2
          const dy = h(x, y + step) - h(x, y - step) + (a + b) / Math.SQRT2
          const length = dx * dx + dy * dy
          if (length < 1e-10) continue
          const c = (dx * dx - dy * dy) / length,
            s = (2 * dx * dy) / length
          re += weight * (c * c - s * s)
          im += weight * 2 * c * s
          total += weight
        }
    }
    expect(total).toBeGreaterThan(1000)
    expect(Math.hypot(re, im) / total).toBeLessThan(0.035)
  },
)
