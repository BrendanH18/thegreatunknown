import type {
  Authority,
  Flight,
  FlightRecord,
  Journal,
  Mode,
  ShieldState,
  Star,
} from '../core/contracts'
import { meritOf } from '../core/missions'
import { emptyShipLog } from '../core/ports'
import { createPilot, createShield } from '../ship'
import { flightEnvelope } from './flightRecord'
import { journalLimit, validateSave } from './validation'

// A button supplies exactly one primitive. Everything else comes from the
// active player at a committed tick, independently of any stored record.
export type Service = 'refuel' | 'repair' | 'resetDrive'
export interface ServiceContext {
  mode: Mode
  authority: Pick<Authority, 'mode' | 'seed' | 'generatorVersion' | 'homeId'>
  flight: Flight
  journal: Journal
  system: Star
  thermal: ShieldState
  isolated: boolean
  committed: boolean
  pending: boolean
  guidance: boolean
  scanning: boolean
}

type Result =
  { accepted: false; message: string } | { accepted: true; message: string; record: FlightRecord }

const refuse = (message: string): Result => ({ accepted: false, message })

// Compare the bounded ship, star and journal against the live inputs. Reject a
// second snapshot from the same epoch after a service or journal change.
export function sameCheckpoint(current: unknown, saved: unknown): boolean {
  if (!current || typeof current !== 'object') return Object.is(current, saved)
  if (!saved || typeof saved !== 'object' || Array.isArray(current) !== Array.isArray(saved))
    return false
  const keys = Object.keys(current)
  return (
    keys.length === Object.keys(saved).length &&
    keys.every(
      (key) =>
        Object.hasOwn(saved, key) &&
        sameCheckpoint(Reflect.get(current, key), Reflect.get(saved, key)),
    )
  )
}

// Signed TDB is valid only while fixed ticks can still advance. In particular,
// clearing the drive must never enable two arrivals at the same epoch.
function epoch(t: number) {
  return Number.isFinite(t) && t + 1 / 60 > t && t - 1 / 60 < t
}

