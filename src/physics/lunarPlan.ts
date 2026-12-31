import { departureProblem, floorRadius } from '../autopilot/orbits'
import type { Burn, Flight, Session, State } from '../core/contracts'
import { dustRange, scanRange } from '../game/payload'
import { engineExhaust, scheduleBurn } from '../ship/burn'
import { describe } from './conics'
import { coast, distance, dot, empty, length } from './integration'

type Suggestion = { title: string; detail: string; burn?: Burn }

const departure = { time: 21_079_830, prograde: 3128, normal: 0, radial: 0 }
const correction = { time: 21_133_820, prograde: -223, normal: 721, radial: 85 }
const braking = 600
const exhaust = engineExhaust(0)
const tank = 18_000
const dry = 6000
const steeringKg = 5
const courseAllowanceKg = 250
const landing =
  'The course ends in orbit. Landing needs more fuel. Refuel at Flights → Space stations → Far Lantern.'

// Earth-relative checkpoints on the stock unpowered forecasts, in SI.
// The first falls within one orbit even at insertion. The outbound checks
// include the real finite departure, whose coast differs from an ideal impulse.
const parking = {
  time: departure.time - 100,
  position: { x: 3716645.94, y: 5388721.3, z: 1730543.41 },
  velocity: { x: -6084.956, y: 3063.351, z: 3529.573 },
}
const outbound = {
  time: correction.time,
  position: { x: -114428510, y: -105739938, z: -21070140 },
  velocity: { x: -1085.012, y: -1545.649, z: -490.483 },
}
// A departure 250 kg lighter finishes sooner. At correction the forecast
// is 36 km along from the full-tank case. Check either measured path with
// the same limits, including the 27 km drift of a 53,000 s coast at 100×.
const lighter = {
  time: correction.time,
  position: { x: -114462950, y: -105747809, z: -21063658 },
  velocity: { x: -1085.804, y: -1545.999, z: -490.424 },
}

function unavailable(f: Flight, title: string, detail: string) {
  // Only a live Autopilot quote can confirm a transfer from a different orbit.
  const { primary, orbit, ship } = f
  const { body } = primary
  const hazard = body.radius + Math.max(body.atmosphere?.top ?? 0, f.reliefBound ?? 0)
  if (
    body.id === 'earth' &&
    ship.deltaV >= cost(departure) + cost(correction) + braking &&
    !departureProblem(primary, orbit, hazard, floorRadius(body, null))
  )
    detail += ' For another route, check Autopilot → Fly to… → Moon.'
  return { title, detail }
}

function manual(f: Flight, detail = 'Your orbit no longer matches this course.') {
  return unavailable(f, 'Plan manually', detail)
}

function fuelMismatch(
  f: Flight,
  next: number,
  detail = 'The fuel left doesn’t match this stage of the course.',
) {
  if (f.ship.deltaV < next)
    return { title: 'Check fuel', detail: 'Not enough fuel for the next burn.' }
  return unavailable(f, 'Check fuel', detail)
}

function missed(f: Flight) {
  if (f.ship.frameId === 'moon' && f.orbit.period)
    return {
      title: 'Apoapsis too close',
      detail: 'Coast past this high point. Reopen Orbit to plan for the next one.',
    }
  return unavailable(f, 'Window passed', 'This course needs time to turn before ignition.')
}

function cost(burn: Burn) {
  return Math.hypot(burn.prograde, burn.normal, burn.radial)
}

// The main engine gives an upper bound on remaining fuel. The real pilot
// also pays for every turn. This checks consistency, never proves a manoeuvre.
function fuelFits(fuel: number, spent: number, turns: number) {
  const upper = (tank + dry) * Math.exp(-spent / exhaust) - dry
  return fuel <= upper && fuel >= upper - turns * steeringKg - courseAllowanceKg
}

// Interpolate only within a regular short arc of the current forecast.
function at(f: Flight, time: number) {
  const points = f.trajectory!.points
  const i = points.findIndex((p) => p.time >= time)
  if (i < 1 || points[i]!.frameId !== f.ship.frameId) return null
  const start = points[i - 1]!
  const dt = time - start.time
  const r = length(start.position)
  const mu = f.primary.body.mu
  if (
    start.frameId !== f.ship.frameId ||
    !(dt > 0 && dt * Math.max(length(start.velocity), Math.sqrt(mu / r)) < 0.1 * r)
  )
    return null
  const state = empty()
  coast(start, mu, dt, state)
  return state
}

