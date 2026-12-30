import type {
  AutopilotLeg,
  GravitySource,
  Situation,
  TransferShortfall,
  Vec3,
} from '../core/contracts'
import { apsisSpeed, conic, kepler, nextApoapsis, nextPeriapsis } from '../physics/kepler'
import { add, cross, inner, norm, times, unit, vec } from '../physics/vectors'
import { aim, lowest, passage, surplus } from './arrivalPath'
import { flyBurn } from './finiteBurn'
import { approach, engineOf, ignitionOf, lead, towards } from './legs'
import { farSide, floorRadius, parkingRadius, sourceOf } from './orbits'
import type { RoutePlan } from './route'

/** Delta-v that an arrival leaves in the tank for the pilot. */
export const reserve = 25
/** Orbits this close to a circle are left alone. */
const round = 0.01

const whole = new Intl.NumberFormat('en', { maximumFractionDigits: 0 })
/** Keep the cause of a stop through the transfer quote's rehearsal. */
export type ArrivalStop = Extract<AutopilotLeg, { kind: 'stop' }> &
  TransferShortfall & {
    /** Cost over budget, or null if an attempted capture had no usable price.
     * The quote still has to check the heavier ship on this pass. */
    readonly brakingShortfall?: number | null
  }
export const stop = (reason: string): ArrivalStop => ({ kind: 'stop', reason })

/** Delta-v left in the tank. */
export function available(situation: Situation) {
  const { mass, exhaust } = engineOf(situation)
  return exhaust * Math.log(mass / situation.ship.dryMass)
}

/** Both numbers of a refusal, e.g. "needs 812 m/s · 540 m/s left". */
export function fuelStop(situation: Situation, action: string, deltaV: number): ArrivalStop {
  const have = available(situation)
  const left = whole.format(Math.floor(have)) + ' m/s left'
  const shortfallDeltaV = deltaV + reserve - have
  // A lower bound under what the tank holds would contradict the refusal.
  const reason =
    shortfallDeltaV > 0
      ? `${action} needs ${whole.format(Math.ceil(deltaV + reserve))} m/s · ${left}`
      : action + ' needs more than the ' + left
  return { kind: 'stop', reason, needsFuel: true, ...(shortfallDeltaV > 0 && { shortfallDeltaV }) }
}

/** Altitudes in km, as in "104 km" or "104 × 33,012 km". With a nearest far
 * side that is clearly lower, "104 × 28,400–33,012 km". */
export function orbitSize(radius: number, periapsis: number, apoapsis: number, nearest = apoapsis) {
  const km = (r: number) => whole.format((r - radius) / 1000)
  const low = km(periapsis)
  if (nearest < 0.98 * apoapsis) return `${low} × ${km(nearest)}–${km(apoapsis)} km`
  const high = km(apoapsis)
  return (low === high ? low : low + ' × ' + high) + ' km'
}

/** A time span in words, as in "25 min" or "130 days". */
export function duration(seconds: number) {
  const day = 86_400
  if (seconds < 7200) return Math.max(1, Math.round(seconds / 60)) + ' min'
  if (seconds < 2 * day) return Math.round(seconds / 3600) + ' h'
  if (seconds < 730 * day) return Math.round(seconds / day) + ' days'
  return (seconds / day / 365.25).toFixed(1) + ' years'
}

interface Place {
  readonly source: GravitySource
  readonly name: string
  readonly mu: number
  readonly parking: number
  readonly floor: number
  readonly ceiling: number
}

function place({ tree, terrain }: Situation, id: string): Place | null {
  const source = sourceOf(tree, id)
  const parking = parkingRadius(source, terrain)
  if (parking === null) return null
  const { body } = source
  const floor = floorRadius(body, terrain)
  const ceiling = Math.max(parking, farSide(tree, source))
  return { source, name: body.name, mu: body.mu, parking, floor, ceiling }
}

export interface Correction {
  /** Centre of the burn. */
  readonly time: number
  readonly deltaV: Vec3
  readonly cost: number
}

