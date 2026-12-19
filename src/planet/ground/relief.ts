import type { Body, BodyKind, Surface, Vec3 } from '../../core/contracts'
import { channel, lattice, noise, sand, scramble } from './noise.ts'

export const kinds = [
  'rocky',
  'ice',
  'desert',
  'ocean',
  'volcanic',
  'lava',
] as const satisfies readonly BodyKind[]
type Kind = (typeof kinds)[number]
const supported = new Set<string>(kinds)

export function checkWorld(kind: string, radius: number, seed: number): asserts kind is Kind {
  if (!supported.has(kind) || !(radius >= 1 && radius <= 1e8) || seed >>> 0 !== seed)
    throw new RangeError('Invalid terrain world')
}

function cubic(t: number) {
  return t * t * (3 - 2 * t)
}

export function ramp(t: number) {
  return cubic(Math.min(1, Math.max(0, t)))
}

// Poisson(1) CDF in uint32 units. Cap at eight (P[N > 8] < 1.2e-6).
const counts = new Uint32Array([
  1580030169, 3160060337, 3950075422, 4213413783, 4279248374, 4292415292, 4294609778, 4294923276,
])

// Remember only a box proven empty, separately for each feature band.
// Moving at most 0.008 along each axis moves less than 0.016 in 3D.
// Even the largest feature (radius < 0.323) plus that margin fits within
// the 0.34 search reach. A nearby nonempty profile is always resampled.
class EmptyBox {
  key = NaN
  x = 0
  y = 0
  z = 0
}
const largeCraters = new EmptyBox()
const smallCraters = new EmptyBox()
const largeShields = new EmptyBox()
const smallShields = new EmptyBox()

export function crater(key: number, x: number, y: number, z: number, shield: boolean) {
  return features(key, x, y, z, shield, largeCraters)
}

// Uniform centres throughout the volume. Cells only index the point process:
// a radial profile can cross any face, edge or corner. Its value and first
// derivative vanish before the search window drops it. At most 8 cells × 8
// features and no dependence on traversal of surface tiles.
function features(key: number, x: number, y: number, z: number, shield: boolean, box: EmptyBox) {
  const reach = 0.34
  const margin = 0.008
  if (
    key === box.key &&
    Math.abs(x - box.x) < margin &&
    Math.abs(y - box.y) < margin &&
    Math.abs(z - box.z) < margin
  )
    return 0
  let empty = true
  let sum = 0
  for (let i = Math.floor(x - reach); i <= x + reach; i++)
    for (let j = Math.floor(y - reach); j <= y + reach; j++)
      for (let k = Math.floor(z - reach); k <= z + reach; k++) {
        const draw = lattice(key, i, j, k)
        let state = draw
        for (let n = 0; n < counts.length && draw >= counts[n]!; n++) {
          const xy = scramble((state += 0x9e3779b9))
          const zr = scramble((state += 0x9e3779b9))
          const dx = x - i - ((xy & 65535) + 0.5) / 65536
          const dy = y - j - ((xy >>> 16) + 0.5) / 65536
          const dz = z - k - ((zr & 65535) + 0.5) / 65536
          const size = 0.14 + (zr >>> 16) / (256 * 1400)
          const d2 = dx * dx + dy * dy + dz * dz
          if (d2 >= (size + 2 * margin) ** 2) continue
          empty = false
          if (d2 >= size * size) continue
          const r = Math.sqrt(d2) / size
          sum +=
            size *
            (shield
              ? 1 - ramp(r) - 0.46 * ramp(1 - r * 4)
              : 0.33 * ramp(1 - Math.abs(r - 0.74) / 0.26) - ramp(1 - r / 0.74))
        }
      }
  if (empty) {
    box.key = key
    box.x = x
    box.y = y
    box.z = z
  }
  // C1 soft limit for superposed profiles. Slope at the join is one,
  // decreasing to zero, with asymptote ±0.323 (C405 height envelope).
  const excess = Math.abs(sum) - 0.3
  return excess <= 0 ? sum : Math.sign(sum) * (0.3 + (0.023 * excess) / (0.023 + excess))
}

