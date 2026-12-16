import { createRandom } from '../core'
import type { JobPool } from '../core/contracts'
import { createBatchedVoyage } from '../universe/skyBatch'
import { createObservationIndex, type Observation } from '../universe/observationIndex'
import type { Target } from './contracts'

export class SelectionError extends Error {}

function supported(target: Target, proof: Observation) {
  switch (target.key) {
    case 'hole':
      return proof.display === 'telescope' && proof.route.system.star.id === target.id
    case 'pulsar':
      // A refused arrival still has a usable remote beam profile.
      return (
        'route' in proof && proof.route.system.star.id === target.id && !!proof.route.profile.beam
      )
    case 'nebula':
      return 'cloud' in proof && proof.cloud.id === target.id
    default:
      return (
        proof.display === 'anomaly' &&
        proof.finding.kind === target.key &&
        proof.finding.id === target.id
      )
  }
}

// Borrow only the ordinary worker queue. A voyage owns its caches, index
// and cancellation signals, never the live sky lane or flight authority.
export async function resolveTarget(target: Target, pool: JobPool, signal: AbortSignal) {
  const { seed, id } = target
  const voyage = await createBatchedVoyage('sandbox', seed, createRandom(seed), pool, signal)
  signal.throwIfAborted()
  if (target.key === 'sun' || target.key === 'jupiter') {
    if (voyage.sol.star.id !== 'sun' || !voyage.sol.bodies.some((body) => body.id === id))
      throw new SelectionError('This body is missing from the Solar System.')
    return { voyage, proof: null, check: () => signal.throwIfAborted() }
  }
  const index = createObservationIndex(voyage, seed, signal)
  const page = await index.page({ kind: 'exact', id }, null, signal)
  signal.throwIfAborted()
  const row = page.rows[0]
  if (!row || row.id !== id || row.seed !== seed || row.mode !== 'sandbox')
    throw new SelectionError('No matching record in this expedition.')
  const proof = await index.select(row, 0, signal)
  const check = () => {
    signal.throwIfAborted()
    if (!index.isCurrent(proof)) throw new SelectionError('This observation has expired.')
  }
  check()
  if (proof.row !== row || proof.time !== 0 || proof.arrival !== null || proof.progression)
    throw new SelectionError('The observation does not match this record.')
  if (!supported(target, proof)) throw new SelectionError(proof.reason)
  return { voyage, proof, check }
}
