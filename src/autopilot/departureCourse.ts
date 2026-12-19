import type { Body, GravitySource, Situation, State, Vec3 } from '../core/contracts'
import { propagate } from '../physics/conics'
import { empty } from '../physics/integration'
import { apsisSpeed, conic, kepler, nextPeriapsis, type Conic } from '../physics/kepler'
import { lambert } from '../physics/lambert'
import { add, cross, inner, norm, sub, times, unit, vec } from '../physics/vectors'
import { passage as encounter, nearby } from './arrivalPath'
import {
  asymptote,
  createSecant,
  escapeVelocity,
  fallWithin,
  hohmann,
  leave,
  parking,
  passage,
  type Parking,
} from './departureArcs'
import { clearBefore } from './departureClearance'
import { flyBurn } from './finiteBurn'
import { engineOf, type Engine } from './legs'
import { escaping, floorRadius, hazardRadius, parkingRadius } from './orbits'
import { hopBetween, type Hop } from './route'

const year = 365.25 * 86_400
/** Longest search. Beyond it a better window is not worth the wait. */
const patience = 2.2 * year
/** Share of the wanted periapsis that a solved burn may miss it by. */
const precision = 1e-3

/** One hop from a known orbit, with everything the searches need. */
export interface Course {
  readonly hop: Hop
  readonly from: GravitySource
  readonly to: GravitySource
  /** Primary of the cruise between the two bodies. */
  readonly home: GravitySource
  readonly sources: readonly GravitySource[]
  readonly start: State
  readonly epoch: number
  readonly engine: Engine
  readonly orbit: Parking
  /** Lowest radius the departure may reach. */
  readonly floor: number
  /** Lowest radius during the burn itself, which is over in minutes. Above any
   * air or ground by a margin for guidance. */
  readonly hazard: number
  /** Wanted at the target. */
  readonly periapsis: number
  /** Speed at that periapsis on the widest captured ellipse. */
  readonly captured: number
  /** Normal of the preferred orbit at the target, and of the cruise. */
  readonly settle: Vec3
  readonly sense: Vec3
  /** Seconds of departure dates worth searching, and a typical cruise. */
  readonly span: number
  readonly cruise: number
  /** Both bodies relative to home. Home itself rests. */
  origin(time: number): State
  goal(time: number): State
}

const direction = (source: GravitySource) => {
  const orbit = source.body.orbit
  if (!orbit) return vec(0, 0, 1)
  const { inclination: i, ascendingNode: node } = orbit
  return vec(Math.sin(i) * Math.sin(node), -Math.sin(i) * Math.cos(node), Math.cos(i))
}

/** Semi-major axis around the parent. */
export const width = (source: GravitySource) => {
  const orbit = source.body.orbit
  return orbit ? orbit.periapsis / (1 - orbit.eccentricity) : 0
}

/** Motion of a body around its own parent, without restamping a shared tree. */
export function track(source: GravitySource, parent: GravitySource): (time: number) => State {
  const { orbit, mu } = source.body
  if (!orbit) return empty
  const total = parent.body.mu + mu
  return (time) => {
    const out = empty()
    propagate(orbit, total, time, out)
    return out
  }
}

function pace(source: GravitySource, parent: GravitySource) {
  return Math.sqrt((parent.body.mu + source.body.mu) / width(source) ** 3)
}

/** The stop that has to come first when a single hop does not reach. */
function firstStop(
  sources: readonly GravitySource[],
  from: GravitySource,
  to: GravitySource,
): GravitySource | undefined {
  const find = (id: string | null) => sources.find((source) => source.body.id === id)
  let step: GravitySource | undefined = to
  while (step) {
    const { parentId } = step.body
    if (parentId === from.body.id || (parentId !== null && parentId === from.body.parentId))
      return step
    step = find(parentId)
  }
  return find(from.body.parentId)
}

