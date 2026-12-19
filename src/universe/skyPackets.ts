import type { Job, Star } from '../core/contracts'
import { checksum } from './skyBatchWire'
import { capacity, stride } from './starSchema'

// Send two pairs down the existing FIFO so decoding the first can
// overlap generation of the second. Four pending cells, one worker.
export const width = 2
export const prefix = 'sky/1/'
export const header = 3 // job ID, seed, checksum
// The response includes [x,y,z,visible] per cell. Even the largest
// permitted packet still fits a single ordinary 640-row job.
export const packetLimit = Math.floor((capacity * stride - header - 4 * width) / (width * stride))

export interface SparseCell {
  key: string
  x: number
  y: number
  z: number
  count: number
  mixed: boolean
  shared?: boolean
}

export function pack(id: number, seed: number, cells: SparseCell[]): Job {
  const params = new Float64Array(4 * cells.length)
  for (let i = 0; i < cells.length; i++) {
    const { x, y, z, count } = cells[i]!
    params[4 * i] = x
    params[4 * i + 1] = y
    params[4 * i + 2] = z
    params[4 * i + 3] = count
  }
  const key = prefix + cells.map((cell) => cell.key).join('/')
  return { id, seed, domain: 'stars', key, params }
}

export function unpack(
  job: Job,
  cells: SparseCell[],
  result: Float64Array,
  decode: (key: string, rows: Float64Array, x: number, y: number, z: number) => Star[],
) {
  let offset = header + 4 * cells.length
  const length = cells.reduce((sum, cell) => sum + cell.count * stride, offset)
  if (
    !(result instanceof Float64Array) ||
    !(result.buffer instanceof ArrayBuffer) ||
    result.byteLength !== result.buffer.byteLength ||
    result.length !== length ||
    result[0] !== job.id ||
    result[1] !== job.seed ||
    result[2] !== checksum(result.subarray(header))
  )
    throw new Error('Invalid sky packet')
  // No prefix can reach the cache before all coordinates, slots and
  // profiles pass the single-cell decoder.
  return cells.map(({ key, count, mixed, x, y, z }, i) => {
    const p = header + i * 4
    const size = result[p + 3]!
    if (
      result[p] !== x ||
      result[p + 1] !== y ||
      result[p + 2] !== z ||
      !Number.isInteger(size) ||
      size < 0 ||
      size > count ||
      (!mixed && size !== count)
    )
      throw new Error('Invalid sky cell')
    const start = offset
    offset += count * stride
    const end = start + size * stride
    const stars = decode(key, result.subarray(start, end), x, y, z)
    if (size && result[end - stride]! >= count) throw new Error('Invalid sky slot')
    // The catalogue mask can leave reserved rows unused. Reject a
    // shortened visible count that would silently hide complete rows.
    for (let slot = end; slot < offset; slot++)
      if (result[slot] !== 0) throw new Error('Invalid sky padding')
    return stars
  })
}
