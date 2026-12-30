import { hasFlightGround } from '../planet/flightGround'
import {
  apsisSpeed,
  conic,
  kepler,
  nextApoapsis,
  nextPeriapsis,
  radial,
  type Conic,
} from '../physics/kepler'
import { across, add, cross, inner, norm, times, unit } from '../physics/vectors'
import { engineExhaust, thrust } from '../ship/burn'
import type {
  AutopilotLeg,
  AutopilotProgram,
  AutopilotRequest,
  Body,
  Borrowed,
  GravitySource,
  QuoteLeg,
  QuoteResult,
  Ship,
  Situation,
  State,
  Vec3,
} from '../core/contracts'
import { duration, reserve as steering } from './arrival'
import { brisk, ignitionOf, towards } from './legs'
import { createOrbital } from './orbital'
import {
  ceilingRadius,
  descentRadius,
  floorRadius,
  hazardRadius,
  parkingRadius,
  sourceOf,
} from './orbits'
import { createClimb } from './surfaceClimb'
import { createDescent, headway, reserve } from './surfaceDescent'
import { createGround } from './surfaceGround'
import { copyShip, rehearse } from './surfaceRehearsal'
import { accelerationOf, budget, climbCost } from './surfaceThrust'

/** Why a climb refuses a ship that is already in a settled orbit. */
const inOrbit = 'Already in orbit · use Change altitude'

export type SurfaceRequest = Extract<AutopilotRequest, { program: 'descend' | 'ascend' }>

/** Turn around before braking. Half a circle takes 16 s with a full tank. */
const align = 25
/** Time to fly the braking on paper once more, shortly before it begins. */
const rethink = 15
/** Legs spent on making a safe orbit exact. */
const patience = 13
/** Time in the hover that a descent has to leave fuel for. */
const visit = 60
/** Lower periapsis further only when that saves at least this much height. */
const surplus = 1500
/** Δv kept for turning and holding still when little fuel is left. */
const turning = 5
const { lead } = brisk

const whole = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 })
const count = (value: number) => whole.format(value)
const km = (value: number) => count(value / 1000)

type Terrain = NonNullable<Situation['terrain']>
type SurfaceState = Pick<Situation, 'tree' | 'ship' | 'terrain'>

interface Site {
  readonly source: GravitySource
  readonly body: Body
  readonly terrain: Terrain
}

/** The airless ground below, or why there is none. */
function siteOf({ tree, ship, terrain }: SurfaceState): Site | string {
  const source = sourceOf(tree, ship.frameId)
  const { body } = source
  if (ship.landed) return 'On the ground'
  if (!terrain || !(hasFlightGround(body) || body.id === 'earth')) return 'No solid ground here'
  if (body.atmosphere) return 'Airless worlds only'
  if (!hasFlightGround(body)) return 'No solid ground here'
  if (parkingRadius(source, terrain) === null) return 'No stable orbit here'
  if (accelerationOf(ship) < 1.8 * (body.mu / body.radius ** 2)) return 'Too heavy to hover here'
  return { source, body, terrain }
}

/** Null for a path straight up or down. */
function orbitOf(state: Borrowed<State>, mu: number) {
  return radial(state) ? null : conic(state, mu)
}

function spend(ship: Ship, level: number, deltaV: number) {
  const mass = (ship.dryMass + ship.fuel) * Math.exp(-deltaV / engineExhaust(level))
  ship.fuel = Math.max(0, mass - ship.dryMass)
  return ship
}

/** Least spare height over measured ground between two times on a coast. Each
 * point keeps `keep` plus a share of its speed. */
function* spare(
  { body, terrain }: Site,
  start: Borrowed<State>,
  epoch: number,
  from: number,
  to: number,
  keep: number,
): Generator<void, number, void> {
  const ground = createGround(body, terrain)
  const turn = Math.sqrt(body.mu / norm(start.position) ** 3)
  const steps = Math.min(4000, Math.max(8, Math.ceil(((to - from) * turn) / 0.004)))
  const relief = terrain.reliefBound(body)
  let least = Infinity
  for (let i = 0; i <= steps; i++) {
    if (i % 20 === 19) yield
    const time = from + ((to - from) * i) / steps
    const state = kepler(start, body.mu, time - epoch)
    const above = norm(state.position) - body.radius - keep - headway * norm(state.velocity)
    // Too high for any ground to matter.
    if (above - relief >= least) continue
    ground.read(state, time)
    least = Math.min(least, above - (ground.now.altitude - ground.now.clearance))
  }
  return least
}

