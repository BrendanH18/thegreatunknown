import type { Vec3 } from '../../core/contracts'
import { exclusion, type Patch } from './contact'
import { type earthGround, earthRadius as radius } from './earth'
import { contactHeight } from './relief'

// Off-thread only. Match C805's frame, topology and residual tests so the
// existing facet and pad queries work without changing their public inputs.
export function earthPatch(
  ground: ReturnType<typeof earthGround>,
  direction: Readonly<Vec3>,
): Patch {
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
  const height = ground.height(up),
    anchor = radius + height
  const cells = 128,
    width = cells + 1,
    step = 0.25
  const vertices = new Float32Array(3 * width ** 2)
  const excluded = new Uint8Array(2 * cells ** 2)
  const indices = new Uint32Array(3 * excluded.length)
  let mx = 0,
    my = 0,
    mz = 0,
    bed = 0

  function sample(e: number, n: number, h: number) {
    const r = anchor + h
    const d = Math.sqrt(e * e + n * n + r * r)
    mx = (r * x + e * east.x + n * north.x) / d
    my = (r * y + e * east.y + n * north.y) / d
    mz = (r * z + e * east.z + n * north.z) / d
    bed = ground.bed(mx, my, mz)
    const surface = radius + contactHeight('ocean', bed)
    return Math.sqrt(surface * surface - e * e - n * n) - anchor
  }
  for (let i = 0; i < width ** 2; i++) {
    const e = ((i % width) - cells / 2) * step,
      n = (Math.floor(i / width) - cells / 2) * step
    vertices[3 * i] = e
    vertices[3 * i + 1] = n
    vertices[3 * i + 2] = sample(e, n, sample(e, n, 0))
  }

  let peakGrade = 0,
    peakError = 0
  function error(e: number, n: number, h: number) {
    return Math.abs(h - sample(e, n, h))
  }
  for (let i = 0; i < excluded.length; i++) {
    const cell = i >> 1,
      base = cell + Math.floor(cell / cells)
    const sign = i % 2 ? -1 : 1,
      span = sign * step
    const a = sign > 0 ? base : base + width + 1,
      b = a + sign,
      c = a + sign * width
    indices[3 * i] = a
    indices[3 * i + 1] = b
    indices[3 * i + 2] = c
    const e = vertices[3 * a]!,
      n = vertices[3 * a + 1]!,
      h = vertices[3 * a + 2]!
    const de = vertices[3 * b + 2]! - h,
      dn = vertices[3 * c + 2]! - h
    const grade = Math.hypot(de, dn) / step
    const residual = Math.max(
      error(e + span / 2, n, h + de / 2),
      error(e, n + span / 2, h + dn / 2),
      error(e + span / 2, n + span / 2, h + (de + dn) / 2),
      error(e + span / 3, n + span / 3, h + (de + dn) / 3),
    )
    // Last sample is the centroid. Require a fully dry source neighbourhood too.
    let flags = bed > 6 && ground.dry(mx, my, mz) ? 0 : exclusion.coast
    if (grade > 0.18) flags |= exclusion.steep
    if (residual > 0.001) flags |= exclusion.undersampled
    excluded[i] = flags
    peakGrade = Math.max(peakGrade, grade)
    peakError = Math.max(peakError, residual)
  }
  return {
    kind: 'ocean',
    radius,
    seed: ground.seed,
    up,
    east,
    north,
    height,
    vertices,
    indices,
    excluded,
    peakError,
    peakGrade,
  }
}