/** Everything fixed about a hop, or the reason it cannot be flown. */
export function plot(situation: Situation, targetId: string): Course | string {
  const { ship, tree, terrain, time: epoch } = situation
  const { sources } = tree
  const from = sources.find((source) => source.body.id === ship.frameId)
  const to = sources.find((source) => source.body.id === targetId)
  if (!from || !to) return 'Unknown destination'
  const { name } = to.body
  if (to.body.kind === 'star') return name + ' is not a destination'
  if (from === to) return 'Already at ' + name
  const periapsis = parkingRadius(to, terrain)
  if (periapsis === null) return name + ' has no stable orbit'
  const hop = hopBetween(from, to)
  if (!hop) {
    const stop = firstStop(sources, from, to)
    return stop && stop.body.kind !== 'star' ? `Fly to ${stop.body.name} first` : 'Out of reach'
  }
  if (ship.landed) return 'Take off first'
  const home =
    hop === 'child'
      ? from
      : hop === 'parent'
        ? to
        : sources.find((s) => s.body.id === from.body.parentId)!
  const start = { position: { ...ship.position }, velocity: { ...ship.velocity } }
  const { mu } = from.body
  let orbit: Parking | null
  try {
    orbit = parking(start, mu)
  } catch {
    return 'Enter orbit first'
  }
  if (!orbit || orbit.apoapsis >= from.soi) return escaping(from, floorRadius(from.body, terrain))
  // It may wait here for weeks of passes.
  if (orbit.periapsis < hazardRadius(from.body, terrain)) return 'Raise the orbit first'
  if (orbit.eccentricity > 0.9 || orbit.apoapsis > 0.9 * from.soi) return 'Circularize first'

  const rest = empty
  const origin = hop === 'child' ? rest : track(from, home)
  const goal = hop === 'parent' ? rest : track(to, home)
  const middle = (orbit.periapsis + orbit.apoapsis) / 2
  const inside = hop === 'child' ? middle : width(from)
  const outside = hop === 'parent' ? periapsis : width(to)
  const around = 2 * Math.PI
  let span: number
  if (hop === 'parent') span = around / pace(from, home)
  else {
    const target = pace(to, home)
    const normal = hop === 'child' ? orbit.normal : direction(from)
    const own = hop === 'child' ? around / orbit.period : pace(from, home)
    const drift = Math.abs(own - target * Math.sign(inner(normal, direction(to))))
    span = around / Math.max(drift, 1e-12)
    if (hop === 'child') span = Math.max(span, around / target)
  }
  span = Math.max(Math.min(1.05 * span, patience), 1.05 * orbit.period)

  const hazard = hazardRadius(from.body, terrain)
  const floor = Math.min(floorRadius(from.body, terrain), orbit.periapsis)

  // Moons usually share one plane. Arrive in it, so the next hop is cheap.
  const moons = sources.filter((source) => source.body.parentId === to.body.id)
  const largest = moons.reduce<GravitySource | null>(
    (best, moon) => (!best || moon.body.mass > best.body.mass ? moon : best),
    null,
  )
  return {
    hop,
    from,
    to,
    home,
    sources,
    start,
    epoch,
    engine: engineOf(situation),
    orbit,
    floor,
    hazard: hazard + (floor - hazard) / 4,
    periapsis,
    captured: apsisSpeed(to.body.mu, periapsis, 0.5 * to.soi),
    settle: direction(largest ?? to),
    sense: hop === 'child' ? orbit.normal : direction(from),
    span,
    cruise: hohmann(home.body.mu, inside, outside).seconds,
    origin,
    goal,
  }
}

/** Cheapest capture from twice the energy of the approach. */
export function captureCost(course: Course, energy: number) {
  const speed = Math.sqrt(Math.max(0, energy + (2 * course.to.body.mu) / course.periapsis))
  return Math.max(0, speed - course.captured)
}

/** Seconds from ignition to the centre of a burn. */
export function runUp({ engine }: Course, deltaV: number) {
  const x = deltaV / engine.exhaust
  if (!(x > 1e-6)) return 0
  return ((engine.mass * engine.exhaust) / engine.thrust) * (1 + Math.expm1(-x) / x)
}

