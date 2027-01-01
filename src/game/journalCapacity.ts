import type { Journal } from '../core/contracts'
import { journalLimit } from './validation'

export const eventFull = 'Voyage event log full'

export function primaryFits(
  visited: ReadonlySet<string>,
  id: string,
  landed: boolean,
  remaining: number,
) {
  if (visited.has(id)) return !landed || remaining > 0
  // A first visit on the surface also needs a landing event.
  return visited.size < journalLimit && remaining >= (landed ? 2 : 1)
}

// A journal alone cannot tell us how many arrival, landing or legacy rows
// accompanied it. Pair the two consumers of the same checkpoint by identity.
// Neither the wire format nor the lifetime of the checkpoint changes.
const checkpoints = new WeakMap<Journal, { count: number }>()
function checkpoint(j: Journal) {
  let entry = checkpoints.get(j)
  if (!entry) {
    entry = { count: 0 }
    checkpoints.set(j, entry)
  }
  return entry
}

export function rememberEvents(j: Journal, count: number) {
  checkpoint(j).count = count
}

// The root can construct progression before the recorder. Read the initial
// count lazily, then charge this fork alone. Reconcile with successful
// observations for events originating in the recorder (settled landings).
interface Budget {
  remaining: number
  settled: boolean
  omittedLanding: string | null
}
export const active = new WeakMap<Journal, Budget>()
export function trackCapacity(j: Journal, saved?: Journal) {
  const initial = saved && checkpoint(saved)
  let left = saved && active.get(saved)?.remaining
  const budget: Budget = {
    settled: false,
    omittedLanding: null,
    get remaining() {
      return left ?? journalLimit - (initial?.count ?? 0)
    },
    set remaining(value: number) {
      left = value
    },
  }
  active.set(j, budget)
  return budget
}

export function remainingEvents(j: Journal) {
  return active.get(j)?.remaining ?? journalLimit - (checkpoints.get(j)?.count ?? 0)
}

/** Where to browse for another world. Every seed models at least 20 systems
 * for Survey targets. Name Regions too before a pilot can use them all up. */
export function surveyList({ visited }: Journal) {
  let systems = 0
  for (const id of visited) if (/^gen\/1\/[^/]+\/\d+$/.test(id)) systems++
  return systems < 16 ? 'Survey targets' : 'Survey targets or Regions'
}
