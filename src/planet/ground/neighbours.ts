import type { Vec3 } from '../../core/contracts'

// C305 outward frames. Signed axes ±1, ±2, ±3 denote X, Y, Z.
const normal = [1, -1, 2, -2, 3, -3]
const u = [2, -2, -1, 1, 1, 1]
const v = [3, 3, 3, 3, 2, -2]

function assign(out: Vec3, axis: number, value: number) {
  const key = Math.abs(axis) === 1 ? 'x' : Math.abs(axis) === 2 ? 'y' : 'z'
  out[key] = Math.sign(axis) * value
}

export function centre(face: number, s: number, t: number, out: Vec3) {
  const length = Math.sqrt(1 + s * s + t * t)
  assign(out, normal[face]!, 1 / length)
  assign(out, u[face]!, s / length)
  assign(out, v[face]!, t / length)
  return length
}

// n = 2^level. Each level follows 6(1 + 4 + ... + n²/4) smaller addresses.
// Integer through L22. Bitwise Morton keys would truncate at deep levels.
export function address(face: number, n: number, col: number, row: number) {
  return ((face + 2) * n + row) * n + col - 2
}

function project(axis: number, fixed: number, tangent: number, index: number, last: number) {
  if (axis === fixed) return last
  if (axis === -fixed) return 0
  return axis === tangent ? index : last - index
}

/** Same-level address one step along u or v, including rotated cube joins. */
export function neighbour(
  face: number,
  n: number,
  col: number,
  row: number,
  dx: number,
  dy: number,
) {
  if (col + dx >= 0 && col + dx < n && row + dy >= 0 && row + dy < n)
    return address(face, n, col + dx, row + dy)
  const other = normal.indexOf(dx ? dx * u[face]! : dy * v[face]!)
  const fixed = normal[face]!
  const tangent = dx ? v[face]! : u[face]!
  const index = dx ? row : col
  return address(
    other,
    n,
    project(u[other]!, fixed, tangent, index, n - 1),
    project(v[other]!, fixed, tangent, index, n - 1),
  )
}
