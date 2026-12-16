import type { Job } from '../core/contracts'
import { cellKey } from './starSchema'

export const width = 4
export interface Request {
  revision: number
  jobs: Job[]
}
export interface Reply {
  revision: number
  groups: { id: number; key: string; seed: number; rows: Float64Array; checksum: number }[]
}

// Corruption check for the private transport, including whole-row truncation.
// The worker remains trusted for generation.
export function checksum(rows: Float64Array) {
  const words = new Uint32Array(rows.buffer, rows.byteOffset, rows.length * 2)
  let h = rows.length
  for (const word of words) h = Math.imul(h ^ word, 16777619)
  return h >>> 0
}

export function generate({ revision, jobs }: Request, handler: (job: Job) => Float64Array): Reply {
  if (
    !Number.isSafeInteger(revision) ||
    revision < 1 ||
    !Array.isArray(jobs) ||
    !jobs.length ||
    jobs.length > width
  )
    throw new RangeError('Invalid sky batch')
  let previous = 0
  for (const job of jobs) {
    const { id, key, seed, domain, params, shared } = job
    if (
      !Number.isSafeInteger(id) ||
      id <= previous ||
      domain !== 'stars' ||
      shared !== undefined ||
      seed !== seed >>> 0 ||
      seed !== jobs[0]!.seed ||
      !(params instanceof Float64Array) ||
      params.length !== 3 ||
      cellKey(params[0]!, params[1]!, params[2]!) !== key
    )
      throw new RangeError('Invalid sky address')
    previous = id
  }
  return {
    revision,
    groups: jobs.map((job) => {
      const rows = handler(job)
      return { id: job.id, key: job.key, seed: job.seed, rows, checksum: checksum(rows) }
    }),
  }
}
