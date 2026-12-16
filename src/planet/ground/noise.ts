// Nonlinear permutations between inputs. In particular there is no single
// weighted sum of coordinates with a short integer null vector.
export function scramble(n: number) {
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d)
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b)
  return (n ^ (n >>> 16)) >>> 0
}

export function channel(seed: number, band: number) {
  return scramble(scramble(seed) ^ Math.imul(band, 0x9e3779b9))
}

export function lattice(key: number, i: number, j: number, k: number) {
  const a = scramble(key ^ i)
  const b = scramble(a ^ j)
  return scramble(b ^ k)
}

// Equal-area latitude steps and a golden-angle turn. Fixed double constants
// avoid transcendental differences across engines. One 6 KiB table per realm.
const vectors = new Float64Array(3 * 256)
let x = 1
let y = 0
for (let i = 0; i < 256; i++) {
  const z = (i + 0.5) / 128 - 1
  const r = Math.sqrt((1 - z * z) / (x * x + y * y))
  vectors[3 * i] = x * r
  vectors[3 * i + 1] = y * r
  vectors[3 * i + 2] = z
  const next = -0.7373688780783197 * x - 0.6754902942615238 * y
  y = 0.6754902942615238 * x - 0.7373688780783197 * y
  x = next
}

function corner(key: number, i: number, j: number, k: number, x: number, y: number, z: number) {
  const w = 1 - 2 * (x * x + y * y + z * z)
  if (w <= 0) return 0
  const p = 3 * (lattice(key, i, j, k) >>> 24)
  const dot = vectors[p]! * x + vectors[p + 1]! * y + vectors[p + 2]! * z
  return w * w * w * w * dot
}

// Skew onto a tetrahedral lattice. Rank the fractional coordinates to
// traverse the simplex. At a face the changing corner is at least sqrt(1/2)
// away, so both its contribution and its derivatives vanish.
export function simplex(key: number, x: number, y: number, z: number) {
  const skew = (x + y + z) / 3
  const i = Math.floor(x + skew)
  const j = Math.floor(y + skew)
  const k = Math.floor(z + skew)
  const unskew = (i + j + k) / 6
  const a = x - i + unskew
  const b = y - j + unskew
  const c = z - k + unskew
  const ix = +(a >= b) + +(a >= c)
  const iy = +(b > a) + +(b >= c)
  const iz = 3 - ix - iy
  const u = ix >> 1,
    v = iy >> 1,
    w = iz >> 1
  const p = Math.min(ix, 1),
    q = Math.min(iy, 1),
    r = Math.min(iz, 1)
  return (
    5 *
    (corner(key, i, j, k, a, b, c) +
      corner(key, i + u, j + v, k + w, a - u + 1 / 6, b - v + 1 / 6, c - w + 1 / 6) +
      corner(key, i + p, j + q, k + r, a - p + 1 / 3, b - q + 1 / 3, c - r + 1 / 3) +
      corner(key, i + 1, j + 1, k + 1, a - 0.5, b - 0.5, c - 0.5))
  )
}

// Independent orthogonal reflection and phase per channel and octave.
// Unlike a common fixed rotation these do not stack a preferred direction.
export function noise(seed: number, band: number, x: number, y: number, z: number) {
  const key = channel(seed, band)
  const p = 3 * (key >>> 24)
  const a = vectors[p]!,
    b = vectors[p + 1]!,
    c = vectors[p + 2]!
  const d = 2 * (x * a + y * b + z * c)
  return simplex(
    key,
    x - d * a + (key & 255) / 128,
    y - d * b + ((key >>> 8) & 255) / 128,
    z - d * c + ((key >>> 16) & 255) / 128,
  )
}

// Stretch along a world-specific prevailing wind, independent of the grain.
// The two transverse frequencies are equal so no second axis is privileged.
export function sand(seed: number, x: number, y: number, z: number) {
  const p = 3 * (channel(seed, 12) >>> 24)
  const a = vectors[p]!,
    b = vectors[p + 1]!,
    c = vectors[p + 2]!
  const along = (120 - 1000) * (x * a + y * b + z * c)
  return noise(seed, 9, 1000 * x + along * a, 1000 * y + along * b, 1000 * z + along * c)
}