/** Rough displacement in metres by the parent's tide over some seconds. */
function tide({ body }: Site, { tree }: Situation, seconds: number) {
  if (body.parentId === null || !body.orbit) return 0
  const { mu } = sourceOf(tree, body.parentId).body
  const pull = (2 * mu * body.radius) / body.orbit.periapsis ** 3
  return (pull * seconds * seconds) / 2
}

/** The pass that ends in the hover. */
interface Pass {
  /** Burn to place periapsis first, or null. */
  readonly node: { readonly time: number; readonly deltaV: Vec3 } | null
  /** Coasting state after that burn and its epoch. */
  readonly state: State
  readonly epoch: number
  readonly ignition: number
  readonly normal: Vec3
}

/** Whether a coast stays above the ground. It does above the highest ground. */
function* open(site: Site, start: State, epoch: number, until: number) {
  const { body, terrain } = site
  const orbit = orbitOf(start, body.mu)
  if (orbit && orbit.periapsis >= hazardRadius(body, terrain)) return true
  const keep = 0.02 * terrain.reliefBound(body)
  return (yield* spare(site, start, epoch, epoch, until, keep)) >= 0
}

/** What a descent remembers between its legs. Nothing may put off the braking
 * past the deadline, not even a tide that keeps moving periapsis ahead. */
const fresh = () => ({
  node: -Infinity,
  lowered: false,
  deadline: Infinity,
  /** The orbit has changed since the visit was last flown on paper. */
  moved: false,
})

/** Find the lowest periapsis that clears the measured ground under the braking
 * arc, and the time to start braking around it. */
function* approach(
  situation: Situation,
  site: Site,
  clearance: number,
  memory: ReturnType<typeof fresh>,
): Generator<void, Pass, void> {
  const { ship, time, level } = situation
  const { body, terrain } = site
  const { mu, radius } = body
  const here = { position: { ...ship.position }, velocity: { ...ship.velocity } }
  const orbit = orbitOf(ship, mu)
  const now: Pass = {
    node: null,
    state: here,
    epoch: time,
    ignition: time,
    normal: orbit?.normal ?? across({ x: 0.3, y: 0.5, z: 0.8 }, unit(ship.position)),
  }
  // Already on the way down for good.
  if (!orbit || orbit.period === null || orbit.periapsis < radius - terrain.reliefBound(body))
    return now
  const { period } = orbit
  const keep =
    clearance +
    0.1 * terrain.reliefBound(body) +
    // Short numerical stretches near the burn still move the far end.
    tide(site, situation, 1) * 160 * period
  const exhaust = engineExhaust(level)
  const speed = norm(kepler(ship, mu, -orbit.sincePeriapsis).velocity)
  const burn = (exhaust / (0.9 * accelerationOf(ship))) * -Math.expm1(-speed / exhaust)
  const measure = (state: State, epoch: number, periapsis: number) =>
    spare(site, state, epoch, Math.max(epoch, periapsis - period / 5), periapsis + burn, keep)

  const low = time + nextPeriapsis(orbit, burn / 2 + align / 2)!
  const room = yield* measure(here, time, low)
  const pass: Pass = { ...now, ignition: low - burn / 2 }
  const high = !memory.lowered && room > surplus
  // As soon as a burn can be handed over without a coast first.
  const soon = time + lead + 15
  // Leave a burn time to show its effect, and a trim enough room to have one.
  const due = low - soon > period / 20
  const rested = time - memory.node > 5 * lead
  const trim = due && rested && room < -0.3 * keep
  // Brake at once if the first pass runs into ground on the way there.
  const direct = memory.lowered || (yield* open(site, here, time, pass.ignition)) ? pass : now
  if (!high && !trim) {
    // Braking itself climbs over what is left in the way.
    const clear = room > -0.5 * keep - headway * speed
    return clear || (due && !rested) ? direct : now
  }

  // Half a turn ahead of the braking. Apoapsis is the cheap end of an ellipse.
  if (!(memory.node - time >= lead + 10)) {
    const uneven = high && orbit.apoapsis! - orbit.periapsis > 10_000
    memory.node = uneven ? time + nextApoapsis(orbit, 2 * lead)! : soon
  }
  const at = memory.node
  const before = kepler(ship, mu, at - time)
  const r = norm(before.position)
  const up = unit(before.position)
  const rise = inner(before.velocity, up)
  const flat = across(before.velocity, up)
  /** Same climb rate, with the horizontal speed that puts periapsis at q. */
  const reaching = (q: number): State => {
    const square = (rise * rise + 2 * mu * (1 / q - 1 / r)) / ((r * r) / (q * q) - 1)
    return {
      position: before.position,
      velocity: add(times(flat, Math.sqrt(square)), up, rise),
    }
  }
  const passage = (state: State) => at + nextPeriapsis(conic(state, mu), period / 40)!
  const reachable = (q: number) => q > 0.9 * radius && q < r - 1_000
  const fallback = high ? direct : now
  let q = Math.min(high ? floorRadius(body, terrain) : orbit.periapsis, r - 2_000)
  for (let round = 0; round < 2; round++) {
    if (!reachable(q)) return fallback
    const state = reaching(q)
    const extra = yield* measure(state, at, passage(state))
    q -= round ? Math.min(0, extra) : extra
  }
  if (!reachable(q)) return fallback
  const state = reaching(q)
  const ignition = passage(state) - burn / 2
  if (high && !((yield* open(site, here, time, at)) && (yield* open(site, state, at, ignition))))
    return fallback
  return {
    node: { time: at, deltaV: add(state.velocity, before.velocity, -1) },
    state,
    epoch: at,
    ignition,
    normal: orbit.normal,
  }
}