/** Seconds from the centre of a burn to its cutoff. */
function runOut(course: Course, deltaV: number) {
  const { mass, exhaust, thrust } = course.engine
  return ((mass * exhaust) / thrust) * -Math.expm1(-deltaV / exhaust) - runUp(course, deltaV)
}

/** Outward and sideways velocity about home that falls to the wanted
 * periapsis in time. `turn` tips the plane away from the origin's own. */
export function homeward(
  course: Course,
  position: Readonly<Vec3>,
  radial: number,
  tangential: number,
  turn: number,
): Vec3 {
  const { up, ahead, side } = axes(course, position)
  const flat = add(times(ahead, Math.cos(turn)), side, Math.sin(turn))
  return add(times(up, radial), flat, tangential)
}

function axes({ sense }: Course, position: Readonly<Vec3>) {
  const up = unit(position)
  const ahead = unit(cross(sense, up))
  return { up, ahead, side: cross(up, ahead) }
}

/** A stretch of the patched path, coasting around one primary. */
export interface Stretch {
  readonly primary: GravitySource
  readonly state: State
  readonly from: number
  readonly until: number
}

export interface Flight {
  readonly departure: number
  readonly arrival: number
  readonly turn: number
  readonly deltaV: Vec3
  readonly size: number
  /** Excess speed at the target, negative on a path bound to it all along. */
  readonly excess: number
  readonly capture: number
  /** Price in m/s of a cruise that sweeps close to half a turn. */
  readonly strain: number
  readonly path: readonly Stretch[]
}

/** Half a turn away no burn can move the arrival out of plane, so small errors
 * call for wild corrections. A few metres per second buy a couple of degrees. */
function strain(from: Readonly<Vec3>, to: Readonly<Vec3>) {
  const sine = norm(cross(unit(from), unit(to)))
  return 4 * (0.035 / Math.max(sine, 1e-3)) ** 2
}

/** A solution nearby to start from. Beside half a turn nothing else will do. */
export interface Hint {
  readonly deltaV: Vec3
  /** Excess velocity that leaves the departure body. */
  readonly leaving: Vec3 | null
  /** Velocity relative to the target at its sphere of influence. */
  readonly meeting: Vec3 | null
  /** Normal of the cruise, to stay on the same side of its orbit. */
  readonly sense: Vec3
}

const normalOf = ({ position, velocity }: State) => cross(position, velocity)

export function hintOf({ from, to, home }: Course, { deltaV, path }: Flight): Hint {
  const last = path.at(-1)!
  return {
    deltaV,
    sense: normalOf(path.find(({ primary }) => primary === home)!.state),
    leaving: asymptote(path[0]!.state, from.body.mu),
    meeting: path.length > 1 && last.primary === to ? last.state.velocity : null,
  }
}

/** What a burn that was planned earlier leads to from the present orbit, and
 * the turn of its cruise. Null when it does not escape. */
export function recall(course: Course, departure: number, deltaV: Readonly<Vec3>) {
  const { hop, from, start, epoch, engine, origin } = course
  const { mu } = from.body
  try {
    const end = flyBurn(start, epoch, mu, departure, deltaV, engine)
    const hint: Hint = { deltaV, leaving: null, meeting: null, sense: normalOf(end.state) }
    if (hop === 'child') return { hint, turn: 0 }
    const exit = leave(end.state, mu, from.soi)
    if (!exit) return null
    const body = origin(end.time + exit.seconds)
    const position = add(body.position, exit.state.position)
    const velocity = add(body.velocity, exit.state.velocity)
    const { ahead, side } = axes(course, position)
    const turn = Math.atan2(inner(velocity, side), inner(velocity, ahead))
    const sense = normalOf({ position, velocity })
    return { hint: { ...hint, leaving: asymptote(end.state, mu), sense }, turn }
  } catch (error) {
    if (error instanceof RangeError) return null
    throw error
  }
}

