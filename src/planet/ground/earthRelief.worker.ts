import type { Job } from '../../core/contracts'
import { earthGround } from './earth'

let oracle: ReturnType<typeof earthGround> | undefined
// The owner sends its verified snapshot once, ahead of W1's first job.
self.onmessage = ({ data }: MessageEvent<Job | { bits: Uint8Array; seed: number }>) => {
  if ('bits' in data) {
    if (oracle) throw Error('Relief worker already bound')
    oracle = earthGround(data.bits, data.seed)
    return
  }
  const { id, domain, key, seed, params } = data
  if (domain !== 'terrain' || key !== 'ocean' || !oracle || oracle.seed !== seed || data.shared)
    throw Error('Mismatched relief worker')
  const result = oracle.tile(params)
  self.postMessage({ id, result }, [result.buffer])
}