const refuse = (reason: string): QuoteResult => ({ ok: false, reason })

function total(legs: readonly QuoteLeg[]) {
  return legs.reduce((sum, leg) => sum + leg.deltaV, 0)
}

/** Check the same entry conditions before handover and while flying the descent. */
export function descentSite(
  situation: SurfaceState,
  clearance: number,
  begun = false,
): Site | string {
  if (!(clearance >= 20 && clearance <= 5000)) return 'Choose a height of 20 to 5,000 m'
  const site = siteOf(situation)
  if (typeof site === 'string') return site
  const { source, body, terrain } = site
  const orbit = orbitOf(situation.ship, body.mu)
  if (!orbit) return site
  const low = descentRadius(source, parkingRadius(source, terrain)!)
  if (orbit.apoapsis === null) return 'Enter orbit first'
  // A tide may lift it over the limit once the descent is under way.
  if (!begun && orbit.apoapsis > low)
    return `Lower the orbit first · below ${km(low - body.radius)} km`
  return site
}

/** The quote's quick Δv check before rehearsing the braking and climb. */
function minimumVisit({ body, source, terrain }: Site, start: Borrowed<State>, full: number) {
  const { mu, radius } = body
  const fall = Math.max(0, 2 * mu * (1 / radius - 1 / norm(start.position)))
  const brake = Math.sqrt(norm(start.velocity) ** 2 + fall)
  const hover = visit * (mu / radius ** 2)
  const climb = climbCost(mu, radius, parkingRadius(source, terrain)!, 0, 0, full)
  return brake + hover + climb
}

/** Quick refusal before handover. Only a bound path clear of all terrain
 * can wait for the rest of the quote before starting the descent. */
export function descentProblem(situation: SurfaceState, clearance: number) {
  const site = descentSite(situation, clearance)
  if (typeof site === 'string') return site
  const { ship } = situation
  // Coasting conserves the predicted speed at the surface. Lowering periapsis
  // can reduce it by at most the Δv spent. Give the climb the best possible
  // acceleration (dry mass) so this check stays on the optimistic side.
  if (ship.deltaV < minimumVisit(site, ship, thrust / ship.dryMass))
    return 'Not enough fuel to hover and return'
  const orbit = orbitOf(ship, site.body.mu)
  return { canWait: !!orbit && orbit.periapsis > hazardRadius(site.body, site.terrain) }
}

