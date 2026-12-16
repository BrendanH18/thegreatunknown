// C1303 offline, v1. Lengths in Rs = 2GM/c², angles in radians.
// R32F row zero stores endpoint angle (horizon or first radial turn).
// Remaining rows store u=Rs/r at equal fractions of that angle.
export const critical = 1.5 * Math.sqrt(3)
export const guard = 1 / 1024
export const limit = 32
const columns = 1024
const rows = 256
export const width = 2 * columns
export const height = rows + 2

/** Parameter s=φ/b has a regular radial limit. From infinity du/ds=1.
 * The null geodesic obeys (du/ds)²=1-b²u²(1-u). Integrate to the first
 * event, then integrate again to tabulate uniform fractional phases. */
export function orbit(b: number, table?: Float32Array, column = 0) {
  // Allow rounding at either last column, never cross the separatrix.
  if (!(b >= 0 && b <= limit) || Math.abs(b / critical - 1) < guard - Number.EPSILON)
    throw new RangeError('Outside the resolved lens domain')
  let u = 0,
    p = 1
  const a = (x: number) => b * b * x * (1.5 * x - 1)
  function step(h: number) {
    const k1 = a(u)
    const v2 = p + (h * k1) / 2,
      k2 = a(u + (h * p) / 2)
    const v3 = p + (h * k2) / 2,
      k3 = a(u + (h * v2) / 2)
    const v4 = p + h * k3,
      k4 = a(u + h * v3)
    u += (h * (p + 2 * (v2 + v3) + v4)) / 6
    p += (h * (k1 + 2 * (k2 + k3) + k4)) / 6
  }
  const captured = b < critical
  const past = () => (captured ? u >= 1 : p <= 0)
  const h = 1 / (256 * Math.max(1, b))
  for (let i = 0; i < 3072; i++) {
    const last = u,
      speed = p
    step(h)
    if (!past()) continue
    let low = 0,
      high = h
    for (let n = 0; n < 32; n++) {
      u = last
      p = speed
      const mid = (low + high) / 2
      step(mid)
      if (past()) high = mid
      else low = mid
    }
    const s = i * h + (low + high) / 2
    const angle = b * s
    const end = u
    if (table) {
      table[column] = angle
      u = 0
      p = 1
      for (let j = 1; j <= rows; j++) {
        for (let k = 0; k < 8; k++) step(s / (8 * rows))
        table[(1 + j) * width + column] = u
      }
      if (Math.abs(u - end) > 1e-7) throw Error('Endpoint mismatch')
    }
    return { captured, angle, end }
  }
  throw Error('Unresolved orbit')
}

export function transfer() {
  const data = new Float32Array(width * height)
  for (let i = 0; i < width; i++) {
    const sign = i < columns ? -1 : 1
    const span = sign < 0 ? 1 : limit / critical - 1
    const q = (i % columns) / (columns - 1)
    const b = critical * (1 + sign * span * Math.pow(guard / span, q))
    orbit(Math.min(limit, b), data, i)
  }
  return data
}

// Manual interpolation as in the shader. Never interpolate across branches.
export function sample(data: Float32Array, b: number) {
  if (data.length !== width * height) throw new RangeError('Invalid v1 table length')
  if (!(b >= 0 && b <= limit) || Math.abs(b / critical - 1) < guard) return
  const captured = b < critical
  const span = captured ? 1 : limit / critical - 1
  const x = ((columns - 1) * Math.log(Math.abs(b / critical - 1) / span)) / Math.log(guard / span)
  const i = Math.min(columns - 2, Math.floor(x)),
    f = x - i
  const index = i + (captured ? 0 : columns)
  function value(row: number) {
    const k = row * width + index
    return data[k]! * (1 - f) + data[k + 1]! * f
  }
  const angle = value(0)
  return {
    captured,
    angle,
    inverseRadius(fraction: number) {
      if (!(fraction >= 0 && fraction <= 1)) throw new RangeError('Invalid phase')
      const y = fraction * rows,
        j = Math.min(rows - 1, Math.floor(y)),
        g = y - j
      return value(j + 1) * (1 - g) + value(j + 2) * g
    },
  }
}