/** Cheapest push at a given time that leads to the parking radius. */
function* push(
  situation: Situation,
  target: Place,
  time: number,
  until: number,
): Generator<void, Correction | null, void> {
  const { ship, tree, time: now } = situation
  const { source, mu, parking } = target
  const here = sourceOf(tree, ship.frameId)
  const engine = engineOf(situation)
  const inside = here === source
  const after = (deltaV: Vec3) => {
    const end = flyBurn(ship, now, here.body.mu, time, deltaV, engine)
    return inside ? { ...end, entered: true } : passage(end.state, end.time, here, source, until)
  }
  const reach = (deltaV: Vec3) => after(deltaV).state
  // Shift the miss by a small part of the target for each derivative.
  const start = reach({ x: 0, y: 0, z: 0 })
  const step = inside
    ? (1e-3 * parking * norm(start.velocity)) / norm(start.position)
    : (1e-3 * source.soi) / Math.max(1, until - time)
  const deltaV = yield* aim(reach, mu, parking, source.body.pole, step)
  // The line of flight may only lead there backwards.
  return deltaV && after(deltaV).entered ? { time, deltaV, cost: norm(deltaV) } : null
}

/** Whether the ship can still turn for a burn centred on this time. */
function inTime(situation: Situation, time: number, deltaV: number) {
  return !(deltaV > 0) || ignitionOf(situation, time, deltaV).ignition - situation.time >= lead + 1
}

/** The same push as soon as the ship can turn for it. */
function* pushNow(situation: Situation, target: Place, until: number) {
  let time = situation.time + approach + 30
  for (let i = 0; ; i++) {
    const found = yield* push(situation, target, time, until)
    if (!found || i === 3 || !(found.cost > 0)) return found
    const wait = ignitionOf(situation, time, found.cost).ignition - situation.time
    if (wait >= lead + 10) return found
    time += approach - wait
  }
}

/** The push that the present path needs, null when it needs none, or the reason
 * why none can help. */
export function* findCorrection(
  situation: Situation,
  plan: RoutePlan,
): Generator<void, Correction | ArrivalStop | null, void> {
  const { ship, tree, time } = situation
  const target = place(situation, plan.targetId)
  yield
  if (!target) return stop('No stable orbit at ' + sourceOf(tree, plan.targetId).body.name)
  if (ship.frameId === plan.targetId) return yield* adjust(situation, target, plan)
  const { source, mu, parking, floor } = target
  // Leaving another body. A push there is better made once clear of it.
  if (ship.frameId !== source.body.parentId) return null
  const parent = sourceOf(tree, ship.frameId)
  const flight = plan.arrival - plan.departure
  const until = Math.max(plan.arrival, time) + 0.3 * Math.max(flight, 0) + 3600
  const path = passage(ship, time, parent, source, until)
  const low = lowest(path.state, mu)
  const safe = path.entered && low >= floor
  yield
  if (safe && Math.abs(low - parking) <= 0.04 * parking) return null

  // A fixed set of times, so that a coast towards one finds it again.
  // Early pushes are cheapest, but not while deep in the parent's well.
  const { radius } = parent.body
  const clear = Math.min(10 * radius, 0.25 * source.body.orbit!.periapsis)
  const end = path.entered ? Math.min(path.time, plan.arrival) : plan.arrival
  const choices: Correction[] = []
  for (const part of [0.03, 0.08, 0.14, 0.25, 0.4, 0.55, 0.7, 0.85]) {
    const at = plan.departure + part * flight
    if (at < time + lead || at > end - 0.05 * flight) continue
    if (norm(kepler(ship, parent.body.mu, at - time).position) < clear) continue
    const found = yield* push(situation, target, at, until)
    if (found && inTime(situation, at, found.cost)) choices.push(found)
    if (choices.length === 4) break
  }
  if (!choices.length) {
    // Nearly there. The push just inside the sphere of influence will do.
    if (path.entered && path.time - time < 0.1 * flight) return null
    const found = yield* pushNow(situation, target, until)
    if (found) choices.push(found)
  }
  const least = Math.min(...choices.map(({ cost }) => cost))
  const best = choices.find(({ cost }) => cost <= 1.2 * least + 1)
  if (!best) return safe ? null : stop('No way back to ' + target.name + ' from here')
  if (safe && best.cost < 0.3) return null
  if (best.cost <= available(situation) - reserve) return best
  return safe ? null : fuelStop(situation, 'Correcting course to ' + target.name, best.cost)
}

/** Correct the path towards periapsis at the target's parking radius. Null when
 * the present path is already good enough. Works outside the target's sphere of
 * influence (any frame on the way) and just inside it. */
