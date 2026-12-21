import type { Discovery, Journal, MissionOrder, ReturnTarget, Voyage } from '../core/contracts'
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
  const worlds = new Map<string, string>()
  for (const body of system.bodies)
    if (visited.has(body.id) && body.parentId && body.orbit && surveyWorld(body))
      worlds.set(body.id, body.name)
  return { name: systemId === 'sun' ? 'Sol' : star.name, worlds }
}

/** Resolve the paused journal in discovery order, newest first. Only the
 * voyage can identify a world's system. A pilot's alias is for display.
 * An active assignment may also need a route to an unscanned home world. */
export async function resolveReturns(
  voyage: Voyage,
  journal: Journal,
  signal: AbortSignal,
  anchor?: MissionOrder | null,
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
  if ((!discoveries.length && !anchor) || !visits.length) return []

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

  // Cache only visited world names by ID. Never keep generated systems,
  // star records or aliases alive across a rename, jump or new voyage.
  const systems = new Map<string, Awaited<ReturnType<typeof readSystem>>>()
  const targets: ReturnTarget[] = []
  let unscanned = anchor && visited.has(anchor.bodyId) ? anchor : null
  let end = discoveries.length
  while (end || unscanned) {
    const batch: (Discovery | MissionOrder)[] = []
    const stop = Math.max(0, end - scanBatch)
    while (end > stop && batch.length < lookupBatch) {
      const discovery = discoveries[--end]!
      if (discovery.bodyId === unscanned?.bodyId) unscanned = null
      if (visited.has(discovery.bodyId)) batch.push(discovery)
    }
    // A landing or station call can precede the first scan. After giving
    // journal aliases priority, verify that route through the same batch.
    // Return signal eligibility still requires a discovery in missionOffers.
    if (!end && unscanned && batch.length < lookupBatch) {
      batch.push(unscanned)
      unscanned = null
    }
    if (batch.length) {
      const identities = await authority.bodies(
        batch.map((d) => d.bodyId),
        signal,
      )
      check()
      if (identities.length !== batch.length) throw new RangeError('Incomplete survey lookup')
      for (const [i, candidate] of batch.entries()) {
        const { bodyId } = candidate
        const row = identities[i]
        if (row?.id !== bodyId || row.systemId === bodyId) continue
        const { systemId } = row
        if ('systemId' in candidate && candidate.systemId !== systemId) continue
        // A voyage starts at home without an arrival entry.
        if (systemId !== authority.homeId && !visited.has(systemId)) continue
        if (!systems.has(systemId)) {
          systems.set(systemId, await readSystem(voyage, systemId, visited, signal))
          check()
        }
        const entry = systems.get(systemId)
        const catalogueName = entry?.worlds.get(bodyId)
        if (!entry || !catalogueName) continue
        const name = 'name' in candidate ? candidate.name : catalogueName
        if (!name) continue
        entry.worlds.delete(bodyId)
        targets.push(
          Object.freeze({
            bodyId,
            systemId,
            name,
            system: entry.name,
            ...(name !== catalogueName && { catalogueName }),
          }),
        )
      }
    }
    if (end || unscanned) {
      await yieldTask()
      check()
    }
  }
  return Object.freeze(targets)
}
