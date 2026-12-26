import { starterLayout } from '../core/spot'
import type {
  Authority,
  BodyIdentity,
  Expedition,
  FieldSample,
  Mission,
  MissionLedger,
  MissionProof,
  MissionReport,
  PortId,
  ShipLog,
  VoyageRecord,
} from '../core/contracts'
import { sampleLimit } from '../core/field'
import {
  baselineDegrees,
  missionKinds,
  missionPlans,
  nextPort,
  readingAngle,
  reportLimit,
  sampleAngle,
  transectDegrees,
} from '../core/missions'
import { portIds } from '../core/ports'
import { InvalidEnvelope } from './archiveVerified'
import { scanRange } from './payload'
import { journalLimit, validId, yieldTask } from './validation'

function check(ok: unknown): asserts ok {
  if (!ok) throw new InvalidEnvelope('Invalid mission ledger')
}

function data(row: object, key: string | number) {
  const field = Object.getOwnPropertyDescriptor(row, key)
  return field?.enumerable && 'value' in field
}

function fields(row: object, keys: readonly string[]) {
  check(
    row &&
      typeof row === 'object' &&
      Object.getPrototypeOf(row) === Object.prototype &&
      Reflect.ownKeys(row).length === keys.length &&
      keys.every((key) => data(row, key)),
  )
}

function list(rows: readonly unknown[], limit: number) {
  check(
    Array.isArray(rows) &&
      rows.length <= limit &&
      Object.getPrototypeOf(rows) === Array.prototype &&
      Reflect.ownKeys(rows).length === rows.length + 1,
  )
  for (let i = 0; i < rows.length; i++) check(data(rows, i))
}

const assignment = ['kind', 'bodyId', 'systemId', 'started', 'fromId', 'reference', 'proofs']
const report = [...assignment, 'filed']
const observation = ['type', 'bodyId', 'time']
const proofKeys = {
  discover: observation,
  dust: observation,
  orbit: observation,
  sample: [...observation, 'index'],
  dock: [...observation, 'call'],
  depart: [...observation, 'payload'],
  reading: [...observation, 'x', 'y', 'z', 'height', 'speed', 'elevation'],
}

function sampleIndex(index: number | null): index is number {
  return index !== null && Number.isInteger(index) && index >= 0 && index < sampleLimit
}

function captureProof(row: MissionProof, step: MissionProof['type'], since: number, until: number) {
  fields(row, proofKeys[step])
  const { type, bodyId, time } = row
  check(type === step && validId(bodyId) && Number.isFinite(time) && time >= since && time <= until)
  switch (row.type) {
    case 'sample':
      check(sampleIndex(row.index))
      break
    case 'dock':
      check(Number.isSafeInteger(row.call) && row.call > 0)
      break
    case 'depart':
      check(row.payload === 'spectrometer' || row.payload === 'relay')
      break
    case 'reading': {
      const { x, y, z, height, speed, elevation } = row
      check(
        [x, y, z, height, speed, elevation].every(Number.isFinite) &&
          Math.abs(x * x + y * y + z * z - 1) <= 1e-12 &&
          height > 0 &&
          speed >= 0 &&
          Number.isFinite(speed * speed) &&
          Math.abs(elevation) <= 90,
      )
    }
  }
  return Object.freeze({ ...row })
}

/** Bound and detach the entire ledger synchronously. Only the two voyage
 * clocks are needed here, even when the journal fills all 65,536 rows. */
