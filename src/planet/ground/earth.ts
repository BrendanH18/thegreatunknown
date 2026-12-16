import type { Vec3 } from '../../core/contracts'
import { checkWorld, contactHeight, floorHeight, ramp } from './relief'
import { cells, header, stride, tileLength, writeTile } from './tile'

export const earthRadius = 6_371_008.4
const width = 8192
export const maskBytes = (width * width) / 16
export const maskHash = '1d7863cdaf26e8a20e381556f3343e301f7a6e65200463b5d22021568c570a02'

// Preserve C305's cross-engine byte identity. Reduce to one octant and
// halve twice. The reduced series omits at most tan(pi/16)^23 / 23.
function angle(y: number, x: number) {
  const a = Math.abs(x),
    b = Math.abs(y)
  if (a + b === 0) return 0
  let t = Math.min(a, b) / Math.max(a, b)
  for (let i = 0; i < 2; i++) t /= 1 + Math.sqrt(1 + t * t)
  let p = 1 / 21
  for (let n = 19; n >= 1; n -= 2) p = 1 / n - t * t * p
  let r = 4 * t * p
  if (b > a) r = Math.PI / 2 - r
  if (x < 0) r = Math.PI - r
  return y < 0 ? -r : r
}

function column(x: number, y: number) {
  return width / 2 + angle(y, x) * (width / (2 * Math.PI))
}

function row(x: number, y: number, z: number) {
  return width / 4 - angle(z, Math.sqrt(x * x + y * y)) * (width / (2 * Math.PI))
}

// Quadratic B-spline on texel centres. Constant patches stay exact.
function blend(a: number, b: number, c: number, t: number) {
  return b + 0.5 * ((a - b) * (1 - t) * (1 - t) + (c - b) * t * t)
}

function signed(f: number, relief: number) {
  // |relief + 2350| < 10625 m (C305 R2), so the mask alone fixes the sign.
  return f * (200 + f * 0.015 * (relief + 2350))
}

// Within one row of the pole a 36 cm facet can span arbitrary columns.
// Beyond it a column is at least 3.7 m wide. Four constant rows cover
// the inner row, the two-cell exclusion and a spare for the facet.
export function checkCaps(bits: Uint8Array) {
  if (!(bits instanceof Uint8Array) || bits.byteLength !== maskBytes)
    throw RangeError('Invalid Earth mask')
  const length = 4 * (width / 8)
  for (const start of [0, maskBytes - length]) {
    const value = bits[start]
    if (
      (value !== 0 && value !== 255) ||
      !bits.subarray(start, start + length).every((b) => b === value)
    )
      throw RangeError('Nonuniform polar cap')
  }
}

/** Private experiment. Supply exclusive, verified, decompressed north-first bits. */
export function earthGround(bits: Uint8Array, seed: number) {
  checkWorld('ocean', earthRadius, seed)
  checkCaps(bits)
  function land(i: number, j: number) {
    const k = Math.max(0, Math.min(width / 2 - 1, j)) * width + (i & (width - 1))
    return (bits[k >> 3]! >> (k & 7)) & 1
  }
  function line(i: number, j: number, t: number) {
    return blend(land(i - 1, j), land(i, j), land(i + 1, j), t)
  }
  function field(x: number, y: number, z: number) {
    const u = column(x, y),
      v = row(x, y, z)
    const i = Math.floor(u),
      j = Math.floor(v),
      t = u - i
    return 2 * blend(line(i, j - 1, t), line(i, j, t), line(i, j + 1, t), v - j) - 1
  }
  function dry(x: number, y: number, z: number) {
    const i = Math.floor(column(x, y)),
      j = Math.floor(row(x, y, z))
    // One extra cell around the full interpolation footprint of a facet.
    for (let b = j - 2; b <= j + 2; b++)
      for (let a = i - 2; a <= i + 2; a++) if (!land(a, b)) return false
    return true
  }
  function bed(x: number, y: number, z: number) {
    return signed(field(x, y, z), floorHeight('ocean', earthRadius, seed, x, y, z))
  }
  function height({ x, y, z }: Readonly<Vec3>) {
    if (!(Math.abs(x * x + y * y + z * z - 1) < 1e-10)) throw RangeError('Expected unit direction')
    return contactHeight('ocean', bed(x, y, z))
  }

  function tile(params: Float64Array) {
    if (params[0] !== earthRadius) throw RangeError('Expected Earth radius')
    const out = new Float64Array(tileLength)
    writeTile('ocean', seed, params, out)
    const mid = header + (stride * cells * (cells + 2)) / 2
    const center = earthRadius + bed(out[mid + 3]!, out[mid + 4]!, out[mid + 5]!)
    for (let k = 0; k < 3; k++) out[k] = center * out[mid + 3 + k]!
    const d = 0.25 / earthRadius
    for (let i = header; i < tileLength; i += stride) {
      const x = out[i + 3]!,
        y = out[i + 4]!,
        z = out[i + 5]!
      const relief = out[i + 6]!,
        f = field(x, y, z),
        h = signed(f, relief),
        r = earthRadius + h
      out[i] = x * r - out[0]!
      out[i + 1] = y * r - out[1]!
      out[i + 2] = z * r - out[2]!
      out[i + 6] = h
      out[i + 7] = contactHeight('ocean', h)

      // Differentiate signed(f,H) in the tangent plane. Recover C305's
      // existing slope from its unit normal N as radial - N / dot(N,radial).
      const a = out[i + 8]!,
        b = out[i + 9]!,
        c = out[i + 10]!
      const gain = (0.015 * f * f * (earthRadius + relief)) / r
      const normal = gain / (a * x + b * y + c * z)
      const factor = (200 + 0.03 * f * (relief + 2350)) / (2 * d * r)
      const dx = factor * (field(x + d, y, z) - field(x - d, y, z))
      const dy = factor * (field(x, y + d, z) - field(x, y - d, z))
      const dz = factor * (field(x, y, z + d) - field(x, y, z - d))
      const radial = 1 - gain + x * dx + y * dy + z * dz
      const nx = radial * x + normal * a - dx,
        ny = radial * y + normal * b - dy,
        nz = radial * z + normal * c - dz
      const length = Math.sqrt(nx * nx + ny * ny + nz * nz)
      out[i + 8] = nx / length
      out[i + 9] = ny / length
      out[i + 10] = nz / length
      const cliff = ramp((length - 1.003) * 25)
      const deposit = (1 - cliff) * ramp(0.55 - h / 3500)
      out[i + 11] = 1 - cliff - deposit
      out[i + 12] = cliff
      out[i + 13] = deposit
    }
    return out
  }
  return { seed, bed, height, tile, dry }
}
