import type {
  FieldSample,
  Flight,
  Journal,
  Mission,
  MissionLedger,
  MissionOrder,
  MissionProof,
  MissionTracker,
  OrbitReading,
  PortId,
  ShipLog,
} from '../core/contracts'
import { relativePosition } from '../core/frames'
import {
  baselineDegrees,
  emptyMissions,
  meritOf,
  missionDone,
  missionPlans,
  nextPort,
  rankFor,
  readingAngle,
  reportLimit,
  sampleAngle,
  surveyWorld,
  transectDegrees,
} from '../core/missions'

function detach<T extends Mission>(row: T): T {
  const proofs = row.proofs.map((proof) => Object.freeze({ ...proof }))
  return Object.freeze({ ...row, proofs: Object.freeze(proofs) })
}

function nextStep(mission: Mission) {
  return missionPlans[mission.kind].steps[mission.proofs.length]
}

function clearOfSurface(f: Flight) {
  const { ship, altitude, density } = f
  const clearance = f.clearance ?? altitude
  return (
    !ship.landed &&
    !f.excursion &&
    !f.station?.docked &&
    ship.integrity > 0 &&
    ship.integrity <= 1 &&
    ship.heat >= 0 &&
    ship.heat < 1 &&
    density === 0 &&
    Number.isFinite(altitude) &&
    altitude > (f.primary.body.atmosphere?.top ?? 0) &&
    Number.isFinite(clearance) &&
    clearance > 0
  )
}

function inOrbit(f: Flight) {
  const { body, soi } = f.primary
  const { energy, periapsis, apoapsis, period } = f.orbit
  const floor = Math.max(f.reliefBound ?? 0, body.atmosphere?.top ?? 0)
  const radius = body.radius + f.altitude
  // A hover can have negative energy too. Both apsides must enclose the
  // ship (allow the same millimetre of roundoff as the campaign guide).
  return (
    clearOfSurface(f) &&
    Number.isFinite(energy) &&
    energy < 0 &&
    period !== null &&
    Number.isFinite(period) &&
    period > 0 &&
    periapsis > body.radius + floor &&
    periapsis <= radius + 0.001 &&
    apoapsis !== null &&
    apoapsis >= radius - 0.001 &&
    apoapsis < soi
  )
}

function distinct(a: FieldSample, b: FieldSample) {
  // The poles and date line have multiple representations in the field log.
  if (a.latitude !== b.latitude) return true
  return Math.abs(a.latitude) !== 90 && (a.longitude - b.longitude) % 360 !== 0
}

/** One tracker per voyage. The host verifies the saved ledger and resolves
 * available orders. Only committed log changes and finished scans add proofs. */
