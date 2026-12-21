import type { Discovery, FieldSample, Save, ShipLog } from '../core/contracts'
import { sampleLimit } from '../core/field'
import { portIds } from '../core/ports'
import { complete } from './guide'
import { rememberEvents } from './journalCapacity'
import { loadRecords } from './records'
import { prepareSnapshot } from './storage'
import { items, validId, validateSave, yieldTask } from './validation'

// Private structured-clone format. The embedded snapshot is authoritative
// for the generator, seed, mode, ordered unique IDs and current aliases.
// The prefix marks the last point before event recording began.
interface Prefix {
  source: 'v1' | 'new'
  time: number
  systemId: string
  landedOn: string | null
  visits: number
  discoveries: number
  completed: boolean
}

interface HistoryEvent {
  sequence: number
  time: number
  kind: 'arrival' | 'primary' | 'landing' | 'discovery' | 'complete'
  systemId: string
  bodyId: string
}

interface History {
  version: 2
  snapshot: Save
  prefix: Readonly<Prefix>
  events: readonly Readonly<HistoryEvent>[]
}

interface Identity {
  id: string
  systemId: string
  landable: boolean
}

interface Authority extends Omit<Parameters<typeof loadRecords>[1], 'bodies'> {
  bodies(ids: readonly string[], signal: AbortSignal): Promise<readonly (Identity | null)[]>
}

const limit = 65_536
function check(condition: boolean): asserts condition {
  if (!condition) throw new RangeError('Invalid voyage history')
}

function shape(row: object, fields: string[]) {
  check(
    !!row &&
      Object.getPrototypeOf(row) === Object.prototype &&
      Object.keys(row).length === fields.length &&
      fields.every((key) => Object.hasOwn(row, key)),
  )
}

// Like v1, accept signed TDB seconds only while a 60 Hz step still advances.
function epoch(time: number) {
  return Number.isFinite(time) && time + 1 / 60 > time && time - 1 / 60 < time
}

function capture(input: Save | History): History {
  if (input?.version !== 1 && input?.version !== 2) throw Error('Incompatible history version')
  const snapshot = input.version === 1 ? input : input.snapshot
  // Bound the graph before making a detached copy, including on import.
  validateSave(snapshot)
  const j = snapshot.journal
  if (input.version === 1) {
    return {
      version: 2,
      snapshot: structuredClone(snapshot),
      prefix: Object.freeze({
        source: 'v1',
        time: snapshot.time,
        systemId: snapshot.system.id,
        landedOn: snapshot.ship.landed ? snapshot.ship.frameId : null,
        visits: j.visited.length,
        discoveries: j.discoveries.length,
        completed: j.objective === complete,
      }),
      events: Object.freeze([]),
    }
  }
  shape(input, ['version', 'snapshot', 'prefix', 'events'])
  const { prefix: p, events } = input
  shape(p, ['source', 'time', 'systemId', 'landedOn', 'visits', 'discoveries', 'completed'])
  check(
    (p.source === 'v1' || p.source === 'new') &&
      validId(p.systemId) &&
      (p.landedOn === null || (p.source === 'v1' && validId(p.landedOn))) &&
      epoch(p.time) &&
      p.time <= snapshot.time &&
      typeof p.completed === 'boolean' &&
      Number.isInteger(p.visits) &&
      p.visits >= 0 &&
      p.visits <= j.visited.length &&
      Number.isInteger(p.discoveries) &&
      p.discoveries >= 0 &&
      p.discoveries <= j.discoveries.length,
  )
  check(
    Array.isArray(events) && events.length <= limit && Object.keys(events).length === events.length,
  )
  let time = p.time
  const rows: HistoryEvent[] = []
  for (let i = 0; i < events.length; i++) {
    check(Object.hasOwn(events, i))
    const e = events[i]!
    shape(e, ['sequence', 'time', 'kind', 'systemId', 'bodyId'])
    check(
      e.sequence === i + 1 &&
        epoch(e.time) &&
        e.time >= time &&
        e.time <= snapshot.time &&
        validId(e.systemId) &&
        validId(e.bodyId) &&
        ['arrival', 'primary', 'landing', 'discovery', 'complete'].includes(e.kind),
    )
    time = e.time
    rows.push(Object.freeze({ ...e }))
  }
  return {
    version: 2,
    snapshot: structuredClone(snapshot),
    prefix: Object.freeze({ ...p }),
    events: Object.freeze(rows),
  }
}