// Synchronous quote only. Input is a detached checkpoint from the active,
// verified event log. For asynchronous adoption see reviewSandbox below.
// No archive access, callback, clock advancement or mutation of borrowed data.
// The root must revalidate history and the replacement before adoption.
export function serviceSandbox(
  command: Service,
  record: FlightRecord,
  active: ServiceContext,
): Result {
  if (command !== 'refuel' && command !== 'repair' && command !== 'resetDrive')
    return refuse('Unknown service command')
  try {
    const { authority, flight: f, journal, thermal } = active
    if (
      active.mode !== 'sandbox' ||
      active.isolated !== false ||
      authority.mode !== 'sandbox' ||
      authority.homeId !== 'sun' ||
      journal.mode !== 'sandbox'
    )
      return refuse('Service is only available in a Sandbox flight')
    if (active.pending !== false || active.committed !== true)
      return refuse('Wait for the current operation to finish')
    if (active.guidance !== false || f.nodes.length !== 0 || f.ship.hold === 'pilot')
      return refuse('Finish guidance and clear the burn plan first')
    if (active.scanning !== false) return refuse('Finish or cancel the scan first')
    if (f.paused !== false || f.warp !== 1 || f.rails !== false)
      return refuse('Resume at 1× before requesting service')
    const c = f.controls
    if (
      c.pitch !== 0 ||
      c.yaw !== 0 ||
      c.roll !== 0 ||
      c.lift !== 0 ||
      c.strafe !== 0 ||
      c.surge !== 0 ||
      c.throttle !== 0
    )
      return refuse('Release flight controls first')
    if (
      f.ship.landed !== false ||
      f.density !== 0 ||
      !Number.isFinite(f.altitude) ||
      !(f.altitude > (f.primary.body.atmosphere?.top ?? 0))
    )
      return refuse('Service requires free flight above the atmosphere')
    if (!(f.ship.integrity > 0)) return refuse('A destroyed hull cannot be repaired in flight')

    const source = flightEnvelope(record)
    const shipLog = 'shipLog' in source ? source.shipLog : emptyShipLog()
    const merit = 'missions' in source ? meritOf(source.missions.reports) : 0
    if (f.station?.docked || shipLog.berth)
      return refuse('Depart the station before Sandbox service')
    const { voyage, temperatureK, shieldKg } = source
    const { snapshot: s, events, prefix } = voyage
    validateSave(s)
    if (
      (source.version !== 3 && source.surface !== null) ||
      (f.merit ?? 0) !== merit ||
      (f.outfit !== undefined && !sameCheckpoint(f.outfit, shipLog.outfit)) ||
      authority.generatorVersion !== 1 ||
      s.journal.mode !== 'sandbox' ||
      s.journal.seed !== authority.seed ||
      s.time !== f.time ||
      f.sources[0]?.body.id !== s.system.id ||
      !sameCheckpoint(active.system, s.system) ||
      s.ship.frameId !== f.primary.body.id ||
      s.targetId !== (f.target?.body.id ?? null) ||
      s.nodes.length !== 0 ||
      !sameCheckpoint(f.ship, s.ship) ||
      !sameCheckpoint(journal, s.journal)
    )
      return refuse('Flight changed · reopen Sandbox service')
    if (
      !Array.isArray(events) ||
      events.length > journalLimit ||
      !epoch(prefix.time) ||
      prefix.time > s.time
    )
      return refuse('Check the voyage clock before service')
    let previous = prefix.time
    let arrival: number | undefined
    let systemId = prefix.systemId
    for (const event of events) {
      if (!epoch(event.time) || event.time < previous || event.time > s.time)
        return refuse('Check the voyage clock before service')
      previous = event.time
      if (event.kind === 'arrival') {
        if (systemId === event.systemId || (arrival !== undefined && arrival === event.time))
          return refuse('Check the arrival history before service')
        systemId = event.systemId
        arrival = event.time
      }
    }
    if (systemId !== s.system.id) return refuse('Arrival history does not match the active system')
    if (
      thermal.shieldKg !== shieldKg ||
      thermal.temperatureK !== temperatureK ||
      thermal.integrity !== s.ship.integrity ||
      s.ship.dryMass !== 5976 + shieldKg
    )
      return refuse('Inconsistent hull or shield mass')
    const shield = createShield(thermal)
    const heat = shield.read().heat
    shield.dispose()
    if (s.ship.heat !== heat) return refuse('Inconsistent hull temperature')
    if (heat === 1 && command !== 'repair') return refuse('Repair the overheated hull first')

    const ship = structuredClone(s.ship)
    const pilot = createPilot()
    try {
      pilot.refresh(ship, journal.upgrades.engine)
      if (ship.deltaV !== s.ship.deltaV) return refuse('Inconsistent engine or fuel reading')
      let message: string
      if (command === 'refuel') {
        if (ship.fuel === 18000) return refuse('Tank already full')
        ship.fuel = 18000
        message = 'Tank filled to 18,000 kg · free'
      } else if (command === 'repair') {
        if (ship.integrity === 1 && shieldKg === 24 && temperatureK <= 300)
          return refuse('Hull and shield already restored')
        ship.integrity = 1
        ship.heat = 0
        ship.dryMass = 6000
        message = 'Hull restored · 24 kg shield · 300 K · free'
      } else {
        if (journal.cooldown === 0) return refuse('Jump drive already ready')
        const last = arrival ?? (prefix.source === 'v1' ? prefix.time : undefined)
        if (last === undefined || !(s.time > last))
          return refuse('Let flight advance after arrival before resetting the drive')
        message = 'Drive cooldown cleared · free'
      }
      pilot.refresh(ship, journal.upgrades.engine)
      const copy = structuredClone(voyage)
      const next = { ...copy.snapshot, ship }
      if (command === 'resetDrive') next.journal = { ...next.journal, cooldown: 0 }
      return {
        accepted: true,
        message,
        record: {
          ...source,
          voyage: { ...copy, snapshot: next },
          shieldKg: command === 'repair' ? 24 : shieldKg,
          temperatureK: command === 'repair' ? 300 : temperatureK,
        },
      }
    } finally {
      pilot.dispose()
    }
  } catch {
    return refuse('Invalid Sandbox checkpoint · service cancelled')
  }
}

interface ServiceBoundary extends ServiceContext {
  owner: object
  generation: number
  manualPause: boolean
  signal: AbortSignal
}

// The trusted owner holds the committed tick BEFORE taking the checkpoint.
// Consume frames without advancing physics, progression or history. Keep that
// hold through validation and synchronous confirm + swap. Invalidate ownership
// on cancellation or supersession. Only the current owner may release its hold,
// preserving pilot pause and discarding wall time spent waiting.
export function reviewSandbox(command: Service, record: FlightRecord, active: ServiceBoundary) {
  const { owner, generation, authority, signal } = active
  function quote(source: FlightRecord, live: ServiceBoundary) {
    if (
      !owner ||
      !Number.isSafeInteger(generation) ||
      signal?.aborted !== false ||
      live.signal !== signal ||
      live.owner !== owner ||
      live.generation !== generation ||
      live.authority !== authority ||
      live.flight.paused !== true
    )
      return refuse('Sandbox service interrupted · reopen the panel')
    // Discount only the panel hold in a temporary read. Never resume to quote.
    return serviceSandbox(command, source, {
      ...live,
      flight: { ...live.flight, paused: live.manualPause },
    })
  }
  const result = quote(record, active)
  if (!result.accepted) return result
  // A full tank or restored hull can mask a same-tick change to the source.
  const before = structuredClone(record)
  return {
    ...result,
    confirm(current: FlightRecord, live: ServiceBoundary, prepared: FlightRecord): Result {
      if (!sameCheckpoint(before, current)) return refuse('Flight changed · reopen Sandbox service')
      const fresh = quote(current, live)
      if (!fresh.accepted) return fresh
      if (!sameCheckpoint(fresh.record, result.record) || !sameCheckpoint(fresh.record, prepared))
        return refuse('Service result changed · request service again')
      return fresh
    },
  }
}
