import type { Flight, FlightRecord, Progression } from '../core/contracts'
import { emptyMissions } from '../core/missions'
import { emptyShipLog } from '../core/ports'
import { createEventLog } from '../game'
import type { createActions } from './actions'
import type { Passage } from './journey'
import { checkOrbit } from './journeyOrbit'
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
  function problem() {
    if (broken) return 'Visit log unavailable'
    if (t.ports?.active && !t.ports.attached)
      return 'Close station controls or dock to resume autosaving'
    if (t.autopilot?.busy) return 'Disengage the autopilot first'
    if (t.planning.display.guidance || t.ship.hold === 'pilot')
      return 'Finish or abort the burn first'
    if (t.contact || t.destroyed) return 'Flight has ended'
    if (t.ship.landed)
      return t.landing?.site() && !t.nav.nodes.length ? '' : 'Wait for stable ground support'
    if (t.landing?.local) return 'Wait for touchdown or reach open space'
    if (t.inGas()) return 'Autosave resumes after landing or leaving the atmosphere'
    return t.planning.validate(t.current().time)
  }
  function snapshot(): FlightRecord {
    observe()
    const message = problem()
    if (message) throw new Error(message)
    const time = t.current().time
    const surface = t.landing?.site() ?? null
    if (!surface) checkOrbit(system, t.ship, time)
    const { temperatureK, shieldKg } = t.entry.read()
    return {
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
        ship: t.ship,
        journal: game.journal,
        targetId: t.nav.target,
        nodes: t.nav.nodes,
      }),
    }
  }
  return {
    adopt,
    observe,
    switched,
    snapshot,
    problem,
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