export function captureMissions(input: MissionLedger, voyage: VoyageRecord): MissionLedger {
  fields(input, ['active', 'reports'])
  list(input.reports, reportLimit)
  check(input.active === null || input.reports.length < reportLimit)
  const reports: MissionReport[] = []
  const taken = new Set<string>()
  const discovered = new Set<string>()
  const calls = new Map<string, number>()
  const end = voyage?.snapshot?.time
  let previous = voyage?.prefix?.time
  let merit = 0
  let sample = -1
  let dock = -Infinity

  function capture(row: Mission, filed: boolean): Mission {
    fields(row, filed ? report : assignment)
    const { kind, bodyId, systemId, started, fromId, reference, proofs } = row
    check(
      missionKinds.includes(kind) &&
        validId(bodyId) &&
        validId(systemId) &&
        validId(fromId) &&
        bodyId !== systemId &&
        !bodyId.endsWith('/binary/b') &&
        (kind === 'return' ? fromId !== bodyId : fromId === bodyId) &&
        Number.isFinite(started) &&
        started >= previous &&
        started <= end &&
        (kind === 'transect'
          ? sampleIndex(reference) && reference + 1 < sampleLimit
          : reference === null),
    )
    const plan = missionPlans[kind]
    const key = kind + ' ' + bodyId
    check(!taken.has(key) && merit >= plan.requires)
    taken.add(key)
    if (kind === 'shakedown' || kind === 'delivery' || kind === 'circuit')
      check(systemId === 'sun' && portIds.some((id) => id === bodyId))
    list(proofs, plan.steps.length)
    check(!filed || proofs.length === plan.steps.length)
    previous = started
    const copy: MissionProof[] = []
    for (let i = 0; i < proofs.length; i++) {
      const proof = captureProof(proofs[i]!, plan.steps[i]!, previous, end)
      if (kind === 'voyage' && i < 2)
        check(proof.bodyId !== bodyId && (i === 0 || proof.bodyId === copy[0]!.bodyId))
      else if (kind === 'circuit' && i === 1) check(proof.bodyId === nextPort[bodyId as PortId])
      else check(proof.bodyId === bodyId)
      if (proof.type === 'discover') {
        check(!discovered.has(proof.bodyId))
        discovered.add(proof.bodyId)
      }
      if (proof.type === 'sample') {
        check(proof.index > sample && (reference === null || proof.index > reference))
        sample = proof.index
      }
      if (proof.type === 'dock') {
        check(proof.time > dock && proof.call > (calls.get(proof.bodyId) ?? 0))
        calls.set(proof.bodyId, proof.call)
        dock = proof.time
      }
      if (proof.type === 'reading' && copy[0]?.type === 'reading')
        check(proof.time > copy[0].time && readingAngle(copy[0], proof) >= baselineDegrees)
      previous = proof.time
      copy.push(proof)
    }
    return { kind, bodyId, systemId, started, fromId, reference, proofs: Object.freeze(copy) }
  }

  for (const row of input.reports) {
    const mission = capture(row, true)
    const { filed } = row
    check(Number.isFinite(filed) && filed >= previous && filed <= end)
    reports.push(Object.freeze({ ...mission, filed }))
    previous = filed
    merit += missionPlans[mission.kind].reward
  }
  const active = input.active === null ? null : Object.freeze(capture(input.active, false))
  return Object.freeze({ active, reports: Object.freeze(reports) })
}

// A disagreement with the selected universe is not local proof of damage.
function requireEvidence(ok: unknown): asserts ok {
  if (!ok) throw new RangeError('Inconsistent mission evidence')
}

interface Facts extends BodyIdentity {
  visited: boolean
  known: boolean
  discovery?: number
  dust?: number
  samples: number[]
}

async function resolve(
  rows: readonly Mission[],
  authority: Authority,
  signal: AbortSignal,
  starter: boolean,
) {
  const ids = new Set<string>()
  for (const { bodyId, fromId, proofs } of rows) {
    ids.add(bodyId)
    ids.add(fromId)
    for (const proof of proofs) ids.add(proof.bodyId)
  }
  const ordered = [...ids]
  const facts = new Map<string, Facts>()
  for (let offset = 0; offset < ordered.length; offset += 256) {
    if (offset) await yieldTask()
    signal.throwIfAborted()
    const batch = Object.freeze(ordered.slice(offset, offset + 256))
    const found = await authority.bodies(batch, signal, starter)
    signal.throwIfAborted()
    requireEvidence(found.length === batch.length)
    for (const [i, id] of batch.entries()) {
      const body = found[i]
      requireEvidence(
        body?.id === id && validId(body.systemId) && typeof body.landable === 'boolean',
      )
      facts.set(id, {
        id,
        systemId: body.systemId,
        landable: body.landable,
        visited: false,
        known: false,
        samples: [],
      })
    }
  }
  return facts
}