export function createMissionTracker(saved: MissionLedger = emptyMissions()): MissionTracker {
  let ledger: MissionLedger = Object.freeze({
    active: saved.active && detach(saved.active),
    reports: Object.freeze(saved.reports.map(detach)),
  })
  let merit = meritOf(ledger.reports)
  let revision = 0
  let disposed = false
  let restoredAt = -Infinity
  let discoveries = -1
  let dust = 0
  let field = 0
  let berth: PortId | undefined
  const calls: Partial<Record<PortId, number>> = {}

  function advanceCursors(
    journal: Journal,
    log: ShipLog,
    samples: readonly FieldSample[],
    discoveryEnd = journal.discoveries.length,
  ) {
    discoveries = Math.max(discoveries, discoveryEnd)
    dust = Math.max(dust, journal.sampled.length)
    field = Math.max(field, samples.length)
    berth = log.berth?.bodyId
    // At most five rows. A repeat visit edits an existing count.
    for (let i = 0; i < log.calls.length; i++) {
      const call = log.calls[i]!
      calls[call.bodyId] = Math.max(calls[call.bodyId] ?? 0, call.count)
    }
  }

  function replace(active: Mission | null, reports = ledger.reports) {
    ledger = Object.freeze({ active, reports })
    revision++
  }

  function record(mission: Mission, proof: MissionProof) {
    // A stock departure leaves Sea trials open for another capture.
    const retry = mission.kind === 'shakedown' && proof.type === 'dock'
    Object.freeze(proof)
    const proofs = retry ? [proof] : [...mission.proofs, proof]
    replace(Object.freeze({ ...mission, proofs: Object.freeze(proofs) }))
  }

  function observeStep(
    mission: Mission,
    f: Flight,
    journal: Journal,
    log: ShipLog,
    samples: readonly FieldSample[],
    discoveryEnd: number,
  ) {
    const { kind, bodyId, systemId, proofs, reference } = mission
    const { time, primary, ship, target } = f
    const system = f.sources[0]?.body.id
    const step = nextStep(mission)
    if (
      !step ||
      !system ||
      ship.frameId !== primary.body.id ||
      !Number.isFinite(time) ||
      time < (proofs.at(-1)?.time ?? mission.started)
    )
      return

    // The ordinary scanner can reach a moon across a frame boundary.
    if (step === 'discover') {
      if (!target || !surveyWorld(target.body)) return
      // A proof must retain the scanner's exact timestamp for save verification.
      for (let i = discoveries; i < discoveryEnd; i++) {
        const found = journal.discoveries[i]!
        if (
          found.first &&
          found.time >= mission.started &&
          found.bodyId === target.body.id &&
          (kind === 'voyage'
            ? system !== systemId && found.bodyId !== bodyId
            : system === systemId && found.bodyId === bodyId)
        )
          return record(mission, { type: step, time: found.time, bodyId: found.bodyId })
      }
      return
    }
    if (step === 'dust') {
      const id = journal.sampled[dust]
      if (
        id &&
        id === proofs[0]?.bodyId &&
        id === target?.body.id &&
        (kind === 'voyage' ? system !== systemId : system === systemId)
      )
        record(mission, { type: step, time, bodyId: id })
      return
    }
    if (system !== systemId) return
    if (step === 'sample') {
      if (ship.frameId !== bodyId || !ship.landed) return
      // The field log owns collection time. A fixed step can run between
      // taking a sample and the next observation of the committed log.
      for (let i = field; i < samples.length; i++) {
        const active = ledger.active!
        if (nextStep(active) !== 'sample') break
        const site = samples[i]!
        const since = active.proofs.at(-1)?.time ?? active.started
        if (site.bodyId !== bodyId || !(site.time >= since && site.time <= time)) continue
        const first = active.proofs[0]
        const index = first?.type === 'sample' ? first.index : reference
        if (index !== null) {
          const prior = samples[index]
          if (!prior || prior.bodyId !== bodyId || !distinct(prior, site)) continue
          if (kind === 'transect' && !(sampleAngle(prior, site) >= transectDegrees)) continue
        }
        record(active, { type: step, bodyId, time: site.time, index: i })
      }
    } else if (step === 'orbit') {
      // A restored checkpoint can be read repeatedly before the next step.
      if (time > restoredAt && ship.frameId === bodyId && !log.berth && inOrbit(f))
        record(mission, { type: step, bodyId, time })
    } else if (step === 'dock' || step === 'depart') {
      const port = kind === 'circuit' && proofs.length ? nextPort[bodyId as PortId] : bodyId
      if (system !== 'sun' || ship.frameId !== port || ship.landed) return
      if (!berth && log.berth?.bodyId === port && log.berth.time === time) {
        const call = log.calls.find((row) => row.bodyId === port)
        if (call && call.last === time && call.count === (calls[call.bodyId] ?? 0) + 1)
          record(mission, { type: 'dock', bodyId: port, time, call: call.count })
      } else if (step === 'depart' && berth === bodyId && !log.berth) {
        const { payload } = log.outfit
        if (payload !== 'standard') record(mission, { type: step, bodyId, time, payload })
      }
    }
  }

  function filed(order: MissionOrder) {
    return ledger.reports.some((r) => r.kind === order.kind && r.bodyId === order.bodyId)
  }

  // requestReading also runs while a scan is in flight. Reuse its scratch
  // bearing, copying the measurements only when the scanner finishes.
  const reading = {
    type: 'reading',
    bodyId: '',
    time: 0,
    height: 0,
    speed: 0,
    elevation: 0,
    x: 0,
    y: 0,
    z: 0,
  } satisfies OrbitReading
  const star = { x: 0, y: 0, z: 0 }

  function requestReading(f: Flight) {
    const { active } = ledger
    if (!active || nextStep(active) !== 'reading' || f.target?.body.id !== active.bodyId)
      return null
    if (
      f.sources[0]?.body.id !== active.systemId ||
      f.primary.body.id !== active.bodyId ||
      f.ship.frameId !== active.bodyId
    )
      return 'Fly to the selected world before scanning'
    if (f.paused || f.rails || f.warp !== 1) return 'Resume flight at 1× before scanning'
    if (berth || !clearOfSurface(f)) return 'Scan in free flight above terrain and atmosphere'
    const { position, velocity } = f.ship
    const radius = Math.hypot(position.x, position.y, position.z)
    const speed = Math.hypot(velocity.x, velocity.y, velocity.z)
    const last = active.proofs.at(-1)
    if (
      !Number.isFinite(f.time) ||
      f.time < (last?.time ?? active.started) ||
      !Number.isFinite(radius) ||
      radius <= f.primary.body.radius ||
      !Number.isFinite(speed)
    )
      return 'Check flight telemetry'
    reading.x = position.x / radius
    reading.y = position.y / radius
    reading.z = position.z / radius
    if (
      last?.type === 'reading' &&
      (f.time === last.time || readingAngle(last, reading) < baselineDegrees)
    )
      return `Coast at least ${baselineDegrees}° from the first bearing, then scan at 1×`
    reading.bodyId = active.bodyId
    reading.time = f.time
    reading.height = f.altitude
    reading.speed = speed
    return ''
  }

  return {
    get ledger() {
      return ledger
    },
    get merit() {
      return merit
    },
    get revision() {
      return revision
    },
    observe(f, journal, log, samples) {
      const { active } = ledger
      if (!active || missionDone(active)) return
      if (discoveries < 0) {
        restoredAt = f.time
        return advanceCursors(journal, log, samples)
      }
      // Consume only the part of the ordered journal covered by this flight.
      let discoveryEnd = discoveries
      while (
        discoveryEnd < journal.discoveries.length &&
        journal.discoveries[discoveryEnd]!.time <= f.time
      )
        discoveryEnd++
      const changed =
        discoveries < discoveryEnd ||
        dust < journal.sampled.length ||
        field < samples.length ||
        berth !== log.berth?.bodyId
      if (changed || nextStep(active) === 'orbit')
        observeStep(active, f, journal, log, samples, discoveryEnd)
      if (changed) advanceCursors(journal, log, samples, discoveryEnd)
    },
    accept(order, f, journal, log, samples) {
      if (disposed) return 'Mission board closed'
      if (ledger.active) return 'Finish or abandon the active mission first'
      if (ledger.reports.length >= reportLimit) return 'Report log full'
      if (filed(order)) return 'Report already filed'
      const { kind, bodyId, systemId } = order
      const { title, requires } = missionPlans[kind]
      const fromId = f.primary.body.id
      if (
        merit < requires ||
        !Number.isFinite(f.time) ||
        f.time < (ledger.reports.at(-1)?.filed ?? -Infinity) ||
        f.ship.frameId !== fromId ||
        (kind === 'return'
          ? fromId === bodyId
          : fromId !== bodyId || f.sources[0]?.body.id !== systemId)
      )
        return 'Mission unavailable'
      let reference = null
      if (kind === 'transect') {
        reference = samples.findLastIndex((site) => site.bodyId === bodyId)
        if (reference < 0) return 'Collect a reference sample first'
      }
      advanceCursors(journal, log, samples)
      replace(
        Object.freeze({
          kind,
          bodyId,
          systemId,
          fromId,
          reference,
          started: f.time,
          proofs: Object.freeze([]),
        }),
      )
      return `${title} accepted`
    },
    cancel() {
      const { active } = ledger
      if (!active) return 'No active mission'
      if (missionDone(active)) return 'File the completed report'
      replace(null)
      return `${missionPlans[active.kind].title} abandoned`
    },
    file(time) {
      const { active, reports } = ledger
      if (!active || !missionDone(active)) return 'No completed report to file'
      if (reports.length >= reportLimit) return 'Report log full'
      if (filed(active)) return 'Report already filed'
      if (!Number.isFinite(time) || time < active.proofs.at(-1)!.time) return 'Check flight time'
      const report = Object.freeze({ ...active, filed: time })
      replace(null, Object.freeze([...reports, report]))
      merit = meritOf(ledger.reports)
      return `Report filed · +${missionPlans[active.kind].reward} merit · ${rankFor(merit).name}`
    },
    requestReading,
    finishReading(f) {
      const problem = requestReading(f)
      const { active } = ledger
      if (problem !== '' || !active) return problem ?? 'No reading requested here'
      try {
        relativePosition(f.sources[0]!.frame, f.primary.frame, star)
      } catch {
        return 'Check the star bearing'
      }
      star.x -= f.ship.position.x
      star.y -= f.ship.position.y
      star.z -= f.ship.position.z
      const sine =
        (reading.x * star.x + reading.y * star.y + reading.z * star.z) /
        Math.hypot(star.x, star.y, star.z)
      if (!Number.isFinite(sine)) return 'Check the star bearing'
      reading.elevation = (Math.asin(Math.max(-1, Math.min(1, sine))) * 180) / Math.PI
      record(active, { ...reading })
      return missionDone(ledger.active!)
        ? 'Reading recorded · File report in Missions'
        : `First bearing recorded · Coast ${baselineDegrees}° and scan again at 1×`
    },
    stats: () => ({
      active: ledger.active?.kind ?? '',
      proofs: ledger.active?.proofs.length ?? 0,
      reports: ledger.reports.length,
      merit,
      revision,
      disposed,
    }),
    dispose() {
      disposed = true
      ledger = Object.freeze({ active: null, reports: Object.freeze([]) })
      merit = 0
    },
  }
}