// Reuse C507's ordered, cancellable lookups. Every event must refer to
// an ID already resolved for the snapshot. Never store catalogue objects.
async function resolve(snapshot: Save, authority: Authority, signal: AbortSignal) {
  const identities = new Map<string, Identity>()
  await loadRecords(
    {
      load: () => prepareSnapshot(snapshot, signal),
      async save() {
        throw Error('Read only')
      },
      stats: () => ({}),
      dispose() {},
    },
    {
      ...authority,
      star: (id, signal) => authority.star(id, signal),
      async bodies(ids, signal) {
        const rows = await authority.bodies(ids, signal)
        signal.throwIfAborted()
        check(rows.length === ids.length)
        for (const row of rows) {
          check(!!row && typeof row.landable === 'boolean')
          const { id, systemId, landable } = row
          const old = identities.get(id)
          check(!old || (old.systemId === systemId && old.landable === landable))
          identities.set(id, { id, systemId, landable })
        }
        return rows
      },
    },
    signal,
  )
  return identities
}

type Evidence = { source: 'v1' | 'new' | 'event'; time: number | null }
type Survey = Discovery & { source: 'v1' | 'event'; systemId: string; sampled: boolean }

export async function readHistory(
  input: Save | History,
  authority: Authority,
  signal: AbortSignal,
  fieldSamples: readonly FieldSample[] = [],
  shipLog?: ShipLog,
) {
  signal.throwIfAborted()
  check(Array.isArray(fieldSamples) && fieldSamples.length <= sampleLimit)
  const calls = shipLog?.calls ?? []
  check(Array.isArray(calls) && calls.length <= portIds.length)
  const berth = shipLog?.berth
  // A return to a port updates its last visit in place. Replay both
  // endpoints in time order, including calls spanning a trip outside Sol.
  const captures: NonNullable<ShipLog['berth']>[] = []
  for (const { bodyId, first, last } of calls) {
    captures.push({ bodyId, time: first })
    if (last !== first) captures.push({ bodyId, time: last })
  }
  captures.sort((a, b) => a.time - b.time)
  const record = Object.freeze(capture(input))
  const { snapshot, prefix: p, events } = record
  const identities = await resolve(snapshot, authority, signal)
  signal.throwIfAborted()
  const j = snapshot.journal
  const legacy = p.source === 'v1'
  const home = authority.homeId
  if (!legacy) check(p.systemId === home && !p.visits && !p.discoveries && !p.completed)
  const systems = new Map<string, Evidence>()
  const visited = new Set<string>()
  const sampled = new Set(j.sampled)
  const discoveries = new Map<string, Survey>()
  const landings = new Map<string, Readonly<HistoryEvent>>()
  let completion: Evidence | null = null
  let current = p.systemId
  let nextDiscovery = 0

  function visit(id: string) {
    check(j.visited[visited.size] === id && !visited.has(id))
    visited.add(id)
  }

  function discover(d: Discovery, source: Survey['source']) {
    const { bodyId } = d
    const { systemId } = identities.get(bodyId)!
    check(systemId === home || visited.has(systemId))
    discoveries.set(bodyId, Object.freeze({ ...d, source, systemId, sampled: sampled.has(bodyId) }))
    nextDiscovery++
  }

  function finish(time: number | null): Evidence {
    check(
      !completion &&
        discoveries.has('earth') &&
        discoveries.has('moon') &&
        j.objective === complete,
    )
    return Object.freeze({ source: time === null ? 'v1' : 'event', time })
  }

  // Journal.visited mixes stellar destinations and primaries. It proves
  // presence, never an arrival count, timestamp or landing.
  const unknown = Object.freeze({ source: 'v1', time: null } as const)
  systems.set(current, legacy ? unknown : Object.freeze({ source: 'new', time: p.time }))
  for (let i = 0; i < p.visits; i++) {
    const id = j.visited[i]!
    visit(id)
    systems.set(identities.get(id)!.systemId, unknown)
  }
  check(
    (current === home && systems.size === 1) ||
      (visited.has(current) && identities.get(current)?.systemId === current),
  )
  if (p.landedOn !== null) {
    const body = identities.get(p.landedOn)
    check(body?.systemId === current && body.landable && p.landedOn !== current)
  }
  for (let i = 0; i < p.discoveries; i++) {
    const d = j.discoveries[i]!
    check(d.time <= p.time)
    discover(d, 'v1')
  }
  if (p.completed) completion = finish(null)

  // The archive has already detached the samples in collection order.
  // Merge them with the visits, reusing the exact body identities resolved
  // for this seed. A full event log can omit a landing on a visited body.
  let nextSample = 0
  let nextCapture = 0
  function observationsBefore(until: number, leavingSol = false) {
    while (nextSample < fieldSamples.length && fieldSamples[nextSample]!.time < until) {
      const { bodyId, time } = fieldSamples[nextSample++]!
      const body = identities.get(bodyId)
      check(
        (!berth || time <= berth.time) &&
          body?.systemId === current &&
          body.landable &&
          bodyId !== current &&
          (visited.has(bodyId) || p.landedOn === bodyId),
      )
    }
    // A jump is instantaneous. A capture and release in the final Sol
    // tick belong here, even at the exact epoch of the next arrival.
    while (
      nextCapture < captures.length &&
      (captures[nextCapture]!.time < until || (leavingSol && captures[nextCapture]!.time === until))
    ) {
      const { bodyId } = captures[nextCapture++]!
      // Primary events only record the first visit. Returning to a
      // previous world in Sol does not append another primary event.
      check(
        current === 'sun' &&
          identities.get(bodyId)?.systemId === current &&
          (visited.has(bodyId) || p.landedOn === bodyId),
      )
    }
  }

  let lastArrival = -Infinity
  for (const e of events) {
    if (e.sequence % 1024 === 0) {
      await yieldTask()
      signal.throwIfAborted()
    }
    const { bodyId: id, systemId, time, kind } = e
    if (nextSample < fieldSamples.length || nextCapture < captures.length)
      observationsBefore(time, kind === 'arrival' && current === 'sun')
    if (berth && time > berth.time)
      check(kind !== 'arrival' && kind !== 'primary' && kind !== 'landing')
    const body = identities.get(id)
    check(body?.systemId === systemId)
    if (kind === 'arrival') {
      check(id === systemId && current !== systemId && j.upgrades.jump > 0 && time > lastArrival)
      lastArrival = time
      current = systemId
      if (!systems.has(current)) systems.set(current, Object.freeze({ source: 'event', time }))
      if (!visited.has(id)) visit(id)
      continue
    }
    check(current === systemId)
    if (kind === 'primary') visit(id)
    if (kind === 'landing') {
      check(body.landable && id !== current && visited.has(id) && !landings.has(id))
      landings.set(id, e)
    }
    if (kind === 'discovery') {
      const d = j.discoveries[nextDiscovery]
      check(d?.bodyId === id && d.time === time)
      discover(d, 'event')
    }
    if (kind === 'complete') {
      check(id === 'earth' && current === 'sun')
      completion = finish(time)
    }
  }
  observationsBefore(Infinity)
  // When a first touchdown was recorded, no sample can predate it.
  // A legacy prefix may instead have started already on that surface.
  for (const { bodyId, time } of fieldSamples) {
    const landing = landings.get(bodyId)
    if (landing && p.landedOn !== bodyId) check(time >= landing.time)
  }
  check(
    nextSample === fieldSamples.length &&
      nextCapture === captures.length &&
      current === snapshot.system.id &&
      visited.size === j.visited.length &&
      nextDiscovery === j.discoveries.length &&
      !!completion === (j.objective === complete),
  )
  const frame = snapshot.ship.frameId
  if (snapshot.ship.landed) {
    check(frame !== current && identities.get(frame)!.landable)
    check(landings.has(frame) || (p.landedOn === frame && lastArrival === -Infinity))
  }

  rememberEvents(j, events.length)
  return Object.freeze({
    record,
    completion,
    system: (id: string) => systems.get(id) ?? null,
    discovery: (id: string) => discoveries.get(id) ?? null,
    firstRecordedLanding: (id: string) => landings.get(id) ?? null,
    stats: () => ({
      systems: systems.size,
      discoveries: discoveries.size,
      landings: landings.size,
      events: events.length,
      legacy,
    }),
  })
}

