import type {
  AutopilotLeg,
  AutopilotProgram,
  AutopilotRequest,
  Body,
  GravitySource,
  QuoteLeg,
  QuoteResult,
  Situation,
  State,
} from '../core/contracts'
import { baseJumpFuelKg, onwardFuelKg, stationApproachFuelKg } from '../game/payload'
import { conic, kepler, nextApoapsis, nextPeriapsis } from '../physics/kepler'
import { add, inner, norm, sub } from '../physics/vectors'
import { burnVector } from '../ship/burn'
import {
  available,
  canBrake,
  capture,
  captureEstimate,
  captureFloor,
  correction,
  duration,
  findCorrection,
  fuelStop,
  orbitSize,
  reserve,
  stop,
  type ArrivalStop,
  type Correction,
} from './arrival'
import {
  arriving,
  climbTime,
  excessOf,
  fall,
  lowest,
  nearby,
  passage,
  recede,
  release,
  surplus,
} from './arrivalPath'
import { refineDeparture, searchDeparture } from './departure'
import { plot } from './departureCourse'
import { flyBurn } from './finiteBurn'
import { approach, engineOf, ignitionOf, lead, towards } from './legs'
import { noOrbit } from './orbital'
import {
  bodyState,
  escaping,
  floorRadius,
  hazardRadius,
  moonReturn,
  parkingRadius,
  sourceOf,
  strays,
} from './orbits'
import { firstHop, hopBetween, type RoutePlan } from './route'

export type TransferRequest = Extract<AutopilotRequest, { program: 'transfer' }>

/** Set aside for pushes on the way, and for a capture dearer than planned.
 * Real ones cost a few m/s to the Moon and up to 43 to Venus. Between moons the
 * other large moons bend the path more: corrections and capture together ran up
 * to 124 m/s over the plan from Io to Europa. */
const allowances = { planets: 50, moons: 140 }

/** The departure conic switches to the star at the planet's sphere. The ship
 * still feels the planet out to nearby(). Use the speed lost climbing that
 * last stretch as the scale of the first correction. Allow another half for
 * turning the path and the changed speed at capture. In the Jupiter departure
 * trials the combined cost reached 1.4 times the speed loss. */
function departureAllowance(situation: Situation, route: RoutePlan) {
  const { tree, ship, time } = situation
  const from = sourceOf(tree, route.fromId)
  if (route.hop !== 'sibling' || sourceOf(tree, from.body.parentId!).body.kind !== 'star') return 0
  const { mu } = from.body
  const burn = flyBurn(ship, time, mu, route.departure, route.deltaV, engineOf(situation))
  const energy = surplus(burn.state, mu)
  const speed = (radius: number) => Math.sqrt(Math.max(0, energy + (2 * mu) / radius))
  return Math.ceil(1.5 * (speed(from.soi) - speed(nearby(from))))
}

// A basic drive needs a fare out and a fare home. Leave another 100 kg
// for approaching the station. If the wider ellipse would not hold, try
// a single jump home, then prioritise getting into a safe orbit at all.
const onwardFuel = [onwardFuelKg, baseJumpFuelKg, 0] as const
const fareRisk = 'High point uncertain · corrections may cost a jump'
const captureRisk = 'Capture at risk · You may fly past with too little fuel to brake'

function onwardSpeed(situation: Situation, kg: number) {
  return engineOf(situation).exhaust * Math.log1p(kg / situation.ship.dryMass)
}

/** Spheres of influence from the body just left before its pull stops bending
 * the path. The flight integrates it numerically until well past the edge. */
const wake = 2
/** A longer coast to the capture is looked at again halfway. Below 1,000× other
 * bodies pull on it, and the moon that the ship left always does. */
const glance = 7200
const day = 86_400
/** A ship in a solar orbit does not leave the star. */
const leave = ({ body }: { body: { kind: string; name: string } }, to: string) =>
  body.kind === 'star' ? 'Depart for ' + to : 'Leave ' + body.name
function refuse(problem: string | ArrivalStop): QuoteResult {
  if (typeof problem === 'string') return { ok: false, reason: problem }
  const { reason, needsFuel, shortfallDeltaV } = problem
  return {
    ok: false,
    reason,
    ...(needsFuel && { needsFuel }),
    ...(shortfallDeltaV !== undefined && { shortfallDeltaV }),
  }
}

/** Whether a coast of this length stays above the lowest safe radius. */
function clears(state: State, { body }: GravitySource, seconds: number, floor: number) {
  if (lowest(state, body.mu) >= floor) return true
  const low = nextPeriapsis(conic(state, body.mu))
  return low === null || low > seconds
}

/** Seconds to the way out of a sphere of influence. Null when there is none. */
function wayOut(state: State, source: GravitySource, floor: number) {
  if (source.body.parentId === null) return null
  const wait = climbTime(state, source.body.mu, source.soi)
  return wait !== null && clears(state, source, wait, floor) ? wait : null
}

export interface Approach {
  readonly plan: RoutePlan
  /** Whether it meets the target without any help. */
  readonly enters: boolean
  /** Where the path joins the frame in which the target moves, or the target's own. */
  readonly ahead: Situation
}

