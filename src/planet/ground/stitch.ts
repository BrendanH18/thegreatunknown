import type { createLod } from './lod'
import { neighbour } from './neighbours'
import { cells } from './tile'

export type Leaves = ReturnType<typeof createLod>['leaves']

// C405 guarantees 2:1 across every edge. Only the fine side needs work.
// A coarser leaf can only be across an exterior edge of our parent.
// Bit order follows the perimeter counterclockwise from the bottom.
export function stitchMask(t: Leaves[number], ids: ReadonlySet<number>) {
  const p = t.parent
  if (!p) return 0
  const { face, col, row, level } = p
  const n = 2 ** level
  const x = t.col % 2 ? 1 : -1
  const y = t.row % 2 ? 1 : -1
  let mask = 0
  if (ids.has(neighbour(face, n, col, row, x, 0))) mask |= x > 0 ? 2 : 8
  if (ids.has(neighbour(face, n, col, row, 0, y))) mask |= y > 0 ? 4 : 1
  return mask
}

const width = cells + 1
function indices(mask: number) {
  const result: number[] = []
  for (let y = 1; y < cells - 1; y++) {
    for (let x = 1; x < cells - 1; x++) {
      const i = y * width + x
      result.push(i, i + 1, i + width, i + width, i + 1, i + width + 1)
    }
  }

  // Four trapezoids meet along the outer-to-inner corner diagonals.
  // Stitched strips skip odd outer samples and fan to the inner row.
  function strip(bit: number, start: number, step: number, inward: number) {
    const span = mask & bit ? 2 : 1
    for (let a = 0; a < cells; a += span) {
      const b = a + span
      const left = start + step * a
      const right = start + step * b
      const mid = Math.min(a + 1, cells - 1)
      const inner = start + step * mid + inward
      result.push(left, right, inner)
      if (a > 0 && mid > a) result.push(left, inner, inner - step)
      if (b < cells && b > mid) result.push(right, inner + step, inner)
    }
  }
  strip(1, 0, 1, width)
  strip(2, cells, width, -1)
  strip(4, width ** 2 - 1, -1, -width)
  strip(8, cells * width, -width, 1)
  return new Uint16Array(result)
}

export const patterns = Array.from({ length: 16 }, (_, mask) => indices(mask))