// Stage whole accepted transactions. A failed candidate leaves the prior
// record and index untouched. A deliberate rewind opens a separate branch.
export async function advanceHistory(
  previous: Awaited<ReturnType<typeof readHistory>>,
  snapshot: Save,
  added: readonly HistoryEvent[],
  authority: Authority,
  signal: AbortSignal,
) {
  signal.throwIfAborted()
  const { prefix, events, snapshot: old } = previous.record
  check(Array.isArray(added) && events.length + added.length <= limit)
  const next = await readHistory(
    { version: 2, snapshot, prefix, events: events.concat(added) },
    authority,
    signal,
  )
  signal.throwIfAborted()
  const save = next.record.snapshot
  const j = save.journal
  check(
    save.time >= old.time &&
      (!save.ship.landed || old.ship.landed || !!next.firstRecordedLanding(save.ship.frameId)) &&
      j.seed === old.journal.seed &&
      j.mode === old.journal.mode &&
      (next.record.events[events.length]?.time ?? save.time) >= old.time &&
      items.every((key) => j.upgrades[key] >= old.journal.upgrades[key]) &&
      old.journal.visited.every((id, i) => id === j.visited[i]) &&
      old.journal.sampled.every((id, i) => id === j.sampled[i]) &&
      old.journal.discoveries.every(
        (d, i) => d.bodyId === j.discoveries[i]?.bodyId && d.time === j.discoveries[i]?.time,
      ),
  )
  return next
}
