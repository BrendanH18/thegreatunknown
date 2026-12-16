import type { readHistory } from './history'

interface Evidence {
  visit:
    | { readonly source: 'v1'; readonly timeTdbSeconds: null }
    | { readonly source: 'primary' | 'arrival'; readonly timeTdbSeconds: number }
    | null
  surveySource: 'v1' | 'event' | null
  recordedArrivals: number
  lastArrivalTdbSeconds: number | null
  firstRecordedLandingTdbSeconds: number | null
}

// Only consume the verified result of readHistory or advanceHistory. A visit
// can be a primary change without an arrival, and a scan need not be either.
// Keep one summary per visited or surveyed ID, never the snapshot or events.
export function indexHistory({ record }: Awaited<ReturnType<typeof readHistory>>) {
  const { prefix, snapshot, events } = record
  const { visited, discoveries } = snapshot.journal
  const rows = new Map<string, Evidence>()
  function row(id: string) {
    let value = rows.get(id)
    if (!value) {
      value = {
        visit: null,
        surveySource: null,
        recordedArrivals: 0,
        lastArrivalTdbSeconds: null,
        firstRecordedLandingTdbSeconds: null,
      }
      rows.set(id, value)
    }
    return value
  }

  const legacy = Object.freeze({ source: 'v1', timeTdbSeconds: null } as const)
  for (let i = 0; i < prefix.visits; i++) row(visited[i]!).visit = legacy
  for (const [i, d] of discoveries.entries())
    row(d.bodyId).surveySource = i < prefix.discoveries ? 'v1' : 'event'
  for (const { kind, bodyId, time } of events) {
    if (kind === 'landing') row(bodyId).firstRecordedLandingTdbSeconds = time
    if (kind !== 'primary' && kind !== 'arrival') continue
    const value = row(bodyId)
    value.visit ??= Object.freeze({ source: kind, timeTdbSeconds: time })
    if (kind === 'arrival') {
      value.recordedArrivals++
      value.lastArrivalTdbSeconds = time
    }
  }

  for (const value of rows.values()) Object.freeze(value)
  return {
    source: prefix.source,
    sinceTdbSeconds: prefix.time,
    landedAtPrefix: prefix.landedOn,
    entry: (id: string): Readonly<Evidence> | null => rows.get(id) ?? null,
  } as const
}
