import { capacity } from './starSchema'

// Distances here only in pc. Multiplication and square roots keep density
// decisions independent of the host's transcendental function library.
const solarRadius = 8200
const side = 3.066013937855506

// exp(-x), Taylor on [-0.5, 0.5] then repeated squaring. x in [-4, 512].
export function decay(x: number) {
  if (x > 512) return 0
  // The number of halvings is the bit length of ceil(2 |x|) - 1.
  // Powers of two fall on the inclusive endpoint, as in the v1 loop.
  const magnitude = Math.abs(x)
  let n = 0
  if (magnitude > 0.5) {
    n = 32 - Math.clz32(Math.ceil(2 * magnitude) - 1)
    x /= 1 << n
  }
  // Fixed divisors help the millions of evaluations per galactic exposure.
  // Keep the v1 multiply-then-divide order, including the non-powers of two.
  let y = 1 - x / 15
  y = 1 - (x * y) / 14
  y = 1 - (x * y) / 13
  y = 1 - (x * y) / 12
  y = 1 - (x * y) / 11
  y = 1 - (x * y) / 10
  y = 1 - (x * y) / 9
  y = 1 - (x * y) / 8
  y = 1 - (x * y) / 7
  y = 1 - (x * y) / 6
  y = 1 - (x * y) / 5
  y = 1 - (x * y) / 4
  y = 1 - (x * y) / 3
  y = 1 - (x * y) / 2
  y = 1 - x * y
  while (n-- > 0) y *= y
  return y
}

// Inverse Poisson CDF. Even an extreme draw has fixed work and storage limits.
export function count(mean: number, draw: number) {
  let probability = decay(mean)
  let n = 0
  while (draw >= probability && n < capacity) {
    draw -= probability
    probability *= mean / ++n
  }
  return n
}

// Azimuth increases from +X towards +Y with Galactic rotation. Trailing
// crests move inward with increasing azimuth: sin(4 azimuth + 18 ln(R/Rsun)).
// Approximate tan(phase/256) by its argument, then double seven times.
function arms(x: number, y: number, radius: number) {
  if (radius <= 2000 || radius >= 24000) return 0
  const root = Math.sqrt(Math.sqrt(radius / solarRadius))
  const u = (root - 1) / (root + 1)
  const log = 8 * u * (1 + u * u * (1 / 3 + (u * u) / 5))
  const t = (18 * log) / 256
  let c = (1 - t * t) / (1 + t * t)
  let s = (2 * t) / (1 + t * t)
  for (let i = 0; i < 7; i++) {
    const next = c * c - s * s
    s = 2 * s * c
    c = next
  }
  const a = (x * x - y * y) / (radius * radius)
  const b = (2 * x * y) / (radius * radius)
  const taper = Math.min(1, (radius - 2000) / 2000, (24000 - radius) / 4000)
  return taper * (2 * a * b * c + (a * a - b * b) * s)
}

// X from centre towards Sun, Y towards l=90°, Z north. Stars per pc³.
export function density(x: number, y: number, z: number) {
  const radius = Math.sqrt(x * x + y * y)
  const height = Math.abs(z)
  const r2 = radius * radius + z * z
  const thin =
    0.071 * decay((radius - solarRadius) / 2600 + height / 300) * (1 + 0.3 * arms(x, y, radius))
  const thick = 0.00852 * decay((radius - solarRadius) / 3600 + height / 900)
  const major = (0.891 * x + 0.454 * y) / 2200
  const minor = (0.891 * y - 0.454 * x) / 600
  const bar = 2.5 * decay(major * major + minor * minor + (z * z) / 160000)
  const bulge = 8 * decay(Math.sqrt(r2) / 520)
  const h = Math.sqrt((solarRadius * solarRadius + 1000000) / (r2 + 1000000))
  const halo = 0.000355 * h * h * h
  return { thin, thick, bar, bulge, halo }
}

export function expectation(i: number, j: number, k: number) {
  const x = (i + 0.5) * side
  const y = (j + 0.5) * side
  const z = (k + 0.5) * side
  // J2000 ecliptic -> equatorial -> Galactic. Use the cell midpoint.
  const { thin, thick, bar, bulge, halo } = density(
    solarRadius + 0.054875560416 * x + 0.993821379062 * y + 0.096476626128 * z,
    0.494109427876 * x - 0.110990733417 * y + 0.86228587509 * z,
    -0.867666149019 * x - 0.000351589905 * y + 0.497147191716 * z,
  )
  const total = thin + thick + bar + bulge + halo
  return { mean: total * side * side * side, thinFraction: thin / total }
}
