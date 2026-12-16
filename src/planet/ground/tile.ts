import type { Vec3 } from '../../core/contracts'
import { checkWorld, contactHeight, floorHeight, ramp, scale } from './relief'

export const cells = 16
export const maxLevel = 22
export const header = 3
export const stride = 14
export const tileLength = header + (cells + 1) ** 2 * stride

// Outward winding for increasing u then v. Dyadic coordinates, canonical
// zero and the same xyz operation order on every face, including corners.
function direction(face: number, u: number, v: number, out: Vec3) {
  switch (face) {
    case 0:
      return unit(out, 1, u, v)
    case 1:
      return unit(out, -1, -u, v)
    case 2:
      return unit(out, -u, 1, v)
    case 3:
      return unit(out, u, -1, v)
    case 4:
      return unit(out, u, v, 1)
    default:
      return unit(out, u, -v, -1)
  }
}

function unit(out: Vec3, x: number, y: number, z: number) {
  const r = Math.sqrt(x * x + y * y + z * z)
  out.x = (x || 0) / r
  out.y = (y || 0) / r
  out.z = (z || 0) / r
}

function index(n: number, limit: number) {
  return Number.isInteger(n) && n >= 0 && n < limit
}

/**
 * Body-local centre xyz in metres, then rows of 17 vertices, u fastest.
 * Each vertex stores floor offset xyz (m), unit radial xyz, floor and
 * contact heights (m), unit floor normal xyz and substrate, cliff, deposit
 * weights. For exact boundary positions use radial * (radius + floor).
 */
export function writeTile(kind: string, seed: number, params: Float64Array, out: Float64Array) {
  const radius = params[0]!
  const face = params[1]!
  const level = params[2]!
  const col = params[3]!
  const row = params[4]!
  checkWorld(kind, radius, seed)
  if (params.length !== 5 || !index(face, 6) || !index(level, maxLevel + 1))
    throw new RangeError('Invalid terrain parameters')
  const across = 2 ** level
  if (!index(col, across) || !index(row, across)) throw new RangeError('Invalid tile address')
  const step = 2 / (cells * across)
  const d = { x: 0, y: 0, z: 0 }
  const sample = (x: number, y: number, z: number) => floorHeight(kind, radius, seed, x, y, z)
  const s = scale(radius)
  const delta = (0.25 * s) / radius
  direction(face, (2 * col + 1) / across - 1, (2 * row + 1) / across - 1, d)
  const center = radius + sample(d.x, d.y, d.z)
  out[0] = d.x * center
  out[1] = d.y * center
  out[2] = d.z * center
  let i = header
  for (let j = 0; j <= cells; j++) {
    for (let k = 0; k <= cells; k++) {
      direction(face, (col * cells + k) * step - 1, (row * cells + j) * step - 1, d)
      const { x, y, z } = d
      const floor = sample(x, y, z)
      const r = radius + floor
      // Differentiate the Cartesian extension at a fixed physical scale.
      // Project onto the tangent plane and divide by the displaced radius.
      // No face basis, neighbour lookup or LOD-dependent slope.
      const divisor = 2 * delta * r
      const dx = (sample(x + delta, y, z) - sample(x - delta, y, z)) / divisor
      const dy = (sample(x, y + delta, z) - sample(x, y - delta, z)) / divisor
      const dz = (sample(x, y, z + delta) - sample(x, y, z - delta)) / divisor
      const radial = 1 + x * dx + y * dy + z * dz
      const nx = x * radial - dx
      const ny = y * radial - dy
      const nz = z * radial - dz
      const length = Math.sqrt(nx * nx + ny * ny + nz * nz)
      const cliff = ramp((length - 1.003) * 25)
      const deposit = (1 - cliff) * ramp(0.55 - floor / (3500 * s))
      out[i++] = x * r - out[0]!
      out[i++] = y * r - out[1]!
      out[i++] = z * r - out[2]!
      out[i++] = x
      out[i++] = y
      out[i++] = z
      out[i++] = floor
      out[i++] = contactHeight(kind, floor)
      out[i++] = nx / length
      out[i++] = ny / length
      out[i++] = nz / length
      out[i++] = 1 - cliff - deposit
      out[i++] = cliff
      out[i++] = deposit
    }
  }
}