function checkField(mission: Mission, body: Facts, samples: readonly FieldSample[], last: number) {
  const { kind, reference, proofs, started } = mission
  const needed = kind === 'field' ? 2 : 1
  requireEvidence(
    body.landable &&
      body.id !== 'phobos' &&
      (samples[sampleLimit - needed]?.time ?? Infinity) >= started,
  )
  const camp = reference === null ? null : samples[reference]
  if (reference !== null) requireEvidence(camp?.bodyId === body.id && camp.time <= started)

  // At a shared epoch, indices distinguish the old camp and earlier work
  // from new samples. A near miss is still a permanent field note.
  let step = 0
  for (const index of body.samples) {
    if (index <= (reference ?? last)) continue
    const sample = samples[index]!
    const proof = proofs[step]
    if (camp) {
      requireEvidence(index > last && sample.time >= started)
      if (sampleAngle(camp, sample) < transectDegrees) continue
    } else if (
      step === 0 &&
      sample.time <= started &&
      (proof?.type !== 'sample' || index < proof.index)
    )
      continue
    requireEvidence(proof?.type === 'sample' && proof.index === index && proof.time === sample.time)
    last = index
    if (++step === needed) break
  }
  requireEvidence(proofs[step]?.type !== 'sample')
  return last
}

function checkDock(
  proof: Extract<MissionProof, { type: 'dock' }>,
  shipLog: ShipLog,
  mission: Mission,
  since: number,
) {
  const { time, call, bodyId } = proof
  const port = shipLog.calls.find((entry) => entry.bodyId === bodyId)
  requireEvidence(
    port &&
      call <= port.count &&
      (call === 1 ? time === port.first : time > port.first) &&
      (call === port.count ? time === port.last : time < port.last) &&
      !shipLog.calls.some(
        (other) => other.bodyId !== bodyId && (time === other.first || time === other.last),
      ),
  )
  // A stock departure allows a new try. A pending Sea trials capture
  // must therefore be the latest one. Other jobs credit the first match.
  if (mission.kind === 'shakedown') {
    if (mission.proofs.length === 1) requireEvidence(call === port.count)
  } else requireEvidence(call === 1 || port.first <= since)
}

/** Merge the small ordered set of mission actions with verified history.
 * Only first visits are logged. A jump can follow an action at the same
 * TDB second, so cross that boundary only once the new system is needed. */
