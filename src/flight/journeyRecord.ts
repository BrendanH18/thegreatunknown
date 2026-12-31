import type { Flight, FlightRecord, Progression, SaveTrajectory } from '../core/contracts'
import { emptyMissions } from '../core/missions'
import { emptyShipLog } from '../core/ports'
import { createEventLog } from '../game'
import type { createActions } from './actions'
import { autopilotFirst } from './autopilot'
import type { Passage } from './journey'
import { approaching } from './journeyOrbit'
import { overBudget } from './planning'
import type { Ticks } from './ticks'

export function trackFlight(
  passage: Passage,
  game: Progression,
  t: Ticks,
  actions: ReturnType<typeof createActions>,
) {
  const { system, record, voyage } = passage
  const systemId = system.star.id
  // A remote Sandbox starts with an assisted arrival from Sol. Preserve
  // the same arrival-before-primary ordering as an ordinary jump.
  const log = createEventLog(
    record?.voyage ?? {
      time: passage.time,
      systemId: game.journal.mode === 'sandbox' ? 'sun' : systemId,
    },
  )
  let broken = false
  let last = ''
  let landed = false
  function observeMission(flight: Flight) {
    if (t.missions && t.ports && t.landing)
      t.missions.observe(flight, game.journal, t.ports.log, t.landing.field.samples)
  }
  function observe() {
    if (broken) return
    try {
      const flight = t.current()
      log.observe(systemId, flight, game.journal)
      observeMission(flight)
      last = t.ship.frameId
      landed = t.ship.landed
    } catch {
      broken = true
      actions.note('Visit log unavailable · saves and jumps suspended', 'alert')
    }
  }
  function switched() {
    if ((last !== t.ship.frameId || landed !== t.ship.landed) && !broken) {
      // One rendered frame may span several fixed steps. Record a
      // primary even when the next step leaves its sphere again.
      game.advance(t.current(), 0)
      observe()
    } else if (t.missions?.ledger.active && !broken) {
      // A powered ascent can enter and leave a qualifying orbit within
      // one rendered frame. Test the committed pose, never interpolation.
      observeMission(t.current())
    }
  }
  function adopt() {
    const departure = passage.departure
    if (departure) {
      const source = departure.flight()
      if (source.time !== departure.time || source.ship.fuel - departure.fuel !== t.ship.fuel)
        throw new Error('Departure changed')
      // Progression and the event log belong to this candidate. The old
      // flight is untouched if either check fails before the exchange.
      const result = game.act({ type: 'jump', star: system.star }, source)
      if (!result.accepted || result.jump?.fuelKg !== departure.fuel)
        throw new Error(result.message)
      log.observe(systemId, t.current(), game.journal)
      const { star } = system
      const name = star.id === 'sun' ? 'Sol' : star.name
      actions.note(
        `Arrived at ${name} · assisted orbit · drive cooldown ${result.jump.cooldownSeconds} s`,
      )
    }
    game.advance(t.current(), 0)
    const flight = t.current()
    log.observe(systemId, flight, game.journal)
    observeMission(flight)
    last = t.ship.frameId
    landed = t.ship.landed
    delete passage.record
    delete passage.departure
  }
  function check(saving: boolean) {
    if (broken) return 'Visit log unavailable'
    if (t.ports?.active && !t.ports.attached)
      return 'Close station controls or dock to resume autosaving'
    if (t.autopilot?.busy) return autopilotFirst(t.autopilot.display)
    const { guidance, own } = t.planning.display
    const countdown =
      !own &&
      (t.ship.hold === 'target' || t.ship.hold === 'manual') &&
      (guidance?.phase === 'aligning' || guidance?.phase === 'waiting')
    if (t.ship.hold === 'pilot' || (guidance && (!saving || !countdown)))
      return 'Finish or abort the burn first'
    if (t.contact || t.destroyed) return 'Flight has ended'
    if (t.ship.landed)
      return t.landing?.site() && !t.nav.nodes.length ? '' : 'Wait for stable ground support'
    if (t.landing?.local) return 'Wait for touchdown or reach open space'
    if (t.inGas()) return 'Autosave resumes after landing or leaving the atmosphere'
    const flight = t.current()
    if (flight.altitude <= (flight.reliefBound ?? 0))
      return 'Wait for touchdown or climb above high terrain'
    return t.planning.validate(flight.time)
  }
  // Flight, survey and mission progress outlive an optional draft. Leave
  // the plan in Orbit for editing and keep the full check for departure,
  // guidance and service. Never replay only a prefix of a multi-burn plan.
  let warned = false
  function checkpoint(): { record: FlightRecord; approach: SaveTrajectory } {
    observe()
    const message = check(true)
    const omitPlan = message === overBudget
    if (message && !omitPlan) throw new Error(message)
    const time = t.current().time
    const surface = t.landing?.site() ?? null
    // Guidance aims at the burn vector, not the selected body. Release its
    // temporary hold only in the copy, keeping the actual spin and fuel.
    const ship = t.planning.display.guidance ? { ...t.ship, hold: 'manual' as const } : t.ship
    // A deliberate descent is resumable in open space, but coasting to
    // impact must never advance the recovery point. Check the actual
    // unpowered path, independent of the journal and any unarmed burns.
    const approach =
      !surface && approaching(system, ship, time, voyage.authority.seed, !!t.ports?.attached)
    if (omitPlan && !warned)
      actions.note('Over-budget burns excluded from autosave · Edit in Orbit', 'alert')
    warned = omitPlan
    const { temperatureK, shieldKg } = t.entry.read()
    const record: FlightRecord = {
      version: 7,
      missions: t.missions?.ledger ?? emptyMissions(),
      shipLog: t.ports ? structuredClone(t.ports.log) : emptyShipLog(),
      expedition: t.landing?.field.snapshot() ?? { walker: null, samples: [] },
      surface,
      temperatureK,
      shieldKg,
      voyage: log.snapshot({
        version: 1,
        generatorVersion: voyage.authority.generatorVersion,
        time,
        system: system.star,
        ship,
        journal: game.journal,
        targetId: t.nav.target,
        nodes: omitPlan ? [] : t.nav.nodes,
      }),
    }
    return { record, approach }
  }
  return {
    adopt,
    observe,
    switched,
    snapshot: () => checkpoint().record,
    checkpoint,
    problem: () => check(false),
    saveProblem() {
      const reason = check(true)
      return reason === overBudget ? '' : reason
    },
    saveNotice() {
      if (t.autopilot?.busy)
        return 'Return to flight and wait for Autopilot to finish this manoeuvre'
      const reason = check(true)
      if (reason === overBudget) return reason + ' · Autosave excludes these burns'
      if (reason) return reason
      return t.planning.display.guidance ? 'Burn plan loads disarmed · Review in Orbit' : ''
    },
    stats: () => ({
      ...log.stats(),
      broken,
      portCalls: t.ports?.log.calls.length ?? 0,
      missionCount: (t.missions?.ledger.reports.length ?? 0) + Number(!!t.missions?.ledger.active),
      fieldSamples: t.landing?.field.samples.length ?? 0,
    }),
    dispose: log.dispose,
  }
}