// Reference length in metres. Shrink relief and horizontal wavelengths
// together on small moons to preserve slopes and positive radial distances.
export function scale(radius: number) {
  return Math.min(1, radius / 2_000_000)
}

/** Solid floor in metres above Body.radius. Inputs are body-fixed unit components. */
export function floorHeight(
  kind: Kind,
  radius: number,
  seed: number,
  x: number,
  y: number,
  z: number,
) {
  const s = scale(radius)
  const frequency = radius / (s * 480_000)
  const a = x * frequency
  const b = y * frequency
  const c = z * frequency
  // Gradient lobes are shorter than the spacing of their lattice points.
  // Keep broad folds distinct from their smaller secondary channels.
  const u = a + 0.22 * noise(seed, 0, a * 0.65, b * 0.65, c * 0.65)
  const v = b + 0.22 * noise(seed, 1, a * 0.65, b * 0.65, c * 0.65)
  const w = c + 0.22 * noise(seed, 2, a * 0.65, b * 0.65, c * 0.65)
  const mass = noise(seed, 3, u * 0.3, v * 0.3, w * 0.3)
  // Split up the long folds with a second, shorter wavelength warp.
  const bend = 0.105 * noise(seed, 10, u * 6, v * 6, w * 6)
  const fold = noise(seed, 4, u * 1.65 + bend, v * 1.65 - bend, w * 1.65 + bend)
  const ridge = ramp(1 - 1.5 * Math.abs(fold))
  const hot = kind === 'volcanic' || kind === 'lava'
  let h = 2600 * mass + 1250 * (ridge - 0.5)
  if (kind === 'ocean') h = 6900 * mass - 2350 + 2900 * ridge * ramp(mass + 0.4)
  if (kind === 'ice') h = 800 * mass - 620 * ramp(1 - 12 * Math.abs(fold))
  if (kind === 'desert') h += 700 * ramp(5 * fold)
  if (hot) {
    h += 19000 * features(channel(seed, 5), a, b, c, true, largeShields)
    h += 7400 * features(channel(seed, 11), a * 3, b * 3, c * 3, true, smallShields)
  }
  if (kind === 'lava') h -= 1200 * ramp(1 - 9 * Math.abs(fold))
  if (kind === 'rocky' || kind === 'ice' || hot) {
    const depth = kind === 'rocky' ? 10500 : 3700
    h +=
      depth *
      (crater(channel(seed, 6), a, b, c, false) +
        0.2 * features(channel(seed, 7), a * 5, b * 5, c * 5, false, smallCraters))
  }
  // Incise branching grooves, carrying the broad valley mask down to
  // finer scales. Fixed band count even for a root face or a point query.
  let mask = 1
  let erosion = 0
  for (let f = 8; f <= 32768; f *= 4) {
    const frequency = 0.55 * f
    const grain = noise(seed, f, u * frequency, v * frequency, w * frequency)
    const groove = ramp(1 - 3 * Math.abs(grain))
    erosion += (mask * (grain - 0.65 * groove) * 3000) / f
    mask = 0.4 + 0.6 * groove
  }
  if (kind === 'desert') {
    h += 28 * sand(seed, u, v, w) * ramp(1 - 2 * Math.abs(fold))
  }
  return s * (h + (kind === 'ice' ? 0.38 : 1) * erosion)
}

export function contactHeight(kind: Kind, floor: number) {
  return kind === 'ocean' ? Math.max(0, floor) : floor
}

/** Internal only. Supply the same per-body uint32 as the tile producer. */
export function groundSurface(seedFor: (body: Body) => number): Surface {
  return {
    height(body, { x, y, z }: Readonly<Vec3>) {
      const { kind, radius } = body
      const seed = seedFor(body)
      checkWorld(kind, radius, seed)
      if (!(Math.abs(x * x + y * y + z * z - 1) < 1e-10))
        throw new RangeError('Expected unit direction')
      return contactHeight(kind, floorHeight(kind, radius, seed, x, y, z))
    },
  }
}