interface Guide {
  /** Velocity that the burn should leave at this point, for the present aim. */
  need(position: Vec3, time: number): Vec3 | null
  /** Follow the path that a burn really leaves and improve the aim. Returns the
   * remaining error in m/s, NaN when the path leads nowhere. */
  follow(end: State, time: number): number
  /** Measure how the remaining error moves with the aim, from an impulse at
   * this point. Optional, and only where measuring leaves the aim alone. */
  calibrate?(position: Vec3, time: number): void
  /** Twice the specific energy at the target, and the path, as last followed. */
  energy: number
  path: Stretch[]
  strain: number
}

/** Aim for the sphere of influence so that periapsis comes out right. */
function createAim(course: Course, arrival: number, hint: Hint | null) {
  const { to, goal, periapsis, settle } = course
  const { mu } = to.body
  const secant = createSecant()
  let guess = hint?.meeting ?? null
  const gate = (velocity: Vec3) => {
    const entry = passage(velocity, mu, to.soi, periapsis, settle)
    if (!entry) return null
    const time = arrival - entry.lead
    const target = goal(time)
    return {
      time,
      position: add(target.position, entry.position),
      velocity: target.velocity,
      entry: entry.position,
    }
  }
  const first = guess && gate(guess)
  // Keep both halves of the same target sample. This is a private conic,
  // independent of the ephemeris tree that may be restamped across yields.
  const initial = first ?? goal(arrival)
  let targetVelocity = initial.velocity
  return {
    position: initial.position,
    time: first?.time ?? arrival,
    energy: 0,
    sense: hint?.sense ?? course.sense,
    /** Metres that do not matter. */
    enough: 0.002 * precision * periapsis,
    stretch: null as Stretch | null,
    /** Keep the aim while the path towards it changes. */
    hold: () => secant.restart(),
    /** Follow a path that passes `at` at the present time of the aim. Returns
     * metres between it and the point where its own speed calls for it. */
    improve(at: State): number {
      const velocity = sub(at.velocity, targetVelocity)
      const wanted = gate(velocity)
      if (!wanted) return NaN
      // The flight feels the target's pull before it gets to the sphere.
      this.energy = inner(velocity, velocity) - (2 * mu) / nearby(to)
      this.stretch = {
        primary: to,
        state: { position: wanted.entry, velocity },
        from: wanted.time,
        until: arrival,
      }
      const there = add(at.position, at.velocity, wanted.time - this.time)
      // The approach speed depends on the aim and the aim on the speed.
      const left = guess ? sub(velocity, guess) : null
      guess = guess && left ? add(guess, secant.step(left, 0.5 * norm(velocity))) : velocity
      const next = guess === velocity ? wanted : (gate(guess) ?? wanted)
      this.position = next.position
      this.time = next.time
      targetVelocity = next.velocity
      return norm(sub(there, wanted.position))
    },
  }
}

type Aim = ReturnType<typeof createAim>

/** Cruise from a fixed point with the aim settled for it. The cheap inner loop
 * that keeps the costly burns few. */
function settle({ home }: Course, aim: Aim, position: Vec3, time: number, arrival: number) {
  aim.hold()
  for (let round = 1; ; round++) {
    const met = aim.time
    const arc = lambert(home.body.mu, position, aim.position, met - time, aim.sense)
    if (!arc) return null
    const at = { position: aim.position, velocity: arc.arrival }
    const miss = aim.improve(at)
    if (Number.isNaN(miss)) return null
    if (miss < aim.enough || round === 12)
      return { departure: arc.departure, miss: miss / (arrival - time), end: at.position }
  }
}

function toMoon(course: Course, arrival: number, hint: Hint | null): Guide {
  const { from } = course
  const { mu } = from.body
  const aim = createAim(course, arrival, hint)
  return {
    energy: 0,
    path: [],
    strain: 0,
    need: (position, time) => settle(course, aim, position, time, arrival)?.departure ?? null,
    follow(end, time) {
      const met = aim.time
      if (!(met > time)) return NaN
      this.strain = strain(end.position, aim.position)
      const miss = aim.improve(kepler(end, mu, met - time))
      this.energy = aim.energy
      this.path = [
        { primary: from, state: end, from: time, until: aim.stretch?.from ?? met },
        ...(aim.stretch ? [aim.stretch] : []),
      ]
      return miss / (arrival - time)
    },
  }
}