function matches(f: Flight, check: State & { time: number }, metres: number, speed: number) {
  const p = at(f, check.time)
  return (
    p &&
    distance(p.position, check.position) < metres &&
    distance(p.velocity, check.velocity) < speed
  )
}

function propose(f: Flight, burn: Burn, title: string, detail: string): Suggestion {
  const schedule = { ignition: 0, duration: 0, mainKg: 0 }
  scheduleBurn(f.ship, burn.time, cost(burn), exhaust, 1, schedule)
  // Match the planner's automatic warp drop. Leave fuel for pointing too.
  if (schedule.ignition - f.time <= 40) return missed(f)
  if (cost(burn) > f.ship.deltaV || schedule.mainKg + steeringKg > f.ship.fuel)
    return { title: 'Check fuel', detail: 'Leave enough propellant for the burn and the turn.' }
  return { title, detail, burn: { ...burn } }
}

function stockApproach(f: Flight) {
  const near = f.trajectory!.closest
  return (
    near &&
    near.time > f.time &&
    near.time <= f.trajectory!.points.at(-1)!.time &&
    Math.abs(near.time - 21_377_100) < 10_000 &&
    near.distance > 5e6 &&
    near.distance < 8e6
  )
}

function earth(f: Flight): Suggestion {
  const { time, ship } = f
  if (time < 21_074_220) return manual(f)
  if (time < departure.time) {
    if (time >= parking.time) return missed(f)
    if (!matches(f, parking, 200, 0.2))
      return manual(f, 'This course needs the original 400 km starting orbit.')
    if (!fuelFits(ship.fuel, 0, 0))
      return fuelMismatch(f, cost(departure), 'This course starts with at least 17,750 kg of fuel.')
    return propose(
      f,
      departure,
      'Depart Earth',
      'The first burn aims wide of the Moon. The second burn closes the gap.',
    )
  }
  if (time < correction.time) {
    if (fuelFits(ship.fuel, 0, 0)) return missed(f)
    if (!matches(f, outbound, 35_000, 2) && !matches(f, lighter, 35_000, 2)) return manual(f)
    if (!fuelFits(ship.fuel, cost(departure), 1)) return fuelMismatch(f, cost(correction))
    return propose(
      f,
      correction,
      'Correct approach',
      'Fixed course correction · Check for a Moon crossing before coasting at high warp.',
    )
  }
  if (stockApproach(f) && f.trajectory!.points.some((p) => p.frameId === 'moon')) {
    if (!fuelFits(ship.fuel, cost(departure) + cost(correction), 2)) return fuelMismatch(f, braking)
    return {
      title: 'Coast to the Moon',
      detail: 'After the approach alert, warp again until Moon is primary. Reopen Orbit there.',
    }
  }
  return missed(f)
}

// Screen the actual rounded epoch against the incoming conic. This
// instantaneous estimate never substitutes for the player's Add burn preview.
function brake(f: Flight, time: number, prograde: number, lower: boolean): Suggestion {
  if (time <= f.time) return missed(f)
  const state = at(f, time)
  if (!state) return manual(f)
  const v = state.velocity
  const factor = 1 + prograde / length(v)
  if (!(factor > 0 && factor < 1)) return manual(f)
  v.x *= factor
  v.y *= factor
  v.z *= factor
  const after = { ...f.orbit }
  describe(state, f.primary.body.mu, after)
  const altitude = after.periapsis - f.primary.body.radius
  if (!(after.apoapsis && after.apoapsis < f.primary.soi && altitude > 16_000)) return manual(f)
  const burn = { time, prograde, normal: 0, radial: 0 }
  if (!lower)
    return propose(
      f,
      burn,
      'Brake at Moon',
      'Stock flyby · Closest approach rounded to a minute. Check for a bound orbit after braking.',
    )
  if (altitude > dustRange(f.primary.body)) return manual(f)
  return propose(f, burn, 'Lower periapsis', 'Aim for 300 km. ' + landing)
}

