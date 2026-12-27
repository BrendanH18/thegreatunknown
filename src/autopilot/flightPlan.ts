import type {
  AutopilotProgram,
  Body,
  Borrowed,
  Burn,
  QuoteLeg,
  QuoteResult,
  Situation,
  State,
} from '../core/contracts'
import { conic, kepler, nextApoapsis, nextPeriapsis, radial } from '../physics/kepler'
import { add, aside, inner, norm, unit } from '../physics/vectors'
import { burnVector, engineExhaust, scheduleBurn, thrust } from '../ship/burn'
import { reserve } from './arrival'
import { climbTime } from './arrivalPath'
import { flyBurn } from './finiteBurn'
import { brisk, ignitionOf } from './legs'
import { noOrbit } from './orbital'
import { hazardRadius, sourceOf } from './orbits'

const { lead, approach } = brisk
const speed = ({ prograde, normal, radial }: Readonly<Burn>) => Math.hypot(prograde, normal, radial)

/** What the review learns besides a refusal. */
interface Review {
  legs: QuoteLeg[]
  /** When the last burn ends. */
  end: number
  /** What the pilot should know about the path, if anything. */
  caution: string
}

/** Where the primary alone governs a path, and the height it must not reach. */
interface Zone {
  readonly body: Body
  readonly hazard: number
  readonly reach: number
}

type Place = Pick<Situation, 'ship' | 'tree' | 'terrain'>

function zoneOf(
  { ship, tree, terrain }: Place,
  { body, soi } = sourceOf(tree, ship.frameId),
  minimumRadius = 0,
): Zone {
  let reach = soi
  for (const { body: moon, soi: sphere } of tree.sources) {
    if (moon.parentId !== body.id || !moon.orbit) continue
    const { periapsis, eccentricity } = moon.orbit
    // A small moon such as Phobos can extend beyond its own sphere.
    const extent = Math.max(sphere, hazardRadius(moon, terrain))
    // Skip an inner moon only if even its outer edge at apoapsis
    // stays below the ship's lowest point.
    if (minimumRadius > periapsis) {
      const far = (periapsis * (1 + eccentricity)) / (1 - eccentricity)
      if (minimumRadius > far + extent) continue
    }
    reach = Math.min(reach, periapsis - extent)
  }
  return { body, hazard: hazardRadius(body, terrain), reach }
}

/** What this path runs into within the given seconds. Empty for nothing, null
 * when it first climbs to where another body may bend it. */
function dangerOf(
  state: State,
  { body, hazard, reach }: Zone,
  seconds: number,
  orbit = conic(state, body.mu),
): string | null {
  const { periapsis, apoapsis, radius } = orbit
  const sinking = inner(state.position, state.velocity) < 0
  // A climb out of the air has its trouble now, however far it goes.
  const deep = radius < hazard
  if (!deep) {
    const end = seconds < Infinity ? norm(kepler(state, body.mu, seconds).position) : Infinity
    const low = nextPeriapsis(orbit)
    const high = nextApoapsis(orbit)
    // The radius falls to periapsis without rising again, so the end decides.
    const falls = periapsis < hazard && low !== null && (low <= seconds || end < hazard)
    const tops = falls ? !sinking : high !== null && high <= seconds
    // Coming in, the ship starts right on the edge of the sphere.
    if ((tops ? apoapsis! : falls ? radius / 1.001 : Math.max(radius, end)) > reach) return null
    if (!falls) return ''
  }
  // Above air or over bare rock it comes back down. In the air it is too late.
  const returns = !deep || (!body.atmosphere && apoapsis !== null)
  return harmOf(body, periapsis < body.radius && (sinking || returns))
}

const harmOf = ({ name, atmosphere }: Body, lands: boolean) =>
  lands ? 'meets ' + name : atmosphere ? 'enters the atmosphere' : 'may meet high ground'

/** Seconds until a path that goes beyond the zone is well inside it again, where
 * its end can be told. Null when it never leaves or never comes back. */
function returnTime(state: Borrowed<State>, { body: { mu }, reach }: Zone) {
  const low = nextPeriapsis(conic(state, mu))
  const rise = low === null ? null : climbTime(kepler(state, mu, low), mu, 0.98 * reach)
  return rise === null ? null : low! - rise
}

/** A dead fall has no plane. A metre per second aside gives it one, and it
 * still comes down in the same place. */
function planar({ position, velocity }: Borrowed<State>): State {
  const state = { position, velocity }
  return radial(state) ? { position, velocity: add(velocity, aside(unit(position))) } : state
}

/** How the coast ends, e.g. "meets Moon". Empty means clear. Null means
 * another body may change the path before we can judge the return. */
export function troubleAhead(place: Place) {
  const state = planar(place.ship)
  const primary = sourceOf(place.tree, place.ship.frameId)
  const orbit = conic(state, primary.body.mu)
  // Only skip inner bodies for this one bound coast. A later burn in
  // a flight plan can put an inner moon back in reach.
  const minimumRadius = orbit.apoapsis === null ? 0 : orbit.periapsis
  return dangerOf(state, zoneOf(place, primary, minimumRadius), Infinity, orbit)
}