function createHover(clearance: number): AutopilotProgram {
  const memory = fresh()
  let begun = false
  let descent: ReturnType<typeof createDescent> | null = null
  let home: ReturnType<typeof createAscent> | null = null
  let plane: Vec3 | null = null
  /** Why there was no visit, once the ship is on its way back without one. */
  let missed = ''

  function climbFrom(site: Site, ship: Borrowed<Ship>, normal: Vec3) {
    const { position: p, velocity: v } = ship
    const goal = parkingRadius(site.source, site.terrain)!
    const forward = inner(v, cross(normal, unit(p)))
    const rise = inner(v, unit(p))
    return reserve * climbCost(site.body.mu, norm(p), goal, rise, forward, accelerationOf(ship))
  }

  function descentTo({ source, body, terrain }: Site, normal: Vec3, ignition: number) {
    const parking = parkingRadius(source, terrain)!
    return createDescent(body, terrain, clearance, parking, normal, ignition)
  }

  /** Fly the braking on paper down to the hover. Null when there is no safe way. */
  function* attempt(
    site: Site,
    start: Ship,
    from: number,
    level: number,
    normal: Vec3,
    ignition: number,
  ) {
    const flight = descentTo(site, normal, ignition)
    const { mu } = site.body
    const settled = () => flight.stats.settled > 0
    const landing = yield* rehearse(flight, start, from, mu, level, settled)
    if (!landing || landing.lowest < 0.5 * Math.min(clearance, landing.first)) return null
    return { landing, settled: settled() }
  }

  /** Why the visit is no longer worth braking for. */
  function* doubt(situation: Situation, site: Site, normal: Vec3, ignition: number) {
    const { ship, time, level } = situation
    const { mu, radius } = site.body
    const from = Math.max(time, ignition - align)
    const start = copyShip(ship, kepler(ship, mu, from - time))
    const visited = yield* attempt(site, start, from, level, normal, ignition)
    if (!visited) return 'No safe approach'
    const { landing, settled } = visited
    const left = spend(landing.ship, level, ((visit / 2) * mu) / radius ** 2)
    const enough = settled && budget(left, level) >= climbFrom(site, left, normal)
    return enough ? '' : 'Too little Δv left to hover'
  }

  /** Go back to an orbit at least this high, measured from the centre. */
  function climbTo({ source, body, terrain }: Site, radius: number) {
    const goal = Math.max(floorRadius(body, terrain), Math.min(ceilingRadius(source), radius))
    return createAscent(goal - body.radius, plane)
  }

  function* goHome(
    home: AutopilotProgram,
    situation: Situation,
  ): Generator<void, AutopilotLeg, void> {
    const leg = yield* home.next(situation)
    const done = leg.kind === 'done' ? leg.message : ''
    const still = leg.kind === 'stop' && leg.reason === inOrbit
    if (!done && !still) return leg
    if (missed) return { kind: 'stop', reason: `${missed} · ${done || 'Still in orbit'}` }
    return { kind: 'done', message: done || 'Fuel reserve · still in orbit' }
  }

  return {
    title: `Hover at ${count(clearance)} m`,
    *quote(situation) {
      const site = descentSite(situation, clearance, begun)
      if (typeof site === 'string') return refuse(site)
      const { ship, time, level } = situation
      const { mu, radius } = site.body
      const gravity = mu / radius ** 2
      const have = budget(ship, level)
      const short = (need: number) =>
        refuse(`Needs Δv ${count(need)} m/s to hover and return · ${count(have)} m/s left`)
      const pass = yield* approach(situation, site, clearance, fresh())
      const { node, epoch, state, ignition, normal } = pass
      const lower = node ? norm(node.deltaV) : 0
      const from = Math.max(epoch, ignition - align)
      const start = spend(copyShip(ship, kepler(state, mu, from - epoch)), level, lower)

      const hover = visit * gravity
      const least = lower + minimumVisit(site, start, accelerationOf(start))
      if (have < least) return short(1.05 * least)

      const before = budget(start, level)
      const visited = yield* attempt(site, start, from, level, normal, ignition)
      if (!visited) return refuse('No safe approach from here')
      const { landing } = visited
      // The rehearsal itself ran into the reserve: more than the tank holds.
      if (!visited.settled)
        return refuse(`Needs more Δv than the ${count(have)} m/s left to hover and return`)
      const brake = before - budget(landing.ship, level)
      spend(landing.ship, level, hover)
      const climb = climbFrom(site, landing.ship, normal)
      // Left alone it hovers on until only the climb is covered.
      const stay = visit + Math.max(0, budget(landing.ship, level) - climb) / gravity
      const legs: QuoteLeg[] = [
        ...(node ? [{ label: 'Lower periapsis', deltaV: lower, time: node.time }] : []),
        { label: 'Brake to a hover', deltaV: brake, time: Math.max(ignition, time) },
        { label: 'Hover · each minute', deltaV: hover, time: landing.time },
        { label: 'Reserve for the climb', deltaV: climb, time: landing.time + stay },
      ]
      const deltaV = total(legs)
      if (deltaV > have) return short(deltaV)
      return {
        ok: true,
        quote: {
          deltaV,
          arrival: landing.time,
          legs,
          summary:
            `Hover ${count(clearance)} m above the ground for about ${duration(stay)} · ` +
            'then only fuel for the climb back is left',
        },
      }
    },

    *next(situation) {
      if (descent?.outcome === 'done' && !home) {
        const site = siteOf(situation)
        if (typeof site === 'string') return { kind: 'stop', reason: site }
        if (!descent.stats.settled) missed = 'Hover not reached'
        // The reserve can run out still high above the parking orbit.
        const above = norm(situation.ship.position) + 5_000
        home = climbTo(site, Math.max(parkingRadius(site.source, site.terrain)!, above))
      }
      if (home) return yield* goHome(home, situation)
      const site = descentSite(situation, clearance, begun)
      if (typeof site === 'string') return { kind: 'stop', reason: site }
      begun = true
      const { time, ship } = situation
      const pass = yield* approach(situation, site, clearance, memory)
      plane = pass.normal
      if (pass.node) {
        const label = memory.lowered ? 'Trim periapsis' : 'Lower periapsis'
        // The way down is measured over the ground, not over the highest peak.
        const leg = towards(situation, label, pass.node.time, pass.node.deltaV, brisk, 0)
        memory.moved = true
        if (leg.kind === 'burn' && !memory.lowered) {
          memory.lowered = true
          memory.deadline = pass.ignition + 600
        }
        return leg
      }
      if (memory.deadline === Infinity) memory.deadline = pass.ignition + 600
      const ignition = Math.min(pass.ignition, memory.deadline)
      const wait = ignition - align - time
      // At low warp the parent's tide moves periapsis. Look again on the way.
      const stretch = Math.max(600, Math.sqrt(1_000 / tide(site, situation, 1)))
      const label = 'Coast to braking'
      if (wait > 1.5 * stretch) {
        memory.moved = true
        return { kind: 'coast', label, until: time + stretch }
      }
      // Trims cost fuel, and the approach is no longer the one that was quoted.
      if (memory.moved && wait > rethink + 5)
        return { kind: 'coast', label, until: time + wait - rethink }
      if (memory.moved) {
        missed = yield* doubt(situation, site, pass.normal, ignition)
        if (missed) {
          home = climbTo(site, orbitOf(ship, site.body.mu)?.apoapsis ?? 0)
          return yield* goHome(home, situation)
        }
        memory.moved = false
      }
      if (wait > 5) return { kind: 'coast', label, until: time + wait }
      descent = descentTo(site, pass.normal, ignition)
      return { kind: 'steer', label: 'Descent', steering: descent }
    },
  }
}