/** A path that already leads to the target, or close by. Lets a flight that was
 * interrupted on the way be taken up again without a new departure. */
export function underway(situation: Situation, target: GravitySource): Approach | null {
  const { ship, tree, terrain, time: now } = situation
  const start = sourceOf(tree, ship.frameId)
  // A moon that the ship has just left still bends the start of its path.
  const first = letGo(situation)
  if (first?.ship.frameId !== ship.frameId) return null
  let here = start
  const route = (arrival: number, free: number, enters: boolean): Approach => ({
    enters,
    plan: {
      hop: hopBetween(start, target) ?? 'sibling',
      fromId: ship.frameId,
      targetId: target.body.id,
      departure: now,
      deltaV: { x: 0, y: 0, z: 0 },
      arrival,
      excess: excessOf(free),
    },
    ahead: { ...situation, time, ship: { ...ship, ...state, frameId: here.body.id } },
  })
  let state: State = {
    position: { ...first.ship.position },
    velocity: { ...first.ship.velocity },
  }
  let { time } = first
  while (here.body.id !== target.body.parentId) {
    const { body } = here
    const wait = wayOut(state, here, floorRadius(body, terrain))
    if (wait === null || body.parentId === null) return null
    const edge = kepler(state, body.mu, wait)
    time += wait
    const frame = bodyState(tree, body.id, body.parentId, time)
    state = {
      position: add(edge.position, frame.position),
      velocity: add(edge.velocity, frame.velocity),
    }
    const left = here
    here = sourceOf(tree, body.parentId)
    const free = release(state, time, here, left, wake * left.soi)
    if (!free || free.caught) return null
    ;({ state, time } = free)
    // Every way out of a moon leads around its planet.
    if (here === target)
      return route(time + fall(state, here.body.mu), surplus(state, here.body.mu), true)
  }
  const { mu } = here.body
  const { periapsis, eccentricity } = target.body.orbit!
  const year = 2 * Math.PI * Math.sqrt((periapsis / (1 - eccentricity)) ** 3 / mu)
  const until = time + Math.min(conic(state, mu).period ?? year, year)
  const path = passage(state, time, here, target, until)
  // That moon may have bent it off a course that was good.
  const bent = here !== start || first !== situation
  const near = Math.min((bent ? 12 : 4) * target.soi, 0.5 * periapsis)
  // A ship that only draws away from here on needs a new departure.
  if (!path.entered && (path.time <= time || norm(path.state.position) > near)) return null
  if (!clears(state, here, path.time - time, floorRadius(here.body, terrain))) return null
  const arrival = path.time + (path.entered ? fall(path.state, target.body.mu) : 0)
  return route(arrival, arriving(path.state, target), path.entered)
}

/** Arrival at the target once a correction has been made. The push may turn an
 * earlier pass into the encounter. */
function corrected({ plan, ahead }: Approach, target: GravitySource, { time, deltaV }: Correction) {
  const { ship, tree } = ahead
  const here = sourceOf(tree, ship.frameId)
  const { position, velocity } = kepler(ship, here.body.mu, time - ahead.time)
  const state = { position, velocity: add(velocity, deltaV) }
  const { mu } = target.body
  const until = plan.arrival + 0.3 * (plan.arrival - plan.departure) + 3600
  const met = passage(state, time, here, target, until)
  return { arrival: met.time + fall(met.state, mu), excess: excessOf(arriving(met.state, target)) }
}

/** Burns flown on paper, and where they lead. */
interface Flown {
  readonly start: Situation
  readonly legs: QuoteLeg[]
  readonly end: Situation
}

/** A flight that can be taken up again. */
interface Resumed {
  readonly plan: RoutePlan
  /** Δv of its next correction. */
  readonly push: number
  readonly arrival: number
  /** The whole way down from a moon, where the planet's pull is all that counts. */
  readonly flown: Flown | null
}

/** On a solar coast the next push is already part of the trip's correction
 * allowance. Require that push, but let the pilot risk a smaller contingency
 * for later corrections. Keep the full buffer for drifting encounters. */
function requiredCorrections(
  situation: Situation,
  excess: number,
  push: number,
  allowance: number,
) {
  const here = sourceOf(situation.tree, situation.ship.frameId)
  return here.body.kind === 'star' && excess >= 0 ? push : push + allowance
}

type EstimateStop = ArrivalStop & {
  solarCoast?: true
  moonPass?: true
  highOrbit?: true
}

/** The way down to a planet for a ship that is leaving one of its moons, or why
 * its path does not lead there. */
