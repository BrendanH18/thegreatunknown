import type { Authority, Save, SaveStore, Star } from '../core/contracts'
import { starterLayout } from '../core/spot'
import { importSnapshot } from './storage'
import { validId, yieldTask } from './validation'

function requireMatch(ok: boolean): asserts ok {
  if (!ok) throw new RangeError('Saved voyage does not match the selected universe')
}

function matches(s: Star, trusted: Star | null) {
  return (
    trusted !== null &&
    s.id === trusted.id &&
    s.name === trusted.name &&
    s.spectralClass === trusted.spectralClass &&
    s.absoluteMagnitude === trusted.absoluteMagnitude &&
    s.temperature === trusted.temperature &&
    s.mass === trusted.mass &&
    s.position.x === trusted.position.x &&
    s.position.y === trusted.position.y &&
    s.position.z === trusted.position.z
  )
}

async function resolve(save: Save, authority: Authority, signal: AbortSignal) {
  const { system, journal: j, targetId, ship } = save
  const { homeId } = authority
  const starter = starterLayout(j)
  requireMatch(
    j.mode === authority.mode &&
      j.seed === authority.seed &&
      save.generatorVersion === authority.generatorVersion &&
      validId(homeId) &&
      (j.mode === 'unknown' || homeId === 'sun'),
  )
  const star = await authority.star(system.id, signal)
  signal.throwIfAborted()
  requireMatch(matches(system, star))

  // Every jump records the destination star. A primary can be visited
  // without discovery, and a survey can cross an SOI without a visit.
  const visitedStars = new Set<string>()
  let travelled = false
  const local = new Set([system.id, ship.frameId])
  if (targetId !== null) local.add(targetId)

  async function checkBatch(ids: string[], source: 'local' | 'visit' | 'discovery') {
    signal.throwIfAborted()
    const rows = await authority.bodies(Object.freeze(ids), signal, starter)
    signal.throwIfAborted()
    requireMatch(rows.length === ids.length)
    for (const [i, id] of ids.entries()) {
      const row = rows[i]
      requireMatch(
        !!row && row.id === id && validId(row.systemId) && typeof row.landable === 'boolean',
      )
      const root = row.systemId
      if (local.has(id)) requireMatch(root === system.id)
      if (ship.landed && id === ship.frameId) requireMatch(row.landable && id !== root)
      if (source === 'visit' && id === root) {
        visitedStars.add(root)
        if (root !== homeId) travelled = true
      }
      if (root !== homeId) {
        requireMatch(j.upgrades.jump > 0)
        // An arrival is recorded before the first primary in that system.
        if (source !== 'local') requireMatch(visitedStars.has(root))
      }
    }
  }

  await checkBatch([...local], 'local')
  // Samples are already a subset of discoveries. Bound even cached lookups
  // and yield to a real task so input can abort an all-synchronous cache hit.
  for (const list of [j.visited, j.discoveries]) {
    for (let i = 0; i < list.length; i += 256) {
      if (i) await yieldTask()
      const ids = list.slice(i, i + 256).map((v) => (typeof v === 'string' ? v : v.bodyId))
      await checkBatch(ids, list === j.visited ? 'visit' : 'discovery')
    }
  }
  if (j.cooldown > 0) requireMatch(travelled)
  if (travelled || system.id !== homeId) requireMatch(visitedStars.has(system.id))
}

// The caller supplies a selection independent of the save and owns the
// catalogue resources. Never write, repair, or install a flight here.
export async function loadRecords(store: SaveStore, authority: Authority, signal: AbortSignal) {
  signal.throwIfAborted()
  let abort!: () => void
  const cancelled = new Promise<never>((_, reject) => {
    abort = () => reject(signal.reason)
    signal.addEventListener('abort', abort, { once: true })
  })
  async function read() {
    const input = await store.load()
    signal.throwIfAborted()
    if (input === null) return null
    const save = await importSnapshot(input, signal)
    signal.throwIfAborted()
    await resolve(save, authority, signal)
    signal.throwIfAborted()
    return save
  }
  try {
    // A resolver can ignore cancellation or settle late. Race just once,
    // keeping both branches observed without accumulating abort listeners.
    return await Promise.race([read(), cancelled])
  } finally {
    signal.removeEventListener('abort', abort)
  }
}
