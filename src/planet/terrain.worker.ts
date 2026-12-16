import type { JobHandler } from '../core/contracts'
import { tileLength, writeTile } from './ground/tile'

/** key = Body.kind, params = [mean radius (m), face, level, column, row]. */
export const terrainJob: JobHandler = ({ domain, key, seed, params, shared }) => {
  if (domain !== 'terrain') throw new RangeError('Expected terrain job')
  const ready = shared && new Int32Array(shared, 0, 1)
  if (ready && Atomics.load(ready, 0) !== 0) throw new Error('Tile already published')
  const out = shared ? new Float64Array(shared, 8, tileLength) : new Float64Array(tileLength)
  writeTile(key, seed, params, out)
  if (ready) Atomics.store(ready, 0, 1)
  return out
}
