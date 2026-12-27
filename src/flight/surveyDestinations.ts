import type { Journal, Star, Voyage } from '../core/contracts'
import { dustRange, scanRange } from '../game/payload'
import { insertion } from './journeyOrbit'

// Read only the opening cells in their stable cell and slot order. Resolve
// each primary independently, as the journey does, at the paused epoch.
export async function surveyDestinations(
  voyage: Voyage,
  candidates: readonly Star[],
  current: string,
  journal: Journal,
  time: number,
  signal: AbortSignal,
) {
  signal.throwIfAborted()
  const { visited, discoveries, sampled } = journal
  // Only rely on permanent scanner upgrades, even if the ship changes fittings.
  const level = journal.upgrades.scanner
  const scanner = scanRange(level)
  const seen = new Set(visited)
  seen.add(current)
  seen.add(voyage.home.id)
  for (const { bodyId } of discoveries) seen.add(bodyId)
  for (const id of sampled) seen.add(id)
  const targets: Star[] = []
  for (const [index, { id }] of candidates.entries()) {
    // Cached resolves may all complete in microtasks. Allow close or a
    // new selection to interrupt even a long run of unfit systems.
    if (index && index % 4 === 0) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0))
      signal.throwIfAborted()
    }
    if (!id.startsWith('gen/') || seen.has(id)) continue
    seen.add(id)
    // Let a shared physical cell read drain before this chart lane is reused.
    const destination = await voyage.resolve(id)
    signal.throwIfAborted()
    if (!destination?.available || destination.star.id !== id) continue
    const system = voyage.system(destination.star)
    let ship
    try {
      ship = insertion(system, destination, time)
    } catch (error) {
      if (!(error instanceof RangeError)) throw error
      continue // No safe assisted insertion at this epoch.
    }
    const body = system.bodies.find((b) => b.id === ship.frameId)
    if (!body || body.kind === 'star' || body.parentId !== id || seen.has(body.id)) continue
    const { x, y, z } = ship.position
    const height = Math.sqrt(x * x + y * y + z * z) - body.radius
    if (height >= 0 && height <= Math.min(scanner, dustRange(body))) targets.push(destination.star)
    if (targets.length === 6) break
  }
  signal.throwIfAborted()
  if (
    visited !== journal.visited ||
    discoveries !== journal.discoveries ||
    sampled !== journal.sampled ||
    level !== journal.upgrades.scanner
  )
    throw new DOMException('Survey changed', 'AbortError')
  return targets
}