/** Walk the whole plan on a shrinking tank, and along its burns and conics until
 * another body may bend the path. Returns why it cannot be flown. Once a plan of
 * so many burns is under way, the steering so far may have used its margins. */
function* review(
  situation: Situation,
  planned: number,
  out?: Review,
): Generator<void, string, void> {
  const { ship, level, time, nodes } = situation
  if (!nodes.length) return 'Add a burn first'
  const lost = noOrbit(situation)
  if (lost) return lost
  const exhaust = engineExhaust(level)
  const left = { ...ship }
  const burn = { ignition: 0, duration: 0, mainKg: 0 }
  const zone = zoneOf(situation)
  const follow = (path: State, after: number, seconds: number) => {
    const danger = dangerOf(path, zone, seconds)
    if (out && danger === null)
      out.caution =
        (after ? `After burn ${after} the` : 'The') +
        ' path may pass another body and is not checked for impacts.'
    return danger
  }
  let state: State | null = { position: ship.position, velocity: ship.velocity }
  let at = time
  let ready = time
  const flown = planned && planned - nodes.length
  for (const [i, node] of nodes.entries()) {
    const number = flown + i + 1
    const deltaV = speed(node)
    // Turning and holding attitude draw on the same tank.
    const margin = planned ? 0 : reserve
    if (deltaV > exhaust * Math.log1p(left.fuel / left.dryMass) - margin + 1e-6)
      return 'Plan exceeds remaining Δv' + (margin ? ` · keeps ${margin} m/s for steering` : '')
    scheduleBurn(left, node.time, deltaV, exhaust, 1, burn)
    if (burn.ignition - ready < lead)
      return i
        ? `Burn ${number} is too soon after burn ${number - 1}`
        : planned
          ? `Too late to align for Burn ${number} of ${planned}`
          : `First burn is too soon · allow ${lead} s to align`
    if (state) {
      const danger = follow(state, i, burn.ignition - at)
      if (danger) return `The path ${danger} before burn ${number}`
      if (danger === null) state = null
      else {
        // A long burn near a planet ends well away from where an impulse would.
        const { mu } = zone.body
        const before = kepler(state, mu, node.time - at)
        const engine = { mass: left.dryMass + left.fuel, exhaust, thrust }
        const cutoff = flyBurn(state, at, mu, node.time, burnVector(node, before), engine)
        // A burn down and back up may end in a fine orbit and still hit something.
        if (cutoff.lowest < zone.hazard)
          return `The path ${harmOf(zone.body, cutoff.lowest < zone.body.radius)} during burn ${number}`
        state = planar(cutoff.state)
        at = cutoff.time
        yield
      }
    }
    left.fuel = Math.max(0, left.fuel - burn.mainKg)
    ready = burn.ignition + burn.duration
    out?.legs.push({ label: 'Burn ' + (i + 1), deltaV, time: node.time })
  }
  if (out) {
    out.end = ready
    const danger = state && follow(state, nodes.length, Infinity)
    if (danger) out.caution = `After that the path ${danger}.`
    out.legs.push({ label: 'Steering reserve', deltaV: reserve, time: null })
  }
  return ''
}

/** The pilot's own burns, in order, each from the state actually reached. The
 * flight computer keeps the plan and removes a burn once it has been flown, so
 * the situation always lists what is left. */
export function createFlightPlan(): AutopilotProgram {
  let planned = 0
  return {
    title: 'Fly the burn plan',
    *quote(situation): Generator<void, QuoteResult, void> {
      const found: Review = { legs: [], end: 0, caution: '' }
      const problem = yield* review(situation, 0, found)
      if (problem) return { ok: false, reason: problem }
      const { legs, end, caution } = found
      const deltaV = legs.reduce((sum, leg) => sum + leg.deltaV, 0)
      const { length } = situation.nodes
      const summary =
        (length === 1
          ? 'Flies your planned burn, then hands back control.'
          : `Flies your ${length} burns in order, then hands back control.`) +
        (caution && ' ' + caution)
      return { ok: true, quote: { deltaV, arrival: end, legs, summary } }
    },
    *next(situation) {
      const { ship, time, nodes, tree } = situation
      const node = nodes[0]
      if (!node && planned) {
        const count = planned + (planned === 1 ? ' burn' : ' burns')
        return { kind: 'done', message: 'Burn plan complete · ' + count }
      }
      // Again before every leg, from the path that the flight has really taken.
      const problem = yield* review(situation, planned)
      if (problem || !node) return { kind: 'stop', reason: problem }
      planned ||= nodes.length
      const label = `Burn ${planned - nodes.length + 1} of ${planned}`
      const { ignition } = ignitionOf(situation, node.time, speed(node))
      const wait = ignition - time
      // It may lie beyond a change of primary. Only the approach needs its frame.
      if (wait > 2 * approach) {
        // What could not be checked from afar is looked at again on the way in.
        const back = returnTime(ship, zoneOf(situation)) ?? 0
        const until = back > 0 ? Math.min(ignition - approach, time + back) : ignition - approach
        return { kind: 'coast', label, until }
      }
      const { mu } = sourceOf(tree, ship.frameId).body
      const before = kepler(ship, mu, node.time - time)
      return { kind: 'burn', label, node, before, limit: 1 }
    },
  }
}