function createAscent(altitude: number, plane: Vec3 | null = null): AutopilotProgram {
  let begun = false
  let climbs = 0
  let burns = 0
  let turns = 0
  let exact: AutopilotProgram | null = null
  /** When the burn that the ship coasts to is due. */
  let due = Infinity
  /** There was not enough fuel for the goal. Any orbit clear of the ground will do. */
  let short = false

  /** Lowest periapsis that counts as a finished orbit. */
  function lowest({ body, terrain }: Site, share = 0.9) {
    return short
      ? hazardRadius(body, terrain)
      : body.radius + share * (floorRadius(body, terrain) - body.radius)
  }

  /** The burn at the coming apoapsis that ends in a safe orbit, when the way
   * there is clear. A first climb is worth it for anything below the goal.
   * With less Δv to spend than that takes, it lifts periapsis as far as it can. */
  function* round(situation: Situation, site: Site, climbed: boolean, spendable = Infinity) {
    const { ship, time } = situation
    const { body, terrain } = site
    const { mu, radius } = body
    const goal = radius + altitude
    const orbit = orbitOf(ship, mu)
    if (!orbit || orbit.apoapsis === null) return null
    const least = climbed ? lowest(site) : radius + 0.97 * altitude
    if (orbit.apoapsis < least) return null
    if (orbit.sincePeriapsis < 0 && orbit.periapsis < radius) return null
    const burnAt = (at: number) => {
      const { position: p, velocity: v } = kepler(ship, mu, at - time)
      const r = norm(p)
      const up = unit(p)
      const flat = across(v, up)
      // From well above the goal, come down to it on the other side.
      const wanted = apsisSpeed(mu, r, r > goal + slack ? goal : r)
      const most = inner(v, flat) + Math.sqrt(Math.max(0, spendable ** 2 - inner(v, up) ** 2))
      const after = { position: p, velocity: times(flat, Math.min(wanted, most)) }
      const deltaV = add(after.velocity, v, -1)
      const notice = ignitionOf(situation, at, norm(deltaV)).ignition - time - lead - 5
      return { time: at, deltaV, r, notice, after, short: most < wanted }
    }
    // Tides turn a nearly round orbit, and the top may just have gone by. Do
    // not wait another turn for it. Soon after it will do as well.
    const top = time + nextApoapsis(orbit)!
    let burn = burnAt(top - due > 0.5 * orbit.period! ? Math.max(time, due) : top)
    if (burn.notice < 0) burn = burnAt(burn.time - burn.notice + 1)
    if (burn.notice < 0 || burn.r < least) return null
    const keep = 0.02 * terrain.reliefBound(body)
    return (yield* spare(site, ship, time, time, burn.time, keep)) < 0 ? null : burn
  }

  function settled({ ship }: Situation, site: Site, share?: number) {
    const orbit = orbitOf(ship, site.body.mu)
    return orbit?.apoapsis &&
      orbit.periapsis >= lowest(site, share) &&
      orbit.apoapsis <= 2 * ceilingRadius(site.source)
      ? orbit
      : null
  }

  /** Height differences that a low orbit shows by itself within a few turns. */
  const slack = Math.min(0.05 * altitude, 10_000) + 1_000
  const arrived = ({ periapsis, apoapsis }: Conic, { body }: Site) =>
    periapsis > body.radius + altitude - slack && apoapsis! < body.radius + altitude + slack
  const ends = ({ periapsis, apoapsis }: Conic, { body }: Site) =>
    `${km(periapsis - body.radius)} × ${km(apoapsis! - body.radius)} km`
  const adjust = () => createOrbital({ program: 'altitude', altitude }, [])

  function check(situation: Situation): Site | string {
    const site = siteOf(situation)
    if (typeof site === 'string') return site
    const { source, body, terrain } = site
    const goal = body.radius + altitude
    const floor = floorRadius(body, terrain)
    const ceiling = ceilingRadius(source)
    if (!(goal >= floor && goal <= ceiling))
      return `Choose an altitude of ${km(floor - body.radius)} to ${km(ceiling - body.radius)} km`
    if (!begun && settled(situation, site, 1)) return inOrbit
    const { ship } = situation
    if (orbitOf(ship, body.mu)?.apoapsis === null) return 'Enter orbit first'
    if (!begun && norm(ship.position) > goal)
      return `Choose an altitude above ${km(norm(ship.position) - body.radius)} km`
    return site
  }

  function steer({ body, terrain }: Site) {
    return createClimb(body, terrain, body.radius + altitude, plane)
  }

  return {
    title: `Climb to ${km(altitude)} km`,
    *quote(situation) {
      const site = check(situation)
      if (typeof site === 'string') return refuse(site)
      const { level } = situation
      const { mu } = site.body
      const have = budget(situation.ship, level)
      const legs: QuoteLeg[] = []
      let then = situation
      let orbit = settled(then, site)
      // The same decisions as in flight, from the states they should lead to.
      for (let climbed = false; !orbit; orbit = settled(then, site)) {
        const burn = yield* round(then, site, climbed)
        if (legs.length > 2 || (climbed && !burn)) return refuse('No safe climb from here')
        if (burn) {
          const { time, deltaV } = burn
          const { position, velocity } = kepler(then.ship, mu, time - then.time)
          const ship = copyShip(then.ship, { position, velocity: add(velocity, deltaV) })
          legs.push({ label: 'Circularize', deltaV: norm(deltaV), time })
          then = { ...then, time, ship: spend(ship, level, norm(deltaV)) }
          continue
        }
        climbed = true
        const ship = copyShip(then.ship)
        const run = yield* rehearse(steer(site), ship, then.time, mu, level, () => false)
        if (!run) return refuse('No safe climb from here')
        if (!(ship.fuel > 0)) return refuse('Not enough fuel to reach orbit')
        legs.push({ label: 'Climb', deltaV: have - budget(ship, level), time: then.time })
        then = { ...then, time: run.time, ship }
      }
      let arrival = then.time
      let summary = `Orbit at ${ends(orbit, site)}`
      if (arrived(orbit, site)) {
        if (!legs.length) return refuse(inOrbit)
        summary = `Circular orbit at ${km(altitude)} km`
      } else {
        const rest = yield* adjust().quote(then)
        if (rest.ok) {
          legs.push(...rest.quote.legs)
          ;({ arrival, summary } = rest.quote)
        } else if (!legs.length) return rest
      }
      legs.push({ label: 'Steering reserve', deltaV: steering, time: null })
      const deltaV = total(legs)
      if (deltaV > have)
        return refuse(`Needs Δv ${count(deltaV)} m/s to reach orbit · ${count(have)} m/s left`)
      return { ok: true, quote: { deltaV, arrival, legs, summary } }
    },

    *next(situation): Generator<void, AutopilotLeg, void> {
      const site = check(situation)
      if (typeof site === 'string') return { kind: 'stop', reason: site }
      begun = true
      const orbit = settled(situation, site)
      // An orbit that the tides spoiled once will not hold any better later.
      if (!orbit && exact) turns = patience
      if (orbit) {
        const done = { kind: 'done', message: 'In orbit · ' + ends(orbit, site) } as const
        const idle = !exact && !climbs && !burns
        if (!exact && arrived(orbit, site)) return idle ? { kind: 'stop', reason: inOrbit } : done
        // The orbit is safe, so give up on precision that the tides undo.
        if (turns++ >= patience) return done
        exact ??= adjust()
        const leg = yield* exact.next(situation)
        if (idle && leg.kind === 'stop') return leg
        return leg.kind === 'done' || leg.kind === 'stop' ? done : leg
      }
      if (climbs > 2 || burns > 3) return { kind: 'stop', reason: 'Orbit not reached' }
      const spendable = Math.max(0, budget(situation.ship, situation.level) - turning)
      const burn = yield* round(situation, site, climbs > 0, spendable)
      if (burn) {
        short ||= burn.short
        if (short && conic(burn.after, site.body.mu).periapsis < lowest(site))
          return { kind: 'stop', reason: 'Not enough fuel to reach orbit' }
        const label = short ? 'Raise periapsis' : 'Circularize'
        const leg = towards(situation, label, burn.time, burn.deltaV, brisk)
        if (leg.kind === 'burn') burns++
        due = leg.kind === 'coast' ? burn.time : Infinity
        return leg
      }
      climbs++
      due = Infinity
      return { kind: 'steer', label: 'Climb to orbit', steering: steer(site) }
    },
  }
}

export function createSurface(request: SurfaceRequest): AutopilotProgram {
  return request.program === 'descend'
    ? createHover(request.clearance)
    : createAscent(request.altitude)
}