function* fallHome(
  situation: Situation,
  target: GravitySource,
  { plan, ahead }: Approach,
  program: AutopilotProgram,
): Generator<void, Resumed | EstimateStop, void> {
  const { ship, terrain, tree } = situation
  const { body } = target
  const flown = yield* rehearse(program, ahead)
  if (flown && 'kind' in flown) return flown
  const parking = parkingRadius(target, terrain)!
  const floor = floorRadius(body, terrain)
  if (!flown || conic(flown.end.ship, body.mu).periapsis > 1.1 * parking) {
    // With little fuel the approach correction can be skipped entirely.
    // A safe high orbit needs no detour back to the moon. Check whether
    // refuelling would let the ship reach the usual low pass.
    if (flown && !flown.legs.length && settledOrbit(ahead, target))
      return {
        ...stop(`On course for high orbit around ${body.name}`),
        highOrbit: true,
        brakingShortfall: null,
      }
    const from = sourceOf(tree, ship.frameId)
    const problem = stop(escaping(from, floorRadius(from.body, terrain)))
    // A tight budget can also buy a burn but leave the low point out of reach.
    return flown?.legs.length ? { ...problem, brakingShortfall: null } : problem
  }
  const { legs, end } = flown
  const [push] = legs
  if (!push) return stop(`Path already leads into orbit around ${body.name}`)
  // A push that the path cannot do without may turn out dearer. The tank has to
  // cover that.
  const low = lowest(ahead.ship, body.mu)
  const aimed = low >= floor && low <= 1.1 * parking
  const most = push.deltaV + allowances.moons
  if (!aimed && most > available(situation) - reserve)
    return fuelStop(situation, 'Reaching ' + body.name, most)
  return { plan, push: 0, arrival: end.time, flown }
}

/** Try a new departure first, keeping the cost of a real incoming moon
 * encounter in case that encounter itself blocks departure. */
interface Waiting {
  readonly shortfall: ArrivalStop
}

/** The rest of an interrupted flight with the delta-v of its next correction,
 * null when there is none to take up, or why it cannot be completed. */
function* takeUp(
  situation: Situation,
  target: GravitySource,
  /** Δv to set aside for later corrections. */
  allowance: number,
  /** The program that would fly the rest of it. */
  resume: (plan: RoutePlan) => AutopilotProgram,
): Generator<void, Resumed | EstimateStop | Waiting | null, void> {
  const path = underway(situation, target)
  yield
  if (!path) return null
  if (path.ahead.ship.frameId === target.body.id)
    return yield* fallHome(situation, target, path, resume(path.plan))
  const found = yield* findCorrection(path.ahead, path.plan)
  if (!found) return { plan: path.plan, push: 0, arrival: path.plan.arrival, flown: null }
  // An orbit that merely passes by can wait for a better departure, as long as
  // the search accepts it as a parking orbit to start from.
  const { ship, tree } = situation
  const { id, parentId } = target.body
  const { body } = sourceOf(tree, ship.frameId)
  const free = letGo(situation)
  // Around a star a flight that does get there is the one to complete.
  const waits =
    body.id === parentId &&
    (body.parentId !== null || !path.enters) &&
    free !== null &&
    typeof plot(free, id) !== 'string'
  if ('kind' in found) {
    if (!waits) return found
    if (!path.enters || !found.needsFuel) return null
    // The correction stopped the estimate before we could price capture.
    const reason = found.reason.replace(/^Reaching /, 'Correcting course to ')
    return { shortfall: { ...found, reason } }
  }
  const { arrival, excess } = corrected(path, target, found)
  const least =
    requiredCorrections(situation, excess, found.cost, allowance) +
    captureFloor(situation, id, excess)
  if (waits && found.cost > 400) return null
  if (waits && least > available(situation) - reserve) {
    if (!path.enters) return null
    const minimum = least + (excess < 0 ? allowances.moons - allowance : 0)
    return { shortfall: fuelStop(situation, 'Capturing at ' + target.body.name, minimum) }
  }
  return { plan: { ...path.plan, excess }, push: found.cost, arrival, flown: null }
}

/** Already at the target, with only the capture left to do. Fresh from one of its
 * moons the ship still climbs, and the way down can be aimed early. */
function inbound(situation: Situation, target: GravitySource): RoutePlan {
  const { ship, time } = situation
  const { id, mu } = target.body
  const moon = leftBehind(situation)
  return {
    hop: moon ? 'parent' : 'child',
    fromId: moon ? moon.body.id : id,
    targetId: id,
    departure: time,
    deltaV: { x: 0, y: 0, z: 0 },
    arrival: time + fall(ship, mu),
    excess: excessOf(surplus(ship, mu)),
  }
}

/** In an orbit that this program would be content to end in. */
function settledOrbit({ ship, terrain, tree }: Situation, source: GravitySource) {
  const orbit = conic(ship, source.body.mu)
  if (strays(tree, source, orbit.apoapsis)) return null
  return orbit.periapsis >= floorRadius(source.body, terrain) ? orbit : null
}

/** A moon that still bends the path on the way out from it. A flight taken up
 * again there starts in the planet's frame and knows nothing of the moon. */
function leftBehind({ ship, tree, time }: Situation) {
  return tree.sources.find(({ body, soi }) => {
    if (body.parentId !== ship.frameId) return false
    const moon = bodyState(tree, body.id, ship.frameId, time)
    const apart = sub(ship.position, moon.position)
    const leaving = inner(apart, sub(ship.velocity, moon.velocity)) > 0
    return leaving && norm(apart) < wake * soi
  })
}

/** The same flight once the moon behind it has let go, or back in the frame of
 * that moon when it pulls the ship back. */
