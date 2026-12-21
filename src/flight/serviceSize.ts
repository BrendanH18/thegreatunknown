import type { Burn, FlightRecord, Journal } from '../core/contracts'
import { archiveCounts, archiveWeight } from '../game/archivePressure'
import { journalLimit } from '../game/validation'
import type { trackFlight } from './journeyRecord'

// Bound one checkpoint in C1807 admission units. Multiple detached graphs
// coexist during confirmation. This is neither a heap limit nor validation.
const budget = 1024 * 1024
const unknown = 'Cannot size the journal · return to flight and reopen Service'
const oversized = 'Journal too large for service · keep flying or start a new Sandbox'

export function fitsService(record: FlightRecord) {
  return archiveWeight(archiveCounts(record)) <= budget
}

export function serviceCheckpoint(
  journal: Journal,
  nodes: readonly Burn[],
  log: Pick<ReturnType<typeof trackFlight>, 'stats' | 'snapshot'>,
): FlightRecord | string {
  const { visited, sampled, discoveries } = journal
  const stats: ReturnType<typeof log.stats> & { fieldSamples?: number; portCalls?: number } =
    log.stats()
  // Private recorder events include revisits, and a legacy prefix can
  // contain visits with no events at all. Never derive one from the other.
  if (
    !Array.isArray(nodes) ||
    !Array.isArray(visited) ||
    !Array.isArray(sampled) ||
    !Array.isArray(discoveries) ||
    stats?.disposed !== false ||
    stats.broken !== false ||
    !Number.isSafeInteger(stats.events) ||
    stats.visits !== visited.length ||
    stats.discoveries !== discoveries.length ||
    stats.remaining !== journalLimit - stats.events
  )
    return unknown
  const counts = {
    nodes: nodes.length,
    visited: visited.length,
    sampled: sampled.length,
    discoveries: discoveries.length,
    events: stats.events,
    fieldSamples: stats.fieldSamples ?? 0,
    portCalls: stats.portCalls ?? 0,
  }
  const weight = archiveWeight(counts)
  if (!Number.isFinite(weight)) return unknown
  if (weight > budget) return oversized
  if (nodes.length) return 'Finish guidance and clear the burn plan first'

  const record = log.snapshot()
  const actual = archiveCounts(record)
  if (
    actual.events !== counts.events ||
    actual.visited !== counts.visited ||
    actual.sampled !== counts.sampled ||
    actual.discoveries !== counts.discoveries ||
    actual.fieldSamples !== counts.fieldSamples ||
    actual.portCalls !== counts.portCalls ||
    actual.nodes !== counts.nodes
  )
    return unknown
  return record
}
