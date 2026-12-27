import type { BodyKind, Flight, HistoryEvent, Journal, Save, VoyageRecord } from '../core/contracts'
import { complete } from './guide'
import { active, eventFull, primaryFits, rememberEvents } from './journalCapacity'
import { driveTrade } from './upgradeCosts'
import { epoch, items, journalLimit, validId, validName, validateSave } from './validation'

const solid = new Set<BodyKind>(['rocky', 'ice', 'ocean', 'desert', 'volcanic', 'lava'])

function check(ok: boolean): asserts ok {
  if (!ok) throw new RangeError('Inconsistent voyage observation')
}

function bounded(j: Journal) {
  check(
    j.visited.length <= journalLimit &&
      j.discoveries.length <= journalLimit &&
      j.sampled.length <= journalLimit,
  )
}

// The caller supplies a C607-verified record or a fresh start. Keep only
// private rows and primitive identities, never borrowed Flight or Journal data.
export function createEventLog(start: VoyageRecord | { time: number; systemId: string }) {
  const prefix: VoyageRecord['prefix'] =
    'version' in start
      ? { ...start.prefix }
      : {
          source: 'new',
          time: start.time,
          systemId: start.systemId,
          landedOn: null,
          visits: 0,
          discoveries: 0,
          completed: false,
        }
  check(epoch(prefix.time) && validId(prefix.systemId))
  const events: HistoryEvent[] = []
  const visited = new Set<string>()
  const surveys = new Map<string, number>()
  const sampled = new Set<string>()
  const landings = new Set<string>()
  let lastArrival = -Infinity
  // An advancing fractional epoch in a captured variable can box a new
  // Number on every tick. Keep its backing storage stable across calls.
  const clock = new Float64Array([prefix.time])
  const upgrades = { engine: 0, scanner: 0, shield: 0, jump: 0 }
  let tradeIn: 'engine' | 'shield' | undefined
  let system = prefix.systemId
  let frame: string | undefined
  let landed = false
  let completed = false
  let mode: Journal['mode'] | undefined
  let seed: number | undefined
  let disposed = false
  let lastVisit: string | undefined
  let lastSurvey: string | undefined
  let lastSample: string | undefined

  if ('version' in start) {
    check(start.version === 2 && start.events.length <= journalLimit)
    const { snapshot: save } = start
    const j = save.journal
    bounded(j)
    clock[0] = save.time
    Object.assign(upgrades, j.upgrades)
    tradeIn = driveTrade(j)?.item
    system = save.system.id
    frame = save.ship.frameId
    landed = save.ship.landed
    completed = j.objective === complete
    mode = j.mode
    seed = j.seed
    for (const id of j.visited) visited.add(id)
    for (const d of j.discoveries) surveys.set(d.bodyId, d.time)
    for (const id of j.sampled) sampled.add(id)
    lastVisit = j.visited.at(-1)
    lastSurvey = j.discoveries.at(-1)?.bodyId
    lastSample = j.sampled.at(-1)
    for (const e of start.events) {
      events.push({ ...e })
      if (e.kind === 'landing') landings.add(e.bodyId)
      if (e.kind === 'arrival') lastArrival = e.time
    }
    rememberEvents(j, events.length)
  }

  function append(kind: HistoryEvent['kind'], bodyId: string) {
    events.push({ sequence: events.length + 1, time: clock[0]!, kind, systemId: system, bodyId })
  }

  // Returns whether the private upgrade levels need initialization or refresh.
  function checkSession(j: Journal) {
    if (mode === undefined) {
      check(j.mode === 'sol' || j.mode === 'unknown' || j.mode === 'sandbox')
      check(j.mode === 'unknown' || prefix.systemId === 'sun')
      check(Number.isInteger(j.seed) && j.seed >= 0 && j.seed <= 0xffffffff)
    } else check(mode === j.mode && seed === j.seed)
    if (
      mode !== undefined &&
      j.upgrades.engine === upgrades.engine &&
      j.upgrades.scanner === upgrades.scanner &&
      j.upgrades.shield === upgrades.shield &&
      j.upgrades.jump === upgrades.jump
    )
      return false
    for (let i = 0; i < items.length; i++) {
      const key = items[i]!
      const level = j.upgrades[key]
      const exchanged = key === tradeIn && j.upgrades.jump === 1 && level === 0
      check(Number.isInteger(level) && (level >= upgrades[key] || exchanged) && level <= 3)
      check(j.mode !== 'sandbox' || level === 3)
    }
    return true
  }

  // Progression appends at most one destination, one primary, one survey
  // and one sample. Only inspect those deltas and the preceding boundaries.
  function observe(systemId: string, f: Flight, j: Journal) {
    check(!disposed && epoch(f.time) && f.time >= clock[0]!)
    const changedLevels = checkSession(j)
    bounded(j)
    const id = f.primary.body.id
    const settled = f.ship.landed
    check(
      f.sources[0]?.body.id === systemId &&
        id === f.primary.frame.id &&
        id === f.ship.frameId &&
        (id === frame || validId(id)) &&
        typeof settled === 'boolean',
    )
    const arrival = systemId !== system
    if (visited.size) check(j.visited[visited.size - 1] === lastVisit)
    if (lastSurvey !== undefined) {
      const prior = j.discoveries[surveys.size - 1]
      check(prior?.bodyId === lastSurvey && prior.time === surveys.get(lastSurvey))
    }
    if (sampled.size) check(j.sampled[sampled.size - 1] === lastSample)
    const done = j.objective === complete
    const discovered = j.discoveries.length !== surveys.size
    const collected = j.sampled.length !== sampled.size
    const budget = active.get(j)
    if (
      !arrival &&
      !changedLevels &&
      !discovered &&
      !collected &&
      id === frame &&
      settled === landed &&
      completed === done &&
      j.visited.length === visited.size
    ) {
      clock[0] = f.time
      // A restored touchdown already has its row in the log.
      if (budget) budget.settled = settled
      return
    }
    if (arrival) {
      check(validId(systemId) && j.upgrades.jump > 0 && f.time > lastArrival && !landed && !settled)
    }
    let n = visited.size
    const destination = arrival && !visited.has(systemId)
    if (destination) check(j.visited[n++] === systemId)
    // An arrival may be observed before the first advance. A star can
    // already be in visited from an earlier arrival or a stellar orbit.
    const primary = j.visited.length !== n
    if (primary) {
      check(
        !f.paused &&
          j.visited.length === n + 1 &&
          j.visited[n] === id &&
          !visited.has(id) &&
          !(destination && id === systemId),
      )
    }
    let landing = settled && !landed && !landings.has(id)
    if (settled) {
      check(id !== systemId && solid.has(f.primary.body.kind))
      // A genuine progression may have deliberately omitted an entire
      // primary/landing pair. Keep the physical frame through liftoff,
      // without manufacturing history or accepting an unbacked checkpoint.
      const omitted =
        budget?.omittedLanding === id &&
        !primary &&
        !primaryFits(visited, id, true, journalLimit - events.length)
      check(landed ? frame === id : primary || visited.has(id) || omitted)
      if (omitted) landing = false
    }
    const discovery = discovered ? j.discoveries[surveys.size] : undefined
    if (discovered) {
      check(
        !f.paused &&
          j.discoveries.length === surveys.size + 1 &&
          !!discovery &&
          discovery.first === true &&
          discovery.time === f.time &&
          discovery.bodyId === f.target?.body.id &&
          discovery.bodyId === f.target.frame.id &&
          validId(discovery.bodyId) &&
          !surveys.has(discovery.bodyId) &&
          validName(discovery.name),
      )
    }
    const sample = collected ? j.sampled[sampled.size] : undefined
    if (collected) {
      check(
        !f.paused &&
          j.sampled.length === sampled.size + 1 &&
          !!sample &&
          sample === f.target?.body.id &&
          surveys.has(sample) &&
          !sampled.has(sample),
      )
    }
    check(!completed || done)
    const finish = done && !completed
    if (finish) {
      check(
        j.mode === 'sol' &&
          systemId === 'sun' &&
          id === 'earth' &&
          !settled &&
          (sampled.has('earth') || sample === 'earth') &&
          (sampled.has('moon') || sample === 'moon'),
      )
    }
    const added =
      Number(arrival) + Number(primary) + Number(landing) + Number(discovered) + Number(finish)
    if (events.length + added > journalLimit) throw new RangeError(eventFull)

    // Commit only after the entire observation fits, in C607 order.
    system = systemId
    frame = id
    clock[0] = f.time
    if (changedLevels) Object.assign(upgrades, j.upgrades)
    if (changedLevels || discovered || collected) tradeIn = driveTrade(j)?.item
    mode = j.mode
    seed = j.seed
    landed = settled
    completed = done
    if (arrival) {
      append('arrival', systemId)
      lastArrival = f.time
      if (destination) {
        visited.add(systemId)
        lastVisit = systemId
      }
    }
    if (primary) {
      append('primary', id)
      visited.add(id)
      lastVisit = id
    }
    if (landing) {
      append('landing', id)
      landings.add(id)
    }
    if (discovery) {
      append('discovery', discovery.bodyId)
      surveys.set(discovery.bodyId, f.time)
      lastSurvey = discovery.bodyId
    }
    if (sample) {
      sampled.add(sample)
      lastSample = sample
    }
    if (finish) append('complete', 'earth')
    if (budget) {
      budget.remaining = journalLimit - events.length
      budget.settled = settled
    }
  }

  // Full ordered comparison belongs at the checkpoint. Renames change
  // only the current alias. The archive still owns authority verification.
  function snapshot(save: Save): VoyageRecord {
    check(!disposed && save.time === clock[0] && save.system.id === system)
    check((frame === undefined || save.ship.frameId === frame) && save.ship.landed === landed)
    if (landed)
      check(
        landings.has(save.ship.frameId) ||
          (prefix.landedOn === save.ship.frameId && lastArrival === -Infinity),
      )
    validateSave(save)
    const j = save.journal
    check(!checkSession(j) || mode === undefined)
    check(
      (j.objective === complete) === completed &&
        j.visited.length === visited.size &&
        j.discoveries.length === surveys.size &&
        j.sampled.length === sampled.size,
    )
    let i = 0
    for (const id of visited) check(j.visited[i++] === id)
    i = 0
    for (const [id, at] of surveys) {
      const d = j.discoveries[i++]!
      check(d.bodyId === id && d.time === at)
    }
    i = 0
    for (const id of sampled) check(j.sampled[i++] === id)
    const copy = structuredClone<VoyageRecord>({ version: 2, snapshot: save, prefix, events })
    rememberEvents(copy.snapshot.journal, events.length)
    return copy
  }

  return {
    observe,
    snapshot,
    stats: () => ({
      events: events.length,
      remaining: journalLimit - events.length,
      visits: visited.size,
      discoveries: surveys.size,
      landings: landings.size,
      disposed,
    }),
    dispose() {
      disposed = true
      events.length = 0
      visited.clear()
      surveys.clear()
      sampled.clear()
      landings.clear()
    },
  }
}