function moon(f: Flight, scanner: number): Suggestion {
  const { time, orbit, primary, ship } = f
  const { mu, radius } = primary.body
  const { periapsis, apoapsis, period } = orbit
  const radial = dot(ship.position, ship.velocity)
  if (apoapsis === null) {
    const near = f.trajectory!.closest
    if (radial >= 0 || !near || near.time <= time) return missed(f)
    if (!(orbit.energy > 0 && stockApproach(f) && Math.abs(near.distance - periapsis) < 100))
      return manual(f)
    if (!fuelFits(ship.fuel, cost(departure) + cost(correction), 2)) return fuelMismatch(f, braking)
    return brake(f, Math.round(near.time / 60) * 60, -braking, false)
  }
  if (!(orbit.energy < 0 && period && periapsis > radius + 16_000 && apoapsis < primary.soi))
    return manual(f)
  const dust = dustRange(primary.body)
  if (periapsis <= radius + dust) {
    const rangeKm = scanRange(scanner, f.outfit, f.merit) / 1000
    // Other flights reach sample range too. Warn only below even the
    // circular speed at the surface, never after a refill at Far Lantern.
    return {
      title: 'Sample pass',
      detail:
        `Coast toward periapsis. Scan within ${rangeKm.toLocaleString('en')} km and collect within ${dust / 1000} km.` +
        (ship.deltaV < Math.sqrt(mu / radius) ? ' ' + landing : ''),
    }
  }

  // Eccentric anomaly from the live state. atan2 distinguishes inbound and
  // outbound coasts. Match the speed of the lower ellipse at shared apoapsis.
  const a = (periapsis + apoapsis) / 2
  const sine = radial / Math.sqrt(mu * a)
  const mean = Math.atan2(sine, 1 - length(ship.position) / a) - sine
  const delay = ((Math.PI - mean) * period) / (2 * Math.PI)
  const speed = (pe: number) => Math.sqrt((2 * mu * pe) / (apoapsis * (apoapsis + pe)))
  const prograde = Math.round(speed(radius + 300_000) - speed(periapsis))
  if (!(prograde < 0 && delay > 0 && delay <= period)) return manual(f)
  if (!fuelFits(ship.fuel, cost(departure) + cost(correction) + braking, 3))
    return fuelMismatch(f, -prograde)
  return brake(f, Math.round(time + delay), prograde, true)
}

/** Optional advice for the paused Orbit editor. Never retain a borrowed session. */
export function lunarPlan({ flight: f, journal, planner, panel }: Session): Suggestion | null {
  const { ship, primary, target, trajectory } = f
  if (
    journal.mode !== 'sol' ||
    target?.body.id !== 'moon' ||
    target.body.parentId !== 'earth' ||
    !['earth', 'moon'].includes(primary.body.id) ||
    journal.sampled.includes('moon')
  )
    return null
  if (
    panel !== 'orbit' ||
    !f.paused ||
    ship.landed ||
    ship.frameId !== primary.body.id ||
    !(ship.integrity > 0)
  )
    return null
  if (f.nodes.length || planner?.guidance)
    return {
      title: 'Plan in progress',
      detail: 'Review the existing burn before planning another.',
    }
  if (ship.fuel === 0) return { title: 'Check fuel', detail: 'Fuel empty.' }
  if (journal.upgrades.engine !== 0)
    return unavailable(f, 'Check propulsion', 'This course needs the stock engine.')
  if (
    ship.dryMass !== dry ||
    !(ship.fuel > 0 && ship.fuel <= tank) ||
    !(Math.abs(ship.deltaV - exhaust * Math.log1p(ship.fuel / dry)) < 1e-6)
  )
    return {
      title: 'Check propulsion',
      detail: 'This course assumes the stock engine and fuel budget. Plan manually.',
    }
  const start = trajectory?.points[0]
  if (
    planner?.state !== 'ready' ||
    planner.impulses ||
    !start ||
    start.time !== f.time ||
    start.frameId !== ship.frameId ||
    distance(start.position, ship.position) !== 0 ||
    distance(start.velocity, ship.velocity) !== 0
  )
    return { title: 'Check forecast', detail: 'A current flight path is needed to suggest a burn.' }
  return ship.frameId === 'earth' ? earth(f) : moon(f, journal.upgrades.scanner)
}
