import type { Vec3 } from '../../core/contracts'
import { checkWorld, contactHeight, floorHeight, type kinds } from './relief'

const half = 16
const step = 0.25
const cells = (2 * half) / step
const width = cells + 1
const count = width ** 2
const faces = 2 * cells ** 2
export const patchBytes = count * 12 + faces * 13
export const exclusion = { coast: 1, lava: 2, steep: 4, undersampled: 8 } as const

type Kind = (typeof kinds)[number]

/** Body-fixed A015 frame. Match W1's zero-meridian convention even at a pole. */
export function axes(direction: Readonly<Vec3>) {
  const length = Math.hypot(direction.x, direction.y, direction.z)
  if (!(Math.abs(length - 1) < 1e-12)) throw RangeError('Expected unit anchor')
  const x = direction.x / length,
    y = direction.y / length,
    z = direction.z / length
  const up = { x, y, z }
  const rho = Math.hypot(x, y)
  const polar = rho < 1e-8 ? Math.sign(z) / Math.hypot(y, z) : 0
  const east =
    rho >= 1e-8 ? { x: -y / rho, y: x / rho, z: 0 } : { x: 0, y: z * polar, z: -y * polar }
  const north = {
    x: y * east.z - z * east.y,
    y: z * east.x - x * east.z,
    z: x * east.y - y * east.x,
  }
  return { up, east, north }
}

function frame(kind: Kind, radius: number, seed: number, direction: Readonly<Vec3>) {
  const local = axes(direction)
  const { x, y, z } = local.up
  const height = contactHeight(kind, floorHeight(kind, radius, seed, x, y, z))
  return { kind, radius, seed, ...local, height }
}

type Frame = ReturnType<typeof frame>
export interface Patch extends Frame {
  vertices: Float32Array
  indices: Uint32Array
  excluded: Uint8Array
  peakError: number
  peakGrade: number
}

// Intersect the local vertical with the displaced sphere. Correct the ray
// direction as well as the radius on each iteration. Reuse one evaluator.
function evaluator({ kind, radius, seed, up, east, north, height }: Frame) {
  const anchor = radius + height
  let bed = 0
  function elevation(x: number, y: number, z: number) {
    const h = anchor + z
    const d = Math.sqrt(x * x + y * y + h * h)
    bed = floorHeight(
      kind,
      radius,
      seed,
      (h * up.x + x * east.x + y * north.x) / d,
      (h * up.y + x * east.y + y * north.y) / d,
      (h * up.z + x * east.z + y * north.z) / d,
    )
    const r = radius + contactHeight(kind, bed)
    return Math.sqrt(r * r - x * x - y * y) - anchor
  }
  return { elevation, bed: () => bed }
}

/** Quantised facets of one elevation. Exclude reads its latest sample. */
export function facets(
  elevation: (x: number, y: number, z: number) => number,
  exclude: () => number,
) {
  const vertices = new Float32Array(count * 3)
  const indices = new Uint32Array(faces * 3)
  const excluded = new Uint8Array(faces)
  const stats = { completed: 0, total: count + faces, peakError: 0, peakGrade: 0, cancelled: false }
  const z = (i: number) => vertices[3 * i + 2]!

  function vertex(i: number) {
    const x = (i % width) * step - half,
      y = Math.floor(i / width) * step - half
    vertices[3 * i] = x
    vertices[3 * i + 1] = y
    vertices[3 * i + 2] = elevation(x, y, elevation(x, y, 0))
  }

  function error(x: number, y: number, expected: number) {
    return Math.abs(expected - elevation(x, y, expected))
  }

  function face(i: number) {
    const cell = i >> 1
    const base = cell + Math.floor(cell / cells)
    // Right-angle vertex first. Both legs reverse in the upper triangle.
    const sign = i % 2 ? -1 : 1
    const a = sign === 1 ? base : base + width + 1
    const b = a + sign,
      c = a + sign * width
    indices[3 * i] = a
    indices[3 * i + 1] = b
    indices[3 * i + 2] = c
    const x = vertices[3 * a]!,
      y = vertices[3 * a + 1]!,
      h = z(a)
    const dx = z(b) - h,
      dy = z(c) - h
    const grade = Math.hypot(dx, dy) / step
    const span = sign * step
    const residual = Math.max(
      error(x + span / 2, y, h + dx / 2),
      error(x, y + span / 2, h + dy / 2),
      error(x + span / 2, y + span / 2, h + (dx + dy) / 2),
      error(x + span / 3, y + span / 3, h + (dx + dy) / 3),
    )
    // Last sample is the centroid. Keep 6 m of dry bed there.
    let flags = exclude()
    if (grade > 0.18) flags |= exclusion.steep
    if (residual > 0.001) flags |= exclusion.undersampled
    excluded[i] = flags
    stats.peakGrade = Math.max(stats.peakGrade, grade)
    stats.peakError = Math.max(stats.peakError, residual)
  }

  function build(end: number) {
    while (stats.completed < end) {
      const i = stats.completed++
      if (i < count) vertex(i)
      else face(i - count)
    }
  }
  return { vertices, indices, excluded, stats, build }
}

