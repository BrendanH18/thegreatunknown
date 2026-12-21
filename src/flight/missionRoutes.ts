import type { Discovery, Journal, ReturnTarget, Voyage } from '../core/contracts'
import { surveyWorld } from '../core/missions'
import { journalLimit, yieldTask } from '../game/validation'

// Limit both sparse journal scans and groups of potentially expensive system
// generations. Even cached catalogue reads can otherwise starve the close event.
const scanBatch = 1024
const lookupBatch = 64

async function readSystem(
  voyage: Voyage,
  systemId: string,
  visited: ReadonlySet<string>,
  signal: AbortSignal,
) {
  const star = await voyage.authority.star(systemId, signal)
  signal.throwIfAborted()
  if (star?.id !== systemId) return null
  const system = voyage.system(star)
  if (system.star.id !== systemId) return null
  // Landability would exclude gas giants. A parent alone would also admit
  // a binary companion. Check the actual bodies, including moons.
  const worlds = new Set<string>()
  for (const body of system.bodies)
    if (visited.has(body.id) && body.parentId && body.orbit && surveyWorld(body))
      worlds.add(body.id)
  return { name: systemId === 'sun' ? 'Sol' : star.name, worlds }
}

/** Resolve the paused journal in discovery order, newest first. Only the
 * voyage can identify a world's system. A pilot's alias is for display. */
export async function resolveReturns(
  voyage: Voyage,
  journal: Journal,
  signal: AbortSignal,
): Promise<readonly ReturnTarget[]> {
  signal.throwIfAborted()
  const { authority } = voyage
  const { discoveries, visited: visits } = journal
  if (
    journal.mode !== authority.mode ||
    journal.seed !== authority.seed ||
    authority.homeId !== voyage.home.id ||
    visits.length > journalLimit ||
    discoveries.length > journalLimit
  )
    throw new RangeError('Journal does not match this voyage')
  if (!discoveries.length || !visits.length) return []

  function check() {
    signal.throwIfAborted()
    if (visits !== journal.visited || discoveries !== journal.discoveries)
      throw new DOMException('Survey changed', 'AbortError')
  }
  const visited = new Set<string>()
  for (let i = 0; i < visits.length; i++) {
    if (i && i % scanBatch === 0) {
      await yieldTask()
      check()
    }
    visited.add(visits[i]!)
  }

  // Reuse only small ID sets for this request. Never keep generated systems,
  // star records or aliases alive across a rename, jump or new voyage.
  const systems = new Map<string, Awaited<ReturnType<typeof readSystem>>>()
  const targets: ReturnTarget[] = []
  let end = discoveries.length
  while (end) {
    const batch: Discovery[] = []
    const stop = Math.max(0, end - scanBatch)
    while (end > stop && batch.length < lookupBatch) {
      const discovery = discoveries[--end]!
      if (visited.has(discovery.bodyId)) batch.push(discovery)
    }
    if (batch.length) {
      const identities = await authority.bodies(
        batch.map((d) => d.bodyId),
        signal,
      )
      check()
      if (identities.length !== batch.length) throw new RangeError('Incomplete survey lookup')
      for (const [i, { bodyId, name }] of batch.entries()) {
        const row = identities[i]
        if (row?.id !== bodyId || row.systemId === bodyId) continue
        const { systemId } = row
        // A voyage starts at home without an arrival entry.
        if (systemId !== authority.homeId && !visited.has(systemId)) continue
        if (!systems.has(systemId)) {
          systems.set(systemId, await readSystem(voyage, systemId, visited, signal))
          check()
        }
        const entry = systems.get(systemId)
        if (entry?.worlds.delete(bodyId))
          targets.push(Object.freeze({ bodyId, systemId, name, system: entry.name }))
      }
    }
    if (end) {
      await yieldTask()
      check()
    }
  }
  return Object.freeze(targets)
}