export function* correction(
  situation: Situation,
  plan: RoutePlan,
): Generator<void, AutopilotLeg | null, void> {
  const found = yield* findCorrection(situation, plan)
  if (found === null) return null
  if ('kind' in found) return found
  const { ship, tree } = situation
  const inside = ship.frameId === plan.targetId
  const label = inside ? 'Set the approach to ' : 'Correct course to '
  const { name } = sourceOf(tree, plan.targetId).body
  return towards(situation, label + name, found.time, found.deltaV)
}

/** Inside the target's sphere of influence and still inbound. */
function* adjust(
  situation: Situation,
  target: Place,
  plan: RoutePlan | null = null,
): Generator<void, Correction | ArrivalStop | null, void> {
  const { ship, time } = situation
  const { name, mu, parking, floor, ceiling } = target
  const low = lowest(ship, mu)
  const safe = low >= floor
  const free = surplus(ship, mu)
  // Capture itself tidies up an orbit that is already closed. Not the long way
  // down from a moon, which is closed from the start and cheap to aim early.
  const down = plan?.hop === 'parent' && plan.fromId !== plan.targetId
  // On the way up, only an orbit that comes back down can still be aimed.
  const rising = inner(ship.position, ship.velocity) >= 0
  if (rising && !(down && free < 0)) return null
  const closed = !down && free < 0 && (-2 * mu) / free - low <= 1.02 * ceiling
  if (safe && (closed || Math.abs(low - parking) <= 0.004 * parking)) return null
  const found = yield* pushNow(situation, target, time)
  if (!found || (!rising && found.time - time >= fallTime(ship, mu, floor)))
    return safe ? null : stop('Too late to climb clear of ' + name)
  const budget = available(situation) - reserve
  // Passing above every orbit that holds is no better than passing too low.
  if (safe && low <= ceiling) {
    // Never spend the capture on a tidier approach to it.
    const arrival = Math.sqrt(free + (2 * mu) / parking)
    const end = settle(mu, parking, arrival, ceiling, budget - found.cost, 0)
    if (!end) return null
    // Worth what moving a circle by the same height would cost later. With fuel
    // left for the whole capture, a few times that to end up as quoted. Pushing
    // is cheap far out and ruinous near periapsis, so a late miss stays.
    const worth = (0.5 * Math.sqrt(mu / parking) * Math.abs(low - parking)) / parking
    const most = end.apoapsis > parking ? worth : 4 * worth
    if (found.cost < 0.1 || found.cost > most) return null
  }
  if (found.cost <= budget) return found
  return safe ? null : fuelStop(situation, 'Clearing ' + name, found.cost)
}

/** Seconds until an inbound path drops through a radius, or reaches periapsis. */
function fallTime(state: Situation['ship'], mu: number, radius: number) {
  let time = 0
  let { position, velocity }: { position: Readonly<Vec3>; velocity: Readonly<Vec3> } = state
  for (let i = 0; i < 400; i++) {
    const r = norm(position)
    if (r <= radius || inner(position, velocity) >= 0) return time
    time += Math.max(1, (0.1 * (r - radius)) / norm(velocity))
    ;({ position, velocity } = kepler(state, mu, time))
  }
  return time
}

/** What a braking budget buys at periapsis: a circle, else the lowest ellipse
 * under the ceiling. `loss` is the extra part that a long burn costs. */
function settle(
  mu: number,
  r: number,
  arrival: number,
  ceiling: number,
  budget: number,
  loss: number,
): { deltaV: number; apoapsis: number } | null {
  if (r > ceiling) return null
  const circular = (arrival - Math.sqrt(mu / r)) * (1 + loss)
  if (circular <= budget) return { deltaV: circular, apoapsis: r }
  const left = arrival - budget / (1 + loss)
  const energy = (left * left) / 2 - mu / r
  const apoapsis = energy < 0 ? -mu / energy - r : Infinity
  return apoapsis <= ceiling ? { deltaV: budget, apoapsis } : null
}

/** Part of a fixed-direction burn wasted while the path turns under it. */
function turnLoss(situation: Situation, deltaV: number, rate: number) {
  const { duration } = ignitionOf(situation, 0, Math.max(1, deltaV))
  return (duration * rate) ** 2 / 24
}