function outwards(
  course: Course,
  departure: number,
  arrival: number,
  turn: number,
  hint: Hint | null,
): Guide | null {
  const { hop, from, home, origin, periapsis } = course
  const aim = hop === 'sibling' ? createAim(course, arrival, hint) : null
  const around = home.body.mu
  const cruise = (position: Vec3, time: number) => {
    if (aim) return settle(course, aim, position, time, arrival)
    const path = fallWithin(around, norm(position), periapsis, 0.8 * home.soi, arrival - time)
    if (!path) return null
    const velocity = homeward(course, position, path.radial, path.tangential, turn)
    return { departure: velocity, miss: 0, end: position }
  }
  let leaving = hint?.leaving
  if (!leaving) {
    const first = origin(departure)
    const initial = cruise(first.position, departure)
    if (!initial) return null
    leaving = sub(initial.departure, first.velocity)
  }
  let excess = leaving
  const secant = createSecant()
  const { mu } = from.body
  /** Where a path from the burn leaves the departure body, and the change of
   * velocity that the cruise still wants there. */
  const meet = (end: State, time: number) => {
    const exit = leave(end, mu, from.soi)
    if (!exit) return null
    const left = time + exit.seconds
    const body = origin(left)
    const position = add(body.position, exit.state.position)
    const velocity = add(body.velocity, exit.state.velocity)
    const arc = cruise(position, left)
    return arc && { left, position, velocity, arc, change: sub(arc.departure, velocity) }
  }
  return {
    energy: 0,
    path: [],
    strain: 0,
    need: (position) => escapeVelocity(position, excess, mu),
    calibrate(position, time) {
      // The way down from a large moon bends so much on the way out, and its
      // timing shifts so much with the speed, that guessing the slope diverges.
      if (aim) return
      const change = (value: Vec3) => {
        const velocity = escapeVelocity(position, value, mu)
        return velocity && meet({ position, velocity }, time)?.change
      }
      const base = change(excess)
      if (!base) return
      const h = Math.max(0.5, 1e-3 * norm(excess))
      const columns: Vec3[] = []
      for (const axis of [vec(h), vec(0, h), vec(0, 0, h)]) {
        const moved = change(add(excess, axis))
        if (!moved) return
        columns.push(times(sub(moved, base), 1 / h))
      }
      const [a, b, c] = columns as [Vec3, Vec3, Vec3]
      const det = inner(a, cross(b, c))
      if (!(Math.abs(det) > 1e-12)) return
      // Newton steps against the slope. The rows of an inverse are the cross
      // products of the columns.
      const scale = -1 / det
      secant.seed([times(cross(b, c), scale), times(cross(c, a), scale), times(cross(a, b), scale)])
    },
    follow(end, time) {
      const met = meet(end, time)
      if (!met) return NaN
      const { left, position, velocity, arc, change } = met
      excess = add(excess, secant.step(change, Math.max(norm(excess), 100)))
      this.path = [
        { primary: from, state: end, from: time, until: left },
        { primary: home, state: { position, velocity }, from: left, until: arrival },
      ]
      if (aim) {
        this.strain = strain(position, arc.end)
        this.energy = aim.energy
        if (aim.stretch) {
          this.path[1] = { ...this.path[1]!, until: aim.stretch.from }
          this.path.push(aim.stretch)
        }
      } else this.energy = inner(velocity, velocity) - (2 * around) / norm(position)
      return norm(change) + arc.miss
    },
  }
}

/** Lowest radius on a stretch. */
function lowest({ state, from, until }: Stretch, orbit: Conic) {
  const next = nextPeriapsis(orbit)
  if (next !== null && next < until - from) return orbit.periapsis
  return Math.min(orbit.radius, norm(kepler(state, orbit.mu, until - from).position))
}

/** Solve the finite burn centred on one time for a passage of the target at
 * another, through every sphere of influence on the way. Null when there is no
 * such path, or it would touch the ground. */