/** Single-use, caller-sliced preparation. Replace a generation by cancelling
 * it and dropping the handle. Never hand a partially built mesh to W4. */
export function preparePatch(
  kind: string,
  radius: number,
  seed: number,
  direction: Readonly<Vec3>,
) {
  checkWorld(kind, radius, seed)
  if (radius < 1e6 || radius > 1e7) throw RangeError('Outside C704 radius envelope')
  const site = frame(kind, radius, seed, direction)
  const sample = evaluator(site)
  const grid = facets(sample.elevation, () => {
    // The ocean gradient ≤3.58 m/m × 1.02 projection over a 0.25√2 m
    // diagonal allows <1.3 m of bed variation (ground/noise.test.ts).
    if (kind === 'ocean' && sample.bed() <= 6) return exclusion.coast
    return kind === 'lava' ? exclusion.lava : 0 // optical cracks have no solid mask
  })
  const { stats } = grid
  return {
    stats: (): Readonly<typeof stats> => stats,
    cancel() {
      stats.cancelled = true
    },
    advance(limit: number): Patch | null {
      if (stats.cancelled) throw new DOMException('Cancelled contact patch', 'AbortError')
      if (stats.completed === stats.total) throw Error('Patch already delivered')
      if (!Number.isInteger(limit) || limit < 1 || limit > 128)
        throw RangeError('Invalid work limit')
      const end = Math.min(stats.completed + limit, stats.total)
      grid.build(end)
      if (end !== stats.total) return null
      return {
        ...site,
        vertices: grid.vertices,
        indices: grid.indices,
        excluded: grid.excluded,
        peakError: stats.peakError,
        peakGrade: stats.peakGrade,
      }
    },
  }
}

function inside(x: number, y: number, margin: number) {
  if (!(Math.max(Math.abs(x), Math.abs(y)) + margin < half)) throw RangeError('Outside patch')
}

/** Query the actual quantised facet. Reuse out for upward unit normals. */
export function facet(p: Patch, x: number, y: number, out: Vec3) {
  inside(x, y, 0)
  const col = Math.floor(x / step),
    row = Math.floor(y / step)
  const upper = x / step - col + y / step - row > 1
  const i = 2 * ((row + cells / 2) * cells + col + cells / 2) + Number(upper)
  const a = 3 * p.indices[3 * i]!,
    b = 3 * p.indices[3 * i + 1]!,
    c = 3 * p.indices[3 * i + 2]!
  const v = p.vertices,
    h = v[a + 2]!,
    span = upper ? -step : step
  const dx = (v[b + 2]! - h) / span,
    dy = (v[c + 2]! - h) / span
  const l = Math.hypot(dx, dy, 1)
  out.x = -dx / l
  out.y = -dy / l
  out.z = 1 / l
  return h + dx * (x - v[a]!) + dy * (y - v[a + 1]!)
}

/** Conservative A015 pad disk including both faces of every touched cell.
 * Zero only means eligible for further testing, never stable support. */
export function padExclusions(p: Patch, x: number, y: number) {
  inside(x, y, 0.25)
  let flags = 0
  for (let row = Math.ceil((y - 0.25) / step) - 1; row <= Math.floor((y + 0.25) / step); row++)
    for (let col = Math.ceil((x - 0.25) / step) - 1; col <= Math.floor((x + 0.25) / step); col++) {
      const i = 2 * ((row + cells / 2) * cells + col + cells / 2)
      flags |= p.excluded[i]! | p.excluded[i + 1]!
    }
  return flags
}