/** Speed at a radius. The excess counts as negative on a bound path. */
const speedAt = (mu: number, r: number, excess: number) =>
  Math.sqrt(Math.max(0, excess * Math.abs(excess) + (2 * mu) / r))

/** Cheapest acceptable capture within a budget, or null. */
export function captureEstimate(
  situation: Situation,
  targetId: string,
  excess: number,
  budget: number,
): { deltaV: number; apoapsis: number; periapsis: number } | null {
  const target = place(situation, targetId)
  if (!target) return null
  const { mu, parking, ceiling } = target
  const arrival = speedAt(mu, parking, excess)
  const least = Math.max(0, Math.min(budget, arrival - Math.sqrt(mu / parking)))
  const loss = turnLoss(situation, least, arrival / parking)
  const found = settle(mu, parking, arrival, ceiling, budget, loss)
  return found && { ...found, periapsis: parking }
}

/** Least delta-v that stays at the target at all, for an honest refusal. */
export function captureFloor(situation: Situation, targetId: string, excess: number) {
  const target = place(situation, targetId)
  if (!target) return Infinity
  const { mu, parking, ceiling } = target
  const arrival = speedAt(mu, parking, excess)
  const least = Math.max(0, arrival - apsisSpeed(mu, parking, ceiling))
  return least * (1 + turnLoss(situation, least, arrival / parking))
}

/** A long braking burn can cost more than turnLoss predicts. Return the
 * first onward reserve (m/s) the nominal capture can keep, or null if
 * even spending it all fails. */
export function* canBrake(
  situation: Situation,
  { body, soi }: GravitySource,
  periapsis: number,
  excess: number,
  corrections: number,
  reserves: readonly number[],
) {
  // At sphere entry, energy fixes the speed and angular momentum fixes
  // its transverse component. The plane is immaterial to a two-body burn.
  const across = (periapsis * speedAt(body.mu, periapsis, excess)) / soi
  const inward = Math.sqrt(speedAt(body.mu, soi, excess) ** 2 - across ** 2)
  const { mass, exhaust } = engineOf(situation)
  const ship = {
    ...situation.ship,
    frameId: body.id,
    position: vec(soi),
    velocity: vec(-inward, across),
    fuel: mass * Math.exp(-corrections / exhaust) - situation.ship.dryMass,
  }
  // Keep the reserve aboard. With no spending limit the solver can use
  // it to lower the far side even when a wider orbit would save a fare.
  const entry = { ...situation, ship }
  for (const leave of reserves) {
    const leg = yield* capture(entry, body.id, leave)
    if (leg.kind !== 'stop') return leave
  }
  return null
}

/** Climb clear of the target before braking there. */
function* swerve(situation: Situation, target: Place) {
  const found = yield* adjust(situation, target)
  if (!found || 'kind' in found) return found
  return towards(situation, 'Climb clear of ' + target.name, found.time, found.deltaV)
}

type Pair = readonly [number, number]

/** Newton's method in the two axes of an orbital plane, in m/s. Pauses after
 * every trial burn, which shapeBurn() cannot. */
function* solve(guess: Pair, error: (x: number, y: number) => Pair) {
  let [x, y] = guess
  const h = 0.05
  for (let i = 0; i < 16; i++) {
    const [a, b] = error(x, y)
    yield
    if (Math.hypot(a, b) < 1e-3) return [x, y] as const
    const [ax, bx] = error(x + h, y)
    yield
    const [ay, by] = error(x, y + h)
    yield
    const det = (ax - a) * (by - b) - (ay - a) * (bx - b)
    const dx = (h * (b * (ay - a) - a * (by - b))) / det
    const dy = (h * (a * (bx - b) - b * (ax - a))) / det
    const scale = Math.min(1, (0.3 * Math.max(Math.hypot(x, y), 50)) / Math.hypot(dx, dy))
    x += scale * dx
    y += scale * dy
    if (!Number.isFinite(x + y)) return null
  }
  return null
}

