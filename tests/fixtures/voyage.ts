import { createRandom } from '../../src/core/random'
import type { Mode } from '../../src/core/contracts'
import { starsJob } from '../../src/universe/stars.worker'
import { createVoyage } from '../../src/universe/voyage'

/** The real catalogue and generator, running each star job in place. */
export function openVoyage(mode: Mode, seed: number, signal: AbortSignal, starter?: boolean) {
  const jobs = {
    submit: async (job: Parameters<typeof starsJob>[0]) => starsJob(job),
    stats: () => ({}),
    dispose() {},
  }
  return createVoyage(mode, seed, createRandom(seed), jobs, signal, starter)
}