function* replay(
  rows: readonly Mission[],
  voyage: VoyageRecord,
  samples: readonly FieldSample[],
  shipLog: ShipLog,
  facts: Map<string, Facts>,
) {
  const { prefix, snapshot, events } = voyage
  const { journal } = snapshot
  const { visited, discoveries, sampled, upgrades } = journal
  for (let i = 0; i < prefix.visits; i++) {
    const body = facts.get(visited[i]!)
    if (body) body.visited = true
    if (i % 1024 === 1023) yield
  }
  for (const [i, discovery] of discoveries.entries()) {
    const body = facts.get(discovery.bodyId)
    if (body) {
      body.discovery = i
      body.known = i < prefix.discoveries
    }
    if (i % 1024 === 1023) yield
  }
  for (const [i, id] of sampled.entries()) {
    const body = facts.get(id)
    if (body) body.dust = i
    if (i % 1024 === 1023) yield
  }
  for (const [index, sample] of samples.entries()) facts.get(sample.bodyId)?.samples.push(index)

  let cursor = 0
  let system = prefix.systemId
  let movement = -Infinity
  function* at(time: number, expected: string) {
    while (cursor < events.length) {
      const event = events[cursor]!
      if (
        event.time > time ||
        (event.kind === 'arrival' && event.time === time && system === expected)
      )
        break
      if (event.kind === 'arrival') system = event.systemId
      if (event.kind === 'arrival' || event.kind === 'primary' || event.kind === 'landing')
        movement = event.time
      const body = facts.get(event.bodyId)
      if (body) {
        requireEvidence(body.systemId === event.systemId)
        if (event.kind === 'primary' || event.kind === 'arrival') body.visited = true
        if (event.kind === 'discovery') {
          requireEvidence(
            body.discovery !== undefined && discoveries[body.discovery]!.time === event.time,
          )
          body.known = true
        }
      }
      if (++cursor % 1024 === 0) yield
    }
    requireEvidence(system === expected)
  }

  let lastDiscovery = -1
  let lastDust = -1
  let lastSample = -1
  let merit = 0
  for (const [index, mission] of rows.entries()) {
    if (index && index % 256 === 0) yield
    const { kind, bodyId, fromId, systemId, started, proofs } = mission
    const anchor = facts.get(bodyId)!
    const from = facts.get(fromId)!
    yield* at(started, from.systemId)
    requireEvidence(
      anchor.systemId === systemId &&
        anchor.visited &&
        from.visited &&
        (!shipLog.berth || started <= shipLog.berth.time || fromId === shipLog.berth.bodyId) &&
        (from.systemId === systemId || upgrades.jump > 0),
    )
    if (kind === 'baseline' || kind === 'return' || kind === 'voyage') {
      requireEvidence(anchor.known && anchor.discovery !== undefined)
      // Even at equal TDB, a survey already used to qualify for an order
      // cannot be credited as a new discovery by a later one.
      lastDiscovery = Math.max(lastDiscovery, anchor.discovery)
    }
    if (kind === 'voyage') {
      requireEvidence(upgrades.jump > 0)
      // The tracker locks onto the first new planet or moon, even when
      // scanned across an SOI. Skip stars, including a binary companion.
      // Completed voyages occupy disjoint spans of the history.
      for (let i = cursor; i < events.length; i++) {
        const event = events[i]!
        if (
          event.kind === 'discovery' &&
          event.systemId !== systemId &&
          event.bodyId !== event.systemId &&
          !event.bodyId.endsWith('/binary/b')
        ) {
          requireEvidence(proofs[0]?.bodyId === event.bodyId)
          break
        }
        if (i % 1024 === 1023) yield
      }
    }
    if (kind === 'survey' && !proofs.length) requireEvidence(anchor.discovery === undefined)
    if (kind === 'survey' || kind === 'voyage')
      requireEvidence(
        prefix.discoveries < journalLimit &&
          (discoveries[journalLimit - 1]?.time ?? Infinity) >= started,
      )
    if (kind === 'delivery' || kind === 'field' || kind === 'transect')
      lastSample = checkField(mission, anchor, samples, lastSample)
    let since = started
    for (const proof of proofs) {
      const { time, type } = proof
      const body = facts.get(proof.bodyId)!
      yield* at(time, body.systemId)
      const remote = kind === 'voyage' && (type === 'discover' || type === 'dust')
      requireEvidence(remote ? body.systemId !== systemId : body.systemId === systemId)
      switch (proof.type) {
        case 'discover':
          requireEvidence(
            body.id !== body.systemId &&
              !body.id.endsWith('/binary/b') &&
              body.known &&
              body.discovery !== undefined &&
              body.discovery >= prefix.discoveries &&
              body.discovery > lastDiscovery &&
              discoveries[body.discovery]!.time === time &&
              (proofs.length > 1 || body.dust === undefined),
          )
          lastDiscovery = body.discovery
          break
        case 'dust':
          requireEvidence(body.dust !== undefined && body.dust > lastDust)
          lastDust = body.dust
          break
        case 'dock':
          requireEvidence(body.visited)
          checkDock(proof, shipLog, mission, since)
          break
        case 'depart': {
          const dock = proofs[0]!
          const port = shipLog.calls.find((entry) => entry.bodyId === bodyId)!
          requireEvidence(
            dock.type === 'dock' &&
              movement <= dock.time &&
              (dock.call === port.count || port.last > time) &&
              shipLog.berth?.time !== dock.time &&
              !shipLog.calls.some(
                (entry) =>
                  (entry.first > dock.time && entry.first <= time) ||
                  (entry.last > dock.time && entry.last <= time),
              ) &&
              (shipLog.outfit.payload === proof.payload ||
                shipLog.calls.some((entry) => entry.last > time)),
          )
          break
        }
        case 'reading': {
          // Upgrades can only increase. Every ship starts with the standard
          // payload, so a spectrometer needs a call by now. A later fitting can
          // hide it, but rank comes exclusively from the preceding rows.
          const { calls, outfit } = shipLog
          const fitted =
            calls.some((entry) => entry.first <= time) &&
            (outfit.payload === 'spectrometer' || calls.some((entry) => entry.last >= time))
          const payload = fitted ? 'spectrometer' : 'standard'
          const maximum = scanRange(upgrades.scanner, { ...outfit, payload }, merit)
          requireEvidence(proof.height <= maximum && time <= (shipLog.berth?.time ?? Infinity))
          break
        }
        case 'orbit':
          requireEvidence(time <= (shipLog.berth?.time ?? Infinity))
          break
      }
      since = time
    }
    if (missionPlans[kind].steps[proofs.length] === 'dock') {
      const id = kind === 'circuit' && proofs.length ? nextPort[bodyId as PortId] : bodyId
      const last = shipLog.calls.find((entry) => entry.bodyId === id)?.last
      // A capture at the same epoch may precede acceptance if released.
      // An occupied berth at the required port cannot be an uncredited call.
      requireEvidence(shipLog.berth?.bodyId !== id && (last === undefined || last <= since))
    }
    merit += missionPlans[kind].reward
  }
}