function letGo(situation: Situation): Situation | null {
  const { ship, tree, time } = situation
  const moon = leftBehind(situation)
  if (!moon) return situation
  const here = sourceOf(tree, ship.frameId)
  const free = release(ship, time, here, moon, wake * moon.soi)
  if (!free) return null
  const frameId = free.caught ? moon.body.id : ship.frameId
  return { ...situation, time: free.time, ship: { ...ship, ...free.state, frameId } }
}

/** Fly the legs of a fresh program on paper, from inside the target's sphere,
 * where only its pull matters. Returns the burns and the end, or why not. Null
 * for a path that goes too far out to come back as planned. */
function* rehearse(
  program: AutopilotProgram,
  situation: Situation,
): Generator<void, Flown | ArrivalStop | null, void> {
  const legs: QuoteLeg[] = []
  let end = situation
  for (;;) {
    const leg = yield* program.next(end)
    if (leg.kind === 'stop') return leg
    if (leg.kind === 'done' || leg.kind === 'steer') return { start: situation, legs, end }
    const { ship, time } = end
    const { body, soi } = sourceOf(end.tree, ship.frameId)
    const { mu } = body
    if (leg.kind === 'coast') {
      const state = kepler(ship, mu, leg.until - time)
      const turns = (nextApoapsis(conic(ship, mu)) ?? Infinity) < leg.until - time
      const far = turns ? conic(ship, mu).apoapsis! : norm(state.position)
      // So far out the star takes over.
      if (far > 0.9 * soi) return null
      end = { ...end, time: leg.until, ship: { ...ship, ...state } }
    } else {
      const { label, node, before } = leg
      const deltaV = burnVector(node, before)
      const cutoff = flyBurn(ship, time, mu, node.time, deltaV, engineOf(end))
      legs.push({ label, deltaV: norm(deltaV), time: node.time })
      const fuel = Math.max(0, cutoff.mass - ship.dryMass)
      end = { ...end, time: cutoff.time, ship: { ...ship, ...cutoff.state, fuel } }
    }
  }
}

