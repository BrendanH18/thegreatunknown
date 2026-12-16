// Worker inputs in units of one ray range. Subtract the eye before scaling.
// Peak per range in optical depths (dust) or µW m⁻² sr⁻¹ (gas).
import type { Vec3 } from '../core/contracts'
import { sideMetres as range } from './starSchema'

export const width = 512,
  height = 256

export function sphere(p: Readonly<Vec3>, eye: Readonly<Vec3>, radius: number, peak: number) {
  const x = (p.x - eye.x) / range,
    y = (p.y - eye.y) / range,
    z = (p.z - eye.z) / range
  const r = radius / range
  return {
    x,
    y,
    z,
    r,
    peak: peak * range,
    q: x * x + y * y + z * z - r * r,
    mid: 0,
    h: 0,
    start: 0,
    end: 0,
  }
}

type Sphere = ReturnType<typeof sphere>
export interface Field {
  gas: Sphere[]
  dust: Sphere[]
}

// q is signed power of the eye with respect to this sphere. Clip the
// chord at both the observer and the source. A tangent has no column.
export function clip(s: Sphere, x: number, y: number, z: number, limit: number) {
  const mid = s.x * x + s.y * y + s.z * z
  const h = mid * mid - s.q
  if (h <= 0 || (mid <= 0 && s.q >= 0)) return false
  const half = Math.sqrt(h)
  s.start = Math.max(0, mid - half)
  s.end = Math.min(limit, mid + half)
  s.mid = mid
  s.h = Math.min(1, h / (s.r * s.r))
  return s.start < s.end
}

export function depth(s: Sphere, t: number) {
  const span = Math.min(s.end, t) - s.start
  if (span <= 0) return 0
  // Exact average of the parabolic profile on this subinterval.
  const u = (s.start - s.mid + span / 2) / s.r
  return s.peak * span * Math.max(0, s.h - u * u - (span * span) / (12 * s.r * s.r))
}

// Split each gas chord where a foreground density switches on or off.
// Four-point Gauss-Legendre integrates the quartic exactly in clear gas
// and approximates its product with exp(-cubic) inside each knot.
const nodes = [-0.8611363115940526, -0.3399810435848563, 0.3399810435848563, 0.8611363115940526]
const weights = [0.34785484513745385, 0.6521451548625461, 0.6521451548625461, 0.34785484513745385]

export function raster({ gas, dust }: Field) {
  const pixels = new Float32Array(width * height * 4)
  const hits = new Array<Sphere>(dust.length)
  const cos = new Float64Array(width),
    sin = new Float64Array(width)
  for (let i = 0; i < width; i++) {
    const theta = 2 * Math.PI * ((i + 0.5) / width - 0.5)
    cos[i] = Math.cos(theta)
    sin[i] = Math.sin(theta)
  }
  for (let j = 0; j < height; j++) {
    const phi = Math.PI * ((j + 0.5) / height - 0.5),
      radial = Math.cos(phi),
      z = Math.sin(phi)
    for (let i = 0; i < width; i++) {
      const x = radial * cos[i]!,
        y = radial * sin[i]!
      let count = 0,
        tau = 0,
        alpha = 0,
        beta = 0
      for (const knot of dust) {
        if (!clip(knot, x, y, z, 1)) continue
        hits[count++] = knot
        tau += depth(knot, 1)
      }
      for (const s of gas) {
        if (!clip(s, x, y, z, 1)) continue
        let start = s.start
        while (start < s.end) {
          let end = s.end
          for (let k = 0; k < count; k++) {
            const knot = hits[k]!
            if (knot.start > start) end = Math.min(end, knot.start)
            if (knot.end > start) end = Math.min(end, knot.end)
          }
          const half = (end - start) / 2
          for (let n = 0; n < 4; n++) {
            const t = start + half * (1 + nodes[n]!)
            const r = (t - s.mid) / s.r
            const v = Math.max(0, s.h - r * r)
            const line = s.peak * 4 * v * (1 - v) * weights[n]! * half
            let foreground = 0
            for (let k = 0; k < count; k++) foreground += depth(hits[k]!, t)
            alpha += line * Math.exp(-0.818 * foreground)
            beta += line * Math.exp(-1.164 * foreground)
          }
          start = end
        }
      }
      const offset = (j * width + i) * 4
      pixels[offset] = alpha
      pixels[offset + 1] = beta / 2.86
      pixels[offset + 2] = tau
      pixels[offset + 3] = Math.exp(-tau)
    }
  }
  return pixels
}