/** Inside the target's sphere of influence. Brake into orbit, then tidy it up. */
export function* capture(
  situation: Situation,
  targetId: string,
  // A transfer can settle for a wider orbit to keep propellant for the
  // next leg. This is additional to the steering allowance, in m/s.
  leave = 0,
): Generator<void, AutopilotLeg, void> {
  const { ship, tree, time } = situation
  const target = place(situation, targetId)
  yield
  if (!target) return stop('No stable orbit at ' + sourceOf(tree, targetId).body.name)
  const { source, name, mu, parking, floor, ceiling } = target
  if (ship.frameId !== targetId) return stop('Not at ' + name + ' yet')
  // Straight at the centre there is no orbit to speak of, only a miss to make.
  const momentum = norm(cross(ship.position, ship.velocity))
  if (!(momentum > 1e-9 * norm(ship.position) * norm(ship.velocity)))
    return (yield* swerve(situation, target)) ?? stop('No way into orbit at ' + name)
  const orbit = conic(ship, mu)
  const { periapsis, apoapsis } = orbit
  const bound = apoapsis !== null && apoapsis <= 1.02 * ceiling
  const toLow = nextPeriapsis(orbit)
  const toHigh = nextApoapsis(orbit)
  const afterReserves = available(situation) - reserve - leave
  const budget = Math.max(0, afterReserves)
  const engine = engineOf(situation)
  const done = (): AutopilotLeg => ({
    kind: 'done',
    message: `In orbit · ${orbitSize(source.body.radius, periapsis, apoapsis!)} at ${name}`,
  })

  if (bound && periapsis >= floor && apoapsis - periapsis <= round * periapsis) return done()

  if (apoapsis !== null && apoapsis < floor)
    return stop('Too low at ' + name + ' · climb to orbit first')

  /** Burn centred on a time, to a velocity given by radius in the same plane. */
  type Goal = (r: number) => readonly [radial: number, level: number]
  function* shape(at: number, goal: Goal): Generator<void, Vec3 | null, void> {
    const before = kepler(ship, mu, at - time)
    const up = unit(before.position)
    const ahead = cross(orbit.normal, up)
    const wanted = goal(norm(before.position))
    const found = yield* solve(
      [wanted[0] - inner(before.velocity, up), wanted[1] - inner(before.velocity, ahead)],
      (radial, level) => {
        const deltaV = add(times(up, radial), ahead, level)
        const { position, velocity } = flyBurn(ship, time, mu, at, deltaV, engine).state
        const out = unit(position)
        const [climb, speed] = goal(norm(position))
        return [inner(velocity, out) - climb, inner(velocity, cross(orbit.normal, out)) - speed]
      },
    )
    return found && add(times(up, found[0]), ahead, found[1])
  }

  // Change the low side from the top when that is the safer or the nearer fix.
  const raise =
    bound && (periapsis < floor || Math.abs(apoapsis - parking) < Math.abs(periapsis - parking))
  if (raise) {
    const other = Math.abs(apoapsis / parking - 1) <= 0.05 ? null : Math.min(parking, apoapsis)
    for (let turn = 0; turn < 2; turn++) {
      const wait = toHigh! + turn * orbit.period!
      // Never wait through a periapsis that is too low.
      if (periapsis < floor && wait > toLow!) break
      const deltaV = yield* shape(time + wait, (r) => [0, apsisSpeed(mu, r, other ?? r)])
      if (!deltaV || !inTime(situation, time + wait, norm(deltaV))) continue
      if (norm(deltaV) <= budget)
        return towards(situation, 'Raise the orbit at ' + name, time + wait, deltaV)
      if (periapsis >= floor) return done()
      return fuelStop(situation, 'A safe orbit', norm(deltaV))
    }
  }
  if (periapsis < floor && toLow !== null && inner(ship.position, ship.velocity) < 0) {
    const leg = yield* swerve(situation, target)
    if (leg) return leg
  }

  // Brake at periapsis, on this pass or after one more turn of a loose ellipse.
  const arrival = momentum / periapsis
  const closed = apoapsis !== null && apoapsis < source.soi
  // A long ellipse leaves the sphere of influence before it comes back around.
  const comes = closed || inner(ship.position, ship.velocity) < 0
  let rejectedCost = Infinity
  // On approach, check turn time at each candidate's own burn centre.
  // On the way out, the late search can move the centre to allow time
  // to turn, but only after the first estimate fits the fuel budget.
  function recordRejection(at: number, burn: number, required = burn) {
    if (required < rejectedCost && (!comes || inTime(situation, at, burn))) rejectedCost = required
  }
  if (toLow !== null && comes && periapsis >= 0.99 * floor) {
    for (let turn = 0; turn < (closed ? 2 : 1); turn++) {
      const at = time + toLow + turn * (orbit.period ?? 0)
      let allowance = budget
      // A circle that turns out too dear leaves the ellipse just short of it.
      let nearly = 1.01
      for (let i = 0; i < 7; i++) {
        const choice = settle(mu, periapsis, arrival, ceiling, allowance, 0)
        if (!choice) break
        const high = choice.apoapsis > nearly * periapsis ? choice.apoapsis : null
        // Once bound, do not empty the tank for a slightly lower far side.
        if (high && bound && periapsis >= floor && high > 0.9 * apoapsis) return done()
        const deltaV = yield* shape(at, (r) => [0, apsisSpeed(mu, r, high ?? r)])
        if (!deltaV) return stop('No capture found at ' + name)
        const cost = norm(deltaV)
        if (cost > budget) {
          if (turn === 0) recordRejection(at, cost)
          if (high || nearly === 1) allowance = choice.deltaV - 1.1 * (cost - budget) - 0.01
          nearly = 1
          continue
        }
        const label = !bound ? 'Capture at ' : high ? 'Lower the orbit at ' : 'Circularize at '
        if (inTime(situation, at, cost)) return towards(situation, label + name, at, deltaV)
        break
      }
    }
    const least = arrival - apsisSpeed(mu, periapsis, Math.max(ceiling, periapsis))
    if (bound && periapsis >= floor) return done()
    if (least > budget) return fuelStop(situation, 'Staying at ' + name, least)
  }

  // Too late for periapsis. Brake on the way up, into whatever still holds.
  let triedLate = false
  for (let at = time + approach + 30, i = 0; i < 4; i++) {
    const before = kepler(ship, mu, at - time)
    const r = norm(before.position)
    const low = Math.min(Math.max(periapsis, 1.02 * floor), 0.9 * ceiling, 0.999 * r)
    const sign = inner(before.position, before.velocity) < 0 ? -1 : 1
    const goal = (high: number) => (radius: number) => {
      const level = Math.sqrt((2 * mu * low * high) / (low + high)) / radius
      const total = 2 * mu * (1 / radius - 1 / (low + high))
      return [sign * Math.sqrt(Math.max(0, total - level * level)), level] as const
    }
    const immediate = (high: number) => {
      const [radial, level] = goal(high)(r)
      const up = unit(before.position)
      const wanted = add(times(up, radial), cross(orbit.normal, up), level)
      return norm(add(wanted, before.velocity, -1))
    }
    const later = (high: number) =>
      apsisSpeed(mu, low, high) - apsisSpeed(mu, low, Math.min(high, ceiling))
    yield
    // Lowest affordable far side. Cost falls steadily with its height. A ship
    // that is already high comes back around and brakes at the next periapsis.
    let high = Math.max(0.98 * ceiling, Math.min(1.2 * r, 0.9 * source.soi))
    if (1.05 * r > high) break
    triedLate = true
    // The search leaves 2% for the finite burn. Include that margin in
    // the required budget, but not in the ignition time.
    const fraction = 0.98
    const first = immediate(high)
    const least = first + later(high)
    if (least > fraction * budget) {
      recordRejection(at, first, least / fraction)
      break
    }
    for (let j = 0, below = 1.05 * r; j < 30; j++) {
      const middle = (below + high) / 2
      if (immediate(middle) + later(middle) > fraction * budget) below = middle
      else high = middle
    }
    const deltaV = yield* shape(at, goal(high))
    if (!deltaV) break
    const burn = norm(deltaV)
    if (burn > budget) {
      recordRejection(at, burn)
      break
    }
    if (inTime(situation, at, burn))
      return towards(situation, 'Late capture at ' + name, at, deltaV)
    at += approach - (ignitionOf(situation, at, burn).ignition - time)
  }
  // The quote keeps the missed pass unless a full-tank rehearsal succeeds.
  const missed = stop('Flying past ' + name + ' too fast to stop')
  if (rejectedCost === Infinity && !triedLate) return missed
  // Even inbound, a different budget can move the late burn centre and
  // leave time to turn. Use the new quote for the price in that case.
  const brakingShortfall = rejectedCost === Infinity ? null : rejectedCost - afterReserves
  const failure: ArrivalStop = { ...missed, brakingShortfall }
  return failure
}