export function* fly(
  course: Course,
  departure: number,
  arrival: number,
  turn: number,
  hint: Hint | null = null,
): Generator<void, Flight | null, void> {
  for (const start of hint ? [hint, null] : [null]) {
    try {
      const flight = yield* solve(course, departure, arrival, turn, start)
      if (flight) return flight
    } catch (error) {
      // Kepler and conic refuse radial or diverging paths on poor trial points.
      if (!(error instanceof RangeError)) throw error
    }
  }
  return null
}

/** Settle the aim with an impulse first. It costs far less than a burn. Give it
 * where the burn will end, or the plane may flip in between. */
function impulse(course: Course, guide: Guide, departure: number): Vec3 | null {
  const { mu } = course.from.body
  const coast = (time: number) => kepler(course.start, mu, time - course.epoch)
  const before = coast(departure)
  const rough = guide.need(before.position, departure)
  if (!rough) return null
  const cutoff = departure + runOut(course, Math.abs(norm(rough) - norm(before.velocity)))
  const after = coast(cutoff)
  guide.calibrate?.(after.position, cutoff)
  let deltaV: Vec3 | null = null
  for (let round = 0; round < 8; round++) {
    const wanted = guide.need(after.position, cutoff)
    if (!wanted) return null
    deltaV = sub(wanted, after.velocity)
    const error = guide.follow({ position: after.position, velocity: wanted }, cutoff)
    if (!(error < Infinity)) return null
    if (error < 1) break
  }
  return deltaV
}

function* solve(
  course: Course,
  departure: number,
  arrival: number,
  turn: number,
  hint: Hint | null,
): Generator<void, Flight | null, void> {
  const { mu } = course.from.body
  const guide =
    course.hop === 'child'
      ? toMoon(course, arrival, hint)
      : outwards(course, departure, arrival, turn, hint)
  if (!guide) return null
  const first = hint?.deltaV ?? impulse(course, guide, departure)
  if (!first) return null
  let deltaV = first
  const burn = () => flyBurn(course.start, course.epoch, mu, departure, deltaV, course.engine)
  const gap = () => {
    const need = guide.need(end.state.position, end.time)
    return need && sub(need, end.state.velocity)
  }
  let end = burn()
  if (hint) guide.calibrate?.(end.state.position, end.time)
  let miss = gap()
  let error = 1
  const enough = (precision * course.periapsis) / (arrival - departure)
  const secant = createSecant()
  for (let round = 1; round < 32 && miss; round++) {
    if (round % 4 === 1) yield
    if (norm(miss) <= Math.max(0.1 * enough, 0.02 * error)) {
      error = guide.follow(end.state, end.time)
      if (!(error < Infinity)) return null
      if (error < enough) {
        if (end.lowest < course.hazard || !clears(course, guide.path)) return null
        return {
          departure,
          arrival,
          turn,
          deltaV,
          size: norm(deltaV),
          excess: Math.sign(guide.energy) * Math.sqrt(Math.abs(guide.energy)),
          capture: captureCost(course, guide.energy),
          strain: guide.strain,
          path: guide.path,
        }
      }
      secant.restart()
      miss = gap()
      if (!miss) return null
    }
    deltaV = add(deltaV, secant.step(miss, 0.5 * Math.max(norm(deltaV), 100)))
    end = burn()
    miss = gap()
  }
  return null
}

/** The way out and the cruise both stay above the ground and the air, and meet
 * the target no sooner than planned. */