export function createTransfer(
  request: TransferRequest,
  bodies: readonly Body[],
  /** A flight already on its way. */
  resumed: RoutePlan | null = null,
  /** In a quote only, price the capture if corrections use this much Δv. */
  correctionMargin = 0,
): AutopilotProgram {
  const { targetId } = request
  const name = bodies.find((body) => body.id === targetId)?.name ?? targetId
  const already = `Already orbiting ${name} · choose an orbit change instead`

  /** The chosen route, and the orbit that it was planned from. */
  let plan = resumed
  let origin: { state: State; time: number; frameId: string } | null = null
  let departed = resumed !== null
  /** Clear of the pull of the body left behind, or no longer waiting for it. */
  let cleared = false
  /** Once braking starts, finish approach corrections and let follow-up
   * trims use the same budget. */
  let brakingGoal: number | null = null
  // Every loop is finite. Give up honestly rather than go round for ever.
  const left = { legs: 120, searches: 3, pushes: 4, approaches: 6, brakes: 6 }

  const resume = (route: RoutePlan, margin = 0) => createTransfer(request, bodies, route, margin)

  /** Δv set aside for corrections from where the ship is now. */
  function allowanceOf(situation: Situation) {
    const { ship, tree } = situation
    const here = sourceOf(tree, ship.frameId)
    const parent = here.body.parentId === null ? null : sourceOf(tree, here.body.parentId)
    const target = sourceOf(tree, targetId)
    const moons = hopBetween(here, target) === 'sibling' && parent?.body.kind !== 'star'
    const trailing = here.body.kind !== 'star' && leftBehind(situation) !== undefined
    return moons || trailing ? allowances.moons : allowances.planets
  }

  function refusal(situation: Situation): string | null {
    const { ship, tree, terrain } = situation
    const target = tree.sources.find(({ body }) => body.id === targetId)
    if (!target) return 'Unknown destination'
    if (target.body.kind === 'star') return name + ' is not a destination'
    if (ship.landed) return 'Take off first'
    const here = sourceOf(tree, ship.frameId)
    if (here !== target && !hopBetween(here, target))
      return `Fly to ${firstHop(tree.sources, here, target)?.body.name ?? 'its parent'} first`
    if (parkingRadius(target, terrain) === null) return 'No stable orbit at ' + name
    const lost = noOrbit(situation)
    if (lost) return lost
    const behind = leftBehind(situation)
    const next = behind && letGo(situation)?.ship.frameId
    if (behind && next !== ship.frameId && next !== targetId) {
      const { body } = behind
      const { id, kind } = body
      const stays = kind !== 'star' && id !== targetId && parkingRadius(behind, terrain) !== null
      const how = stays ? 'use Fly to ' + body.name : 'burn clear'
      return `Path falls back to ${body.name} · ${how} first`
    }
    const orbit = here === target && settledOrbit(situation, target)
    if (!orbit) return null
    const leg = moonReturn(tree.sources, target, ship, orbit, terrain)
    if (!leg) return already
    if (leg === 'approach') return null
    const wait = leg.coastSeconds < 60 ? 'under a minute' : 'about ' + duration(leg.coastSeconds)
    return `Coast past apoapsis (${wait}) using time warp · then review ${name} again`
  }

  function keep({ ship, time }: Situation, next: RoutePlan) {
    plan = next
    origin = {
      state: { position: { ...ship.position }, velocity: { ...ship.velocity } },
      time,
      frameId: ship.frameId,
    }
    return next
  }

  /** Seconds until a planned departure burn starts. */
  const until = (situation: Situation, { departure, deltaV }: RoutePlan) =>
    ignitionOf(situation, departure, norm(deltaV)).ignition - situation.time

  /** Whether the plan still starts from the orbit that the ship is in, and
   * leaves time to turn for it. A tide may bring that orbit down meanwhile. */
  function current(situation: Situation, old: RoutePlan, tolerance = 0.02) {
    const { ship, tree, time, terrain } = situation
    if (!origin || origin.frameId !== ship.frameId || time < origin.time) return false
    const { body } = sourceOf(tree, ship.frameId)
    const { mu } = body
    if (conic(ship, mu).periapsis < hazardRadius(body, terrain)) return false
    const { position, velocity } = kepler(origin.state, mu, time - origin.time)
    return (
      until(situation, old) > lead &&
      norm(sub(position, ship.position)) < tolerance * norm(ship.position) &&
      norm(sub(velocity, ship.velocity)) < tolerance * norm(ship.velocity)
    )
  }

  // An affordable first correction needn't lead to an affordable capture.
  // Check the whole approach once at full mass, inside the sliced estimate.
  function* quote(situation: Situation): Generator<void, QuoteResult, void> {
    const problem = yield* estimate(situation)
    if (problem && 'ok' in problem) return problem
    const { ship } = situation
    const fallback = refuse(problem ?? already)
    const priced = problem?.shortfallDeltaV
    if (ship.fuel >= 18_000 || (problem && 18_000 - ship.fuel < stationApproachFuelKg))
      return fallback
    if (problem && !priced && !problem.solarCoast && problem.brakingShortfall === undefined)
      return fallback
    const refilled = { ...situation, ship: { ...ship, fuel: 18_000 } }
    const have = available(situation)
    const gain = available(refilled) - have
    if (problem?.solarCoast && priced && priced > gain) return fallback
    const check = yield* estimate(refilled, problem?.moonPass)
    const full = check && 'ok' in check ? check : refuse(check ?? already)
    if (!full.ok) {
      // Preserve a missed pass on a bound orbit. Never quote the heavier
      // ship's fuel readings as if they belonged to the current one.
      if (!problem && !full.needsFuel) return full
      if (problem && priced && priced <= gain) {
        const reason = problem.reason + ' · No capture found with a full tank'
        // Keep the jump alternative for a solar return, without a deficit
        // that would also suggest refuelling in place.
        return problem.solarCoast ? { ok: false, reason, needsFuel: true } : refuse(reason)
      }
      return fallback
    }
    // A heavier ship may fly a different approach. Keep the original
    // price when it fits, otherwise use the successful route's own cost.
    if (priced && priced <= gain) return fallback
    const braking = problem?.brakingShortfall
    const shortfallDeltaV = braking && braking <= gain ? braking : full.quote.deltaV - have
    if (!(shortfallDeltaV > 0)) return fallback
    let reason = `Too little fuel to brake at ${name}`
    if (!problem) reason = `Already orbiting ${name} · no further braking within fuel margins`
    else if (problem.solarCoast) reason = problem.reason
    else if (problem.highOrbit) reason = problem.reason + ' · too little fuel to lower it'
    return { ok: false, reason, needsFuel: true, shortfallDeltaV }
  }

  // Return the actual stop for an interrupted approach, or null when a
  // bound return skipped braking without a price. Other results are final.
  function* estimate(
    situation: Situation,
    moonPassOnly = false,
  ): Generator<void, QuoteResult | EstimateStop | null, void> {
    const problem = refusal(situation)
    yield
    if (problem) return refuse(problem)
    const { ship, tree } = situation
    const target = sourceOf(tree, targetId)
    const total = available(situation)
    const allowance = allowanceOf(situation)
    const { radius, mu } = target.body
    // The moon that the ship has just left may be the target and take it back.
    const free = letGo(situation)!
    const inside = free.ship.frameId === targetId
    const attempt = inside ? null : yield* takeUp(situation, target, allowance, resume)
    if (attempt && 'kind' in attempt) return attempt
    const path = attempt && 'plan' in attempt ? attempt : null
    // A refill must work on this pass. Never repeat the departure search.
    if (moonPassOnly && !path) return refuse('No capture on this pass')
    const underway = inside || path !== null
    // Round to milligrams so inverting the rocket equation does not
    // report an exact fare as a fraction of a gram short.
    const remaining = (deltaV: number) => {
      const leftover = Math.max(0, total - deltaV) / engineOf(situation).exhaust
      return Math.round(ship.dryMass * Math.expm1(leftover) * 1e6) / 1e6
    }
    const result = (
      legs: QuoteLeg[],
      margin: number,
      arrival: number,
      orbit:
        { periapsis: number; apoapsis: number; nearest?: number | undefined } | 'fare' | 'capture',
      timing: string,
    ): QuoteResult => {
      if (margin > 0) legs.push({ label: 'Corrections', deltaV: margin, time: null })
      legs.push({ label: 'Steering reserve', deltaV: reserve, time: null })
      const deltaV = legs.reduce((sum, leg) => sum + leg.deltaV, 0)
      // Report what remains after the whole quote including allowances,
      // independent of whether this was an original or resumed route.
      const fuelAfter = remaining(deltaV)
      let outcome: string
      if (typeof orbit === 'string') {
        outcome =
          orbit === 'capture' ? captureRisk + (underway ? '' : '. Try a later departure') : fareRisk
        timing = 'Encounter ' + timing
      } else {
        const size = orbitSize(radius, orbit.periapsis, orbit.apoapsis, orbit.nearest)
        outcome = `Orbit ${size.includes('×') ? '' : 'at '}about ${size}`
      }
      const summary = `${outcome} · ${timing}` + (fuelAfter < 0.5 ? ' · may use all fuel' : '')
      return {
        ok: true,
        quote: {
          deltaV,
          arrival,
          legs,
          summary,
          fuelAfter,
          underway,
          ...(orbit === 'capture' && { captureRisk: true as const }),
        },
      }
    }
    const entry = inside ? inbound(ship.frameId === targetId ? situation : free, target) : null
    const flown = entry
      ? ((yield* rehearse(resume(entry), free)) ?? stop(`Path leaves ${name} · slow down first`))
      : (path?.flown ?? null)
    if (flown && 'kind' in flown) return flown
    if (flown) {
      const orbitNow = ship.frameId === targetId && settledOrbit(situation, target)
      if (!flown.legs.length) return orbitNow ? null : refuse(already)
      // The moon that it leaves still bends a path down to the planet.
      const wanted = inside ? allowance : allowances.moons
      // Rehearse both ends of the range. If the whole allowance is needed,
      // a shorter braking burn can buy a wider orbit and keep the same fare.
      // Let the flight solver check that orbit and fall back to a lower fare
      // when necessary. The real ship still has the full braking budget.
      const limited = yield* rehearse(resume(entry ?? path!.plan, wanted), flown.start)
      // Keep a last chance to capture even if the full allowance does not fit.
      const covered = limited !== null && !('kind' in limited)
      const fallback = covered ? limited : flown
      // On an already safe return, an approach correction alone isn't
      // worth offering. Require capture's 10% reduction in both rehearsals.
      if (orbitNow) {
        // Don't turn a missed braking window into another trip through
        // the moons. The rehearsal assumes only the planet's gravity.
        const nextHigh = situation.time + nextApoapsis(orbitNow)!
        if (Math.max(flown.end.time, fallback.end.time) >= nextHigh)
          return refuse(`Too late to brake at ${name} on this pass`)
        const lowers = (trial: Flown) =>
          (conic(trial.end.ship, mu).apoapsis ?? Infinity) <= 0.9 * orbitNow.apoapsis!
        if (!covered || !lowers(flown) || !lowers(fallback)) return null
      }
      // A shorter capture can also skip a later trim. Show that burn and
      // its time if the uncorrected flight takes it. Cover the more costly
      // of the two flights, with steering still in hand in either case.
      const cost = ({ legs }: Flown) => legs.reduce((sum, leg) => sum + leg.deltaV, 0)
      const most = Math.min(total - reserve, Math.max(cost(flown), cost(fallback) + wanted))
      const priced = fallback.legs.length < flown.legs.length ? flown : fallback
      const { legs, end } = priced
      const margin = most - cost(priced)
      const timing = 'in ' + duration(end.time - situation.time)
      if (!covered) return result(legs, margin, end.time, 'capture', timing)
      // At a fare boundary the far side jumps down as we spend the fare
      // on braking. An intermediate correction can therefore leave a higher
      // orbit than either rehearsal. Keep the conservative fuel estimate.
      const best = remaining(cost(flown) + reserve)
      const worst = remaining(most + reserve)
      if (onwardFuel.some((kg) => worst < kg && kg <= best))
        return result(legs, margin, end.time, 'fare', timing)
      const { periapsis, apoapsis } = conic(flown.end.ship, mu)
      const other = conic(fallback.end.ship, mu).apoapsis!
      const orbit = {
        periapsis,
        apoapsis: Math.max(apoapsis!, other),
        nearest: Math.min(apoapsis!, other),
      }
      return result(legs, margin, end.time, orbit, timing)
    }
    let route: RoutePlan
    if (path) route = path.plan
    else if (plan && !departed && current(situation, plan)) route = plan
    else {
      const found = yield* searchDeparture(free, targetId, total - reserve - allowance)
      if (!found.ok) {
        if (!found.needsFuel && attempt && 'shortfall' in attempt)
          return { ...attempt.shortfall, moonPass: true }
        return found
      }
      route = keep(free, found.plan)
    }
    // A planet pulls in a ship that drifts beside it, sooner and less neatly
    // than a conic about the star shows.
    const drifting = path !== null && route.excess < 0
    const contingency = drifting ? allowances.moons : allowance
    const spent = norm(route.deltaV)
    const { excess } = route
    const price = (margin: number) => {
      for (const kg of onwardFuel) {
        const budget = total - reserve - (spent + margin) - onwardSpeed(situation, kg)
        if (budget < 0) continue
        const end = captureEstimate(situation, targetId, excess, budget)
        if (end) return { kg, end, budget }
      }
      return null
    }
    const push = path?.push ?? 0
    const required = path ? requiredCorrections(situation, excess, push, contingency) : allowance
    const base = price(required)
    if (!base) {
      const minimum = spent + required + captureFloor(situation, targetId, excess)
      const failure = fuelStop(situation, 'This', minimum)
      // On a solar coast, a heavier ship may need a longer capture burn
      // and a different correction. Leave fresh departure searches final.
      return path && sourceOf(tree, ship.frameId).body.kind === 'star'
        ? { ...failure, solarCoast: true }
        : refuse(failure)
    }
    // A resumed path has already priced its next push from the actual state.
    const wanted = path ? push + contingency : Math.max(allowance, departureAllowance(free, route))
    const priced = wanted === required ? base : price(wanted)
    // If even the widest capture cannot cover all the corrections, show how
    // much will fit and warn before engagement. Never borrow steering fuel.
    const braking = priced?.end.deltaV ?? captureFloor(situation, targetId, excess)
    const margin = priced ? wanted : total - reserve - spent - braking
    const { departure } = route
    const arrival = path?.arrival ?? route.arrival
    const flight = arrival - departure
    // Leaving a moon for its planet, the ship is bound before it arrives.
    const home = sourceOf(tree, route.fromId).body.parentId === targetId
    const legs: QuoteLeg[] = [
      {
        label: (home ? 'Lower the orbit at ' : 'Capture at ') + name,
        deltaV: braking,
        time: arrival,
      },
    ]
    if (!path) {
      const label = leave(sourceOf(tree, route.fromId), name)
      legs.unshift({ label, deltaV: spent, time: departure })
    }
    const timing = path
      ? (drifting ? 'in up to ' : 'in ') + duration(flight)
      : duration(flight) + ' after departure'
    if (!priced) return result(legs, margin, arrival, 'capture', timing)
    // Check the quoted reserve first. As in flight, only try a lower
    // reserve if the finite burn cannot capture within that budget.
    if (path && !drifting && sourceOf(tree, ship.frameId).body.kind === 'star') {
      const tiers = onwardFuel
        .filter((kg) => kg <= priced.kg)
        .map((kg) => onwardSpeed(situation, kg))
      const kept = yield* canBrake(situation, target, priced.end.periapsis, excess, margin, tiers)
      if (kept === null) return result(legs, margin, arrival, 'capture', timing)
      if (kept !== tiers[0]) {
        legs[0] = { ...legs[0]!, deltaV: total - reserve - margin - kept }
        return result(legs, margin, arrival, 'fare', timing)
      }
    }
    // If corrections cost less than allowed, we may keep another fare
    // instead of bringing the far side down. Include any known push either way.
    const best = required === push ? base : price(push)
    if (best?.kg !== priced.kg) return result(legs, margin, arrival, 'fare', timing)
    const nearest = braking >= priced.budget - 1 ? best.end.apoapsis : undefined
    return result(legs, margin, arrival, { ...priced.end, nearest }, timing)
  }

  /** Coast to the departure and burn. */
  function* depart(situation: Situation): Generator<void, AutopilotLeg, void> {
    // The orbit to depart from only holds once the moon just left lets go.
    const free = letGo(situation)
    if (free && free.time > situation.time) {
      const label = 'Coast away from ' + leftBehind(situation)!.body.name
      return { kind: 'coast', label, until: free.time }
    }
    for (;;) {
      if (!plan || !current(situation, plan)) {
        if (left.searches-- <= 0) return stop('No usable departure for ' + name)
        const budget = available(situation) - reserve - allowanceOf(situation)
        const found = yield* searchDeparture(situation, targetId, budget)
        if (!found.ok) return stop(found.reason)
        keep(situation, found.plan)
      }
      let chosen = plan!
      if (until(situation, chosen) <= 2 * approach) {
        const refined = yield* refineDeparture(situation, chosen)
        const ready = refined !== null && until(situation, refined) <= 2 * approach
        // After an undisturbed coast the plan itself still holds. Never put it
        // off for a cheaper one, or the ship may drift into a chance encounter.
        const fits = current(situation, chosen, 1e-3)
        if (refined && (ready || !fits)) chosen = refined
        if ((!refined && !fits) || until(situation, chosen) < lead) {
          plan = null
          continue
        }
        keep(situation, chosen)
      }
      const label = leave(sourceOf(situation.tree, chosen.fromId), name)
      const leg = towards(situation, label, chosen.departure, chosen.deltaV)
      if (leg.kind === 'stop') {
        // From the orbit as it is now, the burn would sink too low.
        plan = null
        continue
      }
      departed = leg.kind === 'burn'
      cleared = false
      return leg
    }
  }

  function* arrive(situation: Situation, route: RoutePlan): Generator<void, AutopilotLeg, void> {
    if (left.approaches > 0 && brakingGoal === null) {
      const leg = yield* correction(situation, route)
      if (leg?.kind === 'burn') left.approaches--
      if (leg) return leg
    }
    // Recheck every fare from the actual approach, just as after a reload.
    // A conservative departure quote or an earlier coast may have allowed
    // for corrections the ship never needed.
    let leg: AutopilotLeg | undefined
    for (const kg of onwardFuel) {
      if (brakingGoal !== null && kg > brakingGoal) continue
      leg = yield* capture(situation, targetId, onwardSpeed(situation, kg) + correctionMargin)
      if (leg.kind !== 'stop' || kg === 0) {
        if (leg.kind === 'burn') brakingGoal = kg
        break
      }
    }
    if (!leg) return stop('Could not calculate arrival at ' + name)
    if (leg.kind === 'coast' && brakingGoal === null) {
      const wait = leg.until - situation.time
      return wait > glance ? { ...leg, until: leg.until - wait / 2 } : leg
    }
    if (leg.kind !== 'burn' || left.brakes-- > 0) return leg
    const target = sourceOf(situation.tree, targetId)
    return settledOrbit(situation, target)
      ? { kind: 'done', message: 'In orbit at ' + name }
      : stop('Could not settle into orbit at ' + name)
  }

  /** Coast on until the body just left no longer bends the path, so that the
   * first correction is worked out from a path that will hold. Once only. */
  function pullAway(situation: Situation, here: GravitySource): AutopilotLeg | null {
    const { ship, tree, time } = situation
    if (cleared || !plan) return null
    const from = plan.fromId === here.body.id ? leftBehind(situation) : sourceOf(tree, plan.fromId)
    if (!from) return null
    cleared = true
    if (from.body.parentId !== here.body.id) return null
    // Leave time to correct. A path that never comes down has no arrival.
    const latest = plan.arrival > time ? time + 0.4 * (plan.arrival - time) : Infinity
    const seconds = recede(ship, time, here, from, wake * from.soi, latest) ?? latest - time
    if (!(seconds > 60 && seconds < Infinity)) return null
    return { kind: 'coast', label: 'Coast away from ' + from.body.name, until: time + seconds }
  }

  function* next(situation: Situation): Generator<void, AutopilotLeg, void> {
    yield
    if (left.legs-- <= 0) return stop('Could not reach ' + name)
    const { ship, tree, time, terrain } = situation
    if (!departed) {
      const problem = refusal(situation)
      if (problem) return stop(problem)
      const target = sourceOf(tree, targetId)
      const free = ship.frameId === targetId ? null : letGo(situation)
      if (free?.ship.frameId === targetId) {
        const until = free.time + 60 + 1e-3 * (free.time - time)
        return { kind: 'coast', label: 'Fall back to ' + name, until }
      }
      // Keep a departure that still holds, whatever passes by on the way to it.
      const held = ship.frameId === targetId || (plan !== null && current(situation, plan))
      const path = held ? null : yield* takeUp(situation, target, allowanceOf(situation), resume)
      if (path && 'kind' in path) return path
      if (path && 'plan' in path) {
        plan = path.plan
        departed = true
      } else if (ship.frameId !== targetId) return yield* depart(situation)
    }
    const target = sourceOf(tree, targetId)
    const here = sourceOf(tree, ship.frameId)
    const floor = floorRadius(here.body, terrain)
    if (here === target) {
      departed = true
      plan ??= inbound(situation, target)
      return pullAway(situation, here) ?? (yield* arrive(situation, plan))
    }
    if (here.body.id === target.body.parentId) {
      const away = pullAway(situation, here)
      if (away) return away
      if (left.pushes > 0) {
        const leg = yield* correction(situation, plan!)
        if (leg?.kind === 'burn') left.pushes--
        if (leg) return leg
      }
      const until = Math.max(plan!.arrival, time) + 0.5 * (plan!.arrival - plan!.departure) + day
      const path = passage(ship, time, here, target, until)
      if (!path.entered) return stop('Missed ' + name)
      if (!clears(ship, here, path.time - time, floor))
        return stop(`The way to ${name} runs into ${here.body.name}`)
      // A change of primary ends the coast. Leave room for a slightly late one.
      const margin = 60 + 1e-3 * (path.time - time)
      return { kind: 'coast', label: 'Coast to ' + name, until: path.time + margin }
    }
    // Still around the body that we left, or passing another one on the way.
    const wait = wayOut(ship, here, floor)
    if (wait === null) {
      if (here.body.id !== plan!.fromId || climbTime(ship, here.body.mu, here.soi) !== null)
        return stop('No safe way on from ' + here.body.name)
      // The burn fell short. Start again from the orbit that it left us in.
      departed = false
      plan = null
      return yield* depart(situation)
    }
    const margin = 60 + 1e-3 * wait
    return {
      kind: 'coast',
      label: 'Coast away from ' + here.body.name,
      until: time + wait + margin,
    }
  }

  return { title: 'Fly to ' + name, quote, next }
}
