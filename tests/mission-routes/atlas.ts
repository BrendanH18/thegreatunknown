import type { Action, JobPool } from '../../src/core/contracts'
import { createRandom } from '../../src/core/random'
import { createAtlasRoute } from '../../src/flight/atlasRoute'
import { resolveReturns } from '../../src/flight/missionRoutes'
import { sample } from '../../src/render/precision/route'
import { createVoyage } from '../../src/universe'
import { starsJob } from '../../src/universe/stars.worker'

// Boat-only browser fixture. Use the actual voyage, atlas and quote with a
// paused host that records dispatches instead of starting another flight.
export async function mount() {
  const { flight: f, journal: j } = sample(400_000).session
  const flight = { ...f, paused: false, ship: { ...f.ship, frameId: 'earth', fuel: 18_000 } }
  const system = 'gen/1/42,-1,-2/0'
  const bodyId = system + '/disk/p1'
  const journal = {
    ...j,
    seed: 0,
    objective: 'Survey',
    data: 4,
    upgrades: { engine: 3, scanner: 3, shield: 3, jump: 3 },
    discoveries: [{ bodyId, time: 0, first: true, name: 'Earth' }],
    visited: ['earth', system, bodyId, 'sun'],
  }
  const jobs: JobPool = { submit: async (job) => starsJob(job), stats: () => ({}), dispose() {} }
  const signal = new AbortController().signal
  const random = createRandom(0)
  const voyage = await createVoyage('sandbox', 0, random, jobs, signal)
  const actions: Action[] = []
  try {
    const [target] = await resolveReturns(voyage, journal, signal)
    if (!target) throw new Error('No return destination')
    const atlas = createAtlasRoute(
      document.querySelector('main')!,
      (action) => actions.push(action),
      voyage.home,
      journal,
      random,
      jobs,
      () => flight,
      () => null,
    )
    return {
      atlas,
      flight,
      journal,
      target,
      actions,
      dispose() {
        atlas.dispose()
        voyage.dispose()
      },
    }
  } catch (error) {
    voyage.dispose()
    throw error
  }
}