/** Called with the captured ledger and the exact record returned by readHistory. */
export async function verifyMissions(
  ledger: MissionLedger,
  voyage: VoyageRecord,
  expedition: Expedition,
  shipLog: ShipLog,
  authority: Authority,
  signal: AbortSignal,
): Promise<void> {
  signal.throwIfAborted()
  const { journal, generatorVersion } = voyage.snapshot
  requireEvidence(
    ledger.reports.length + Number(ledger.active !== null) <= reportLimit &&
      journal.mode === authority.mode &&
      journal.seed === authority.seed &&
      generatorVersion === authority.generatorVersion &&
      voyage.events.length <= journalLimit &&
      voyage.prefix.visits <= journal.visited.length &&
      journal.visited.length <= journalLimit &&
      journal.discoveries.length <= journalLimit &&
      journal.sampled.length <= journalLimit &&
      expedition.samples.length <= sampleLimit &&
      shipLog.calls.length <= portIds.length,
  )
  const rows = ledger.active ? [...ledger.reports, ledger.active] : ledger.reports
  if (!rows.length) return
  const end = ledger.active
    ? (ledger.active.proofs.at(-1)?.time ?? ledger.active.started)
    : ledger.reports.at(-1)!.filed
  requireEvidence(rows[0]!.started >= voyage.prefix.time && end <= voyage.snapshot.time)
  // An authority may stall or ignore the signal. Stop waiting immediately
  // and let a late result observe cancellation before the next request.
  let abort!: () => void
  const cancelled = new Promise<never>((_, reject) => {
    abort = () => reject(signal.reason)
    signal.addEventListener('abort', abort, { once: true })
  })
  async function verify() {
    const facts = await resolve(rows, authority, signal, starterLayout(journal))
    signal.throwIfAborted()
    const steps = replay(rows, voyage, expedition.samples, shipLog, facts)
    while (!steps.next().done) {
      await yieldTask()
      signal.throwIfAborted()
    }
  }
  try {
    await Promise.race([verify(), cancelled])
  } finally {
    signal.removeEventListener('abort', abort)
  }
}