function clears(course: Course, path: readonly Stretch[]) {
  const { hop, home, to, floor } = course
  const first = path[0]!
  const departure = conic(first.state, first.primary.body.mu)
  if (lowest(first, departure) < floor * (1 - 1e-9)) return false
  if (hop === 'parent') return true
  const cruise = path.at(-2)!
  const orbit = hop === 'child' ? departure : conic(cruise.state, home.body.mu)
  const { radius, kind } = home.body
  if (hop === 'sibling') {
    const least = kind === 'star' ? 20 * radius : floorRadius(home.body, null)
    if (lowest(cruise, orbit) < least) return false
  }
  // From an orbit that keeps the Moon company, the way round leads past it.
  const { state, from, until } = cruise
  const cutoff = until - 0.05 * (until - from)
  try {
    if (clearBefore(course, cruise, orbit, cutoff)) return true
  } catch (error) {
    // An optional sample that fails to converge must not rule out a route.
    if (!(error instanceof RangeError)) throw error
  }
  const met = encounter(state, from, home, to, until)
  const far = !met.entered && norm(met.state.position) > nearby(to)
  return far || met.time > cutoff
}

/** Looks at one pair of orbits before the search gives up on them. Years of
 * wait beside a moon that goes round in hours take some ten thousand. */
const looks = 200_000

/** Whether a stretch comes near the sphere of influence of a body that is on
 * no one's itinerary, or cannot be shown to stay away. Advances by times that
 * cannot skip an encounter. A ship that has just left the body is on its way
 * out, not meeting it. */
function* meets(
  { primary, state, from, until }: Stretch,
  body: GravitySource,
): Generator<void, boolean, void> {
  const { mu } = primary.body
  const shape = body.body.orbit
  if (!shape) return false
  const reach = nearby(body)
  const furthest = (shape.periapsis * (1 + shape.eccentricity)) / (1 - shape.eccentricity)
  const path = conic(state, mu)
  if (path.periapsis > furthest + reach) return false
  if (path.apoapsis !== null && path.apoapsis < shape.periapsis - reach) return false
  const position = track(body, primary)
  const pull = mu + body.body.mu
  const quickest = Math.sqrt((pull * (1 + shape.eccentricity)) / shape.periapsis)
  // Neither falls harder than at its own lowest point.
  const swing = mu / path.periapsis ** 2 + pull / shape.periapsis ** 2
  let time = from
  let leaving = true
  for (let i = 1; time < until; i++) {
    if (i > looks) return true
    if (i % 64 === 0) yield
    const { position: at, velocity } = kepler(state, mu, time - from)
    const there = position(time)
    const apart = sub(at, there.position)
    const drift = sub(velocity, there.velocity)
    const distance = norm(apart)
    const closing = -inner(apart, drift) / distance
    const gap = distance - reach
    if (gap <= 0) {
      if (!leaving || closing > 0) return true
      // Side by side, only their orbits carry the two apart.
      const pass = Math.min((0.02 * reach) / norm(drift), 0.01 / pace(body, primary))
      time += Math.max(pass, 1)
      continue
    }
    leaving = false
    const inside = Math.max(norm(at) - gap, path.periapsis)
    const speed = Math.sqrt(Math.max(0, 2 * (path.energy + mu / inside)))
    const root = Math.sqrt(closing * closing + 2 * swing * gap)
    const turned = closing > 0 ? (2 * gap) / (closing + root) : (root - closing) / swing
    time += Math.max(gap / (speed + quickest), turned, 1)
  }
  return false
}

/** A moon or planet that comes near a flight. */
export interface Obstacle {
  readonly body: Body
  /** Seconds until it has moved on. Null when it comes by during the wait. The
   * ship would never get to the departure. */
  readonly pause: number | null
}

/** The first moon or planet in the way, or null when the path is clear. */
export function* obstruction(
  course: Course,
  flight: Pick<Flight, 'departure' | 'path'>,
): Generator<void, Obstacle | null, void> {
  const { from, to, sources, start, epoch } = course
  const wait = { primary: from, state: start, from: epoch, until: flight.departure }
  for (const stretch of [wait, ...flight.path])
    for (const source of sources) {
      const { body } = source
      if (body.parentId !== stretch.primary.body.id || !body.orbit || source === from) continue
      // clears() has seen to an early meeting with the target on the way.
      if (source === to && stretch !== wait) continue
      if (yield* meets(stretch, source)) {
        const pause = nearby(source) / (pace(source, stretch.primary) * width(source))
        return { body, pause: stretch === wait ? null : pause }
      }
      yield
    }
  return null
}
