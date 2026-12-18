import type {
  Apsis,
  AutopilotProgram,
  AutopilotRequest,
  Body,
  QuoteLeg,
  Situation,
  Vec3,
} from '../core/contracts'
import {
  apsisSpeed,
  conic,
  kepler,
  nextApoapsis,
  nextPeriapsis,
  radial,
  type Conic,
} from '../physics/kepler'
import { cross, inner, norm, times, unit } from '../physics/vectors'
import { brisk, towards } from './legs'
import {
  breathing,
  circle,
  craftOf,
  fieldOf,
  neighbour,
  obstacle,
  stretch,
  tilt,
  deltaVLeft,
  type Craft,
  type Field,
  type Manoeuvre,
  type Obstacle,
} from './manoeuvres'
import { bodyState, escaping } from './orbits'

export type OrbitalRequest = Extract<
  AutopilotRequest,
  { program: 'circularize' | 'altitude' | 'plane' | 'coast' }
>

/** Where on the orbit a burn is centred. Soon means as early as the ship can turn.
 * Level is as early, and makes that point an apsis. */
type Place = Apsis | 'soon' | 'level' | 'ascending node' | 'descending node'

interface Option {
  readonly place: Place
  /** This one burn leaves the goal orbit, with no second to follow. */
  readonly last: boolean
}

interface Step {
  readonly label: string
  readonly burn: Manoeuvre
}

interface Plan extends Option {
  readonly steps: readonly [Step, ...Step[]]
}

interface Progress {
  /** A leg is under way, so its height was allowed. A tide may move it since. */
  readonly begun: boolean
  /** Burns already flown. */
  readonly flown: number
  /** A burn meant to finish the orbit has been flown. Only trims are left. */
  readonly settling: boolean
  /** Part way along a transfer, where a small burn can still correct it. */
  readonly checking: boolean
}

interface View extends Progress {
  readonly field: Field
  readonly craft: Craft
  readonly orbit: Conic
  /** Earliest ignition that leaves time to turn. */
  readonly earliest: number
}

/** First suitable time from a given moment on. Null when there is none. */
type Schedule = (from: number) => number | null
type Solve<T> = Generator<void, T | null, void>

/** What differs between the programs that burn. */
interface Goal {
  /** A coast between two burns is worth correcting on the way. */
  readonly corrects: boolean
  /** The finished orbit in words, or null while work remains. */
  reached(view: View): string | null
  /** A reason not to try at all. */
  refusal(view: View): string | null
  /** Delta-v of ideal impulses. No real plan is meaningfully cheaper. */
  least(view: View): number
  /** The first group with any solution wins. Alternatives in it compete on cost. */
  options(view: View): readonly (readonly Option[])[]
  passage(view: View, place: Place, from: number): number | null
  solve(view: View, option: Option, schedule: Schedule): Solve<Plan>
  /** Why no burn could be solved at all. */
  failure(view: View): string
  summary(view: View, end: Craft): string
}

/** Relative radius error that counts as arrived. Fine enough that even a small
 * change is flown. Once only trims are left, accept what they cannot improve
 * and what the tide does on top of it. */
const precision = ({ flown, settling }: View) => (settling ? (flown > 3 ? 1e-2 : 1e-3) : 1e-4)
const tidal = ({ field, orbit, settling }: View) => (settling ? breathing(field, orbit.radius) : 0)
const close = (view: View) => precision(view) + tidal(view)
/** Degrees between two planes that count as one. */
const flat = 0.1
/** Two large burns, two corrections and two trims. */
const limit = 6
/** Plans made again at the end of their coast since the last burn. A tide can
 * turn the apse line of a nearly round orbit as fast as the ship goes. */
const chases = 3
/** A longer transfer is checked against its goal on the way, at this fraction
 * of what is left. Other bodies can move a low point by hundreds of km. */
const longCoast = 6 * 3600
const checkpoint = 0.7
const degree = Math.PI / 180
const { lead } = brisk

const grouped = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 })
const speed = (value: number) => grouped.format(value) + ' m/s'
const height = ({ source }: Field, radius: number) =>
  grouped.format((radius - source.body.radius) / 1000) + ' km'
const off = (radius: number, goal: number) => Math.abs(radius / goal - 1)
const costOf = ({ steps }: Plan) => steps.reduce((sum, { burn }) => sum + burn.size, 0)

const untouched: Progress = { begun: false, flown: 0, settling: false, checking: false }
function viewOf(field: Field, craft: Craft, notice: number, progress = untouched): View {
  const orbit = conic(craft.state, field.mu)
  return { ...progress, field, craft, orbit, earliest: craft.epoch + notice }
}

function apsisPassage({ craft, orbit }: View, at: Apsis, from: number) {
  const next = at === 'periapsis' ? nextPeriapsis : nextApoapsis
  const wait = next(orbit, from - craft.epoch)
  return wait === null ? null : craft.epoch + wait
}

const passageOf = (view: View, place: Place, from: number) =>
  place === 'soon' || place === 'level' ? from : apsisPassage(view, place as Apsis, from)

/** Solve at the first time whose whole burn still leaves room to turn. */
function* inTime<T extends { readonly ignition: number }>(
  earliest: number,
  schedule: Schedule,
  solve: (time: number) => Solve<T>,
): Solve<T> {
  let time = schedule(earliest)
  for (let i = 0; i < 4 && time !== null; i++) {
    const found = yield* solve(time)
    if (!found || found.ignition >= earliest) return found
    time = schedule(time + earliest - found.ignition + 1)
  }
  return null
}

/** Why the ship should not be left on a circle of this radius. */
function forbidden(field: Field, radius: number): string | null {
  const { floor, ceiling, source } = field
  if (ceiling <= floor) return `No stable orbit around ${source.body.name}`
  if (!Number.isFinite(radius)) return 'Choose a height'
  if (radius < floor - 1) return `Lowest safe orbit is ${height(field, floor)}`
  if (radius > ceiling + 1) return `Highest safe orbit is ${height(field, ceiling)}`
  const moon = neighbour(field, radius)
  return moon ? `${moon.body.name} orbits too close to that height` : null
}

function circular(field: Field, { periapsis, apoapsis }: Conic) {
  return 'Circular orbit at ' + height(field, (periapsis + (apoapsis ?? periapsis)) / 2)
}

const apsides: readonly Apsis[] = ['periapsis', 'apoapsis']
const circularSpeed = (mu: number, radius: number) => Math.sqrt(mu / radius)
const radiusAt = ({ periapsis, apoapsis }: Conic, place: Place) =>
  place === 'periapsis' ? periapsis : apoapsis!

function circularize(at: Apsis): Goal {
  return {
    corrects: false,
    reached: (view) =>
      view.orbit.eccentricity <= close(view) ? circular(view.field, view.orbit) : null,
    refusal({ field, craft, orbit, begun }) {
      if (orbit.apoapsis === null) {
        if (at === 'apoapsis') return 'No apoapsis on an escape path'
        const { position, velocity } = craft.state
        if (inner(position, velocity) >= 0) return 'Periapsis is already behind'
      }
      return begun ? null : forbidden(field, radiusAt(orbit, at))
    },
    least({ field: { mu }, orbit }) {
      const radius = radiusAt(orbit, at)
      return Math.abs(Math.sqrt(2 * (orbit.energy + mu / radius)) - circularSpeed(mu, radius))
    },
    options({ field, orbit, flown }) {
      if (flown && orbit.period !== null) return [apsides.map((place) => ({ place, last: true }))]
      const asked = [{ place: at, last: true }]
      // Past the top of a path that comes down, a round orbit at this height still saves it.
      const rescue = at === 'apoapsis' && orbit.periapsis < field.hazard
      return rescue ? [asked, [{ place: 'level', last: true }]] : [asked]
    },
    passage: passageOf,
    *solve({ field, craft, earliest, flown }, { place, last }, schedule) {
      const burn = yield* inTime(earliest, schedule, (time) => circle(field, craft, time))
      if (!burn) return null
      const now = place === 'level'
      if (now) {
        const { position, velocity } = kepler(craft.state, field.mu, burn.time - craft.epoch)
        const climbing = inner(position, velocity) > 0
        if (climbing || forbidden(field, norm(burn.after.state.position))) return null
      }
      const label = flown ? 'Trim orbit' : 'Circularize ' + (now ? 'now' : 'at ' + place)
      return { place, last, steps: [{ label, burn }] }
    },
    failure: ({ field, orbit }) => {
      if (orbit.period === null) return 'Too close to periapsis to turn in time'
      // The tide can bring it down on the way there.
      const low = height(field, orbit.periapsis)
      return orbit.periapsis < field.hazard
        ? `Periapsis of ${low} is too low`
        : 'No burn found for a circular orbit'
    },
    summary: ({ field }, end) => circular(field, conic(end.state, field.mu)),
  }
}

function changeAltitude(altitude: number): Goal {
  const goalIn = ({ source }: Field) => source.body.radius + altitude

  /** One burn to reach the goal radius on the far side, another to stay there. */
  function* transfer({ field, craft }: View, place: Place, time: number) {
    const goal = goalIn(field)
    const start = place === 'level' ? circle : stretch
    const first = yield* start(field, craft, time, goal)
    if (!first) return null
    const next = viewOf(field, first.after, lead)
    const { periapsis, apoapsis } = next.orbit
    if (apoapsis === null) return null
    const far = off(apoapsis, goal) < off(periapsis, goal) ? 'apoapsis' : 'periapsis'
    const second = yield* inTime(
      next.earliest,
      (from) => apsisPassage(next, far, from),
      (passage) => circle(field, first.after, passage),
    )
    // Even a 3 km/s burn centred on an apsis ends within metres of its height.
    if (!second || off(norm(second.after.state.position), goal) > 1e-3) return null
    return { ignition: first.ignition, first, second }
  }

  function reached(view: View) {
    const { field, orbit, settling } = view
    const { periapsis, apoapsis } = orbit
    const goal = goalIn(field)
    if (apoapsis === null) return null
    const low = off(periapsis, goal)
    const high = off(apoapsis, goal)
    const trim = (circularSpeed(field.mu, goal) * (low + high)) / 4
    // Skip a trim too small to be worth half an orbit.
    const factor = settling && trim < 0.2 ? 2 : 1
    // The tide moves the mean height about a quarter as much as the apsides.
    const mean = off((periapsis + apoapsis) / 2, goal) / (precision(view) + tidal(view) / 4)
    return Math.max(low, high) <= factor * close(view) && mean <= factor
      ? circular(field, orbit)
      : null
  }

  return {
    corrects: true,
    reached,
    refusal({ field, orbit }) {
      const reason = forbidden(field, goalIn(field))
      if (reason || orbit.period !== null) return reason
      return escaping(field.source, field.floor)
    },
    least({ field, orbit: { periapsis, apoapsis } }) {
      const { mu } = field
      const goal = goalIn(field)
      const from = (near: number, far: number) =>
        Math.abs(apsisSpeed(mu, near, goal) - apsisSpeed(mu, near, far)) +
        Math.abs(apsisSpeed(mu, goal, near) - circularSpeed(mu, goal))
      return Math.min(from(periapsis, apoapsis!), from(apoapsis!, periapsis))
    },
    options({ field, orbit }) {
      const goal = goalIn(field)
      const ready = apsides.filter((place) => off(radiusAt(orbit, place), goal) < 0.03)
      const safe = apsides.filter((place) => radiusAt(orbit, place) > field.hazard)
      // On the way down into air or ground, the far side alone may not be enough.
      const now = orbit.periapsis < field.hazard ? (['soon', 'level'] as const) : ['soon' as const]
      return [
        ready.map((place) => ({ place, last: true })),
        [...now, ...safe].map((place) => ({ place, last: false })),
      ]
    },
    passage: passageOf,
    *solve(view, { place, last }, schedule) {
      const { field, craft, orbit, earliest, flown, settling, checking } = view
      if (last) {
        const burn = yield* inTime(earliest, schedule, (time) => circle(field, craft, time))
        if (!burn) return null
        // Correct a transfer on the way. Anywhere else round out first and trim the
        // rest. The other apsis must never pass for the goal.
        const correct = checking && flown < 3 && burn.ignition - craft.epoch > 1800
        const most = correct ? Math.max(1e-3, breathing(field, orbit.radius)) : 0.05
        const slack = flown ? Math.max(1e-4, Math.min(most, orbit.eccentricity / 2)) : 1e-4
        // A tide can leave a path to the lowest orbit a little under the floor,
        // and undo every correction. It still clears the ground by half the margin.
        const lowest = flown ? (field.hazard + field.floor) / 2 : Infinity
        const end = norm(burn.after.state.position)
        if (off(end, goalIn(field)) > slack || end < Math.min(0.999 * field.floor, lowest))
          return null
        const label = settling ? 'Trim orbit' : 'Circularize'
        return { place, last, steps: [{ label, burn }] }
      }
      const found = yield* inTime(earliest, schedule, (time) => transfer(view, place, time))
      if (!found) return null
      const { first, second } = found
      const raise = inner(first.deltaV, first.after.state.velocity) > 0
      const small = settling ? 'Trim orbit' : 'Correct path'
      const label = flown ? small : raise ? 'Raise orbit' : 'Lower orbit'
      const there = reached({ ...view, ...viewOf(field, first.after, lead), flown: flown + 1 })
      const rest = there ? [] : [{ label: 'Circularize', burn: second }]
      return { place, last, steps: [{ label, burn: first }, ...rest] }
    },
    failure: ({ field, orbit }) =>
      orbit.periapsis < field.hazard
        ? 'Not in orbit · climb to orbit first'
        : 'No transfer found to that height',
    summary: ({ field }) => 'Circular orbit at ' + height(field, goalIn(field)),
  }
}

/** Seconds to the next pass over a direction in the plane of a bound orbit. */
function passOver(orbit: Conic, direction: Vec3, delay: number) {
  const { eccentricity: e, apse, normal, period, sincePeriapsis } = orbit
  const angle = Math.atan2(inner(direction, cross(normal, apse)), inner(direction, apse))
  const anomaly = 2 * Math.atan(Math.sqrt((1 - e) / (1 + e)) * Math.tan(angle / 2))
  const turn = period! / (2 * Math.PI)
  const first = (anomaly - e * Math.sin(anomaly)) * turn - sincePeriapsis
  return first + period! * (Math.floor((delay - first) / period!) + 1)
}

function matchPlane(targetId: string | null, name: string): Goal {
  // The sense nearer the present orbit. A reversal costs more than leaving.
  function plane({ field, craft, orbit }: View) {
    const { tree, source } = field
    let axis: Readonly<Vec3> = source.body.pole
    if (targetId !== null) {
      const { position, velocity } = bodyState(tree, targetId, source.body.id, craft.epoch)
      axis = unit(cross(position, velocity))
    }
    const same = inner(axis, orbit.normal) >= 0
    const normal = same ? axis : times(axis, -1)
    const across = cross(normal, orbit.normal)
    const angle = Math.atan2(norm(across), inner(normal, orbit.normal)) / degree
    const forward = source.body.spinRate < 0 && targetId === null ? !same : same
    return { normal, ascending: across, angle, words: forward ? '' : ' · retrograde' }
  }
  const words = (view: View) =>
    (targetId === null ? 'Equatorial orbit' : 'Orbit in the plane of ' + name) + plane(view).words
  return {
    corrects: false,
    reached: (view) => (plane(view).angle <= flat ? words(view) : null),
    refusal({ field, orbit }) {
      const { body } = field.source
      if (targetId !== null && !field.moons.some((moon) => moon.body.id === targetId))
        return `${name} does not orbit ${body.name}`
      if (orbit.period === null) return escaping(field.source, field.floor)
      return orbit.periapsis < field.hazard ? 'Raise the orbit first' : null
    },
    least(view) {
      const { periapsis, eccentricity, apse } = view.orbit
      const { ascending, angle } = plane(view)
      const far = eccentricity * Math.abs(inner(unit(ascending), apse))
      const { position, velocity } = view.craft.state
      const momentum = norm(cross(position, velocity))
      const level = (momentum * (1 - far)) / (periapsis * (1 + eccentricity))
      return 2 * level * Math.sin((angle * degree) / 2)
    },
    options: () => [
      (['ascending node', 'descending node'] as const).map((place) => ({ place, last: true })),
    ],
    passage(view, place, from) {
      const { ascending } = plane(view)
      const side = times(ascending, place === 'ascending node' ? 1 : -1)
      return view.craft.epoch + passOver(view.orbit, unit(side), from - view.craft.epoch)
    },
    *solve(view, { place, last }, schedule) {
      const { field, craft, earliest, flown } = view
      const { normal } = plane(view)
      const burn = yield* inTime(earliest, schedule, (time) => tilt(field, craft, time, normal))
      const label = flown ? 'Trim plane' : 'Turn orbit at ' + place
      return burn && { place, last, steps: [{ label, burn }] }
    },
    failure: () => 'No burn found for that plane',
    summary: words,
  }
}

/** A long burn on the way down can itself sink too low. That is no solution. */
function* solution(goal: Goal, view: View, option: Option, schedule: Schedule): Solve<Plan> {
  const plan = yield* goal.solve(view, option, schedule)
  return plan?.steps.some(({ burn }) => burn.lowest < view.field.hazard) ? null : plan
}

/** Check every coast of a plan. */
function* blockage({ field, craft }: View, { steps }: Plan): Solve<Obstacle> {
  let from = craft
  for (const { burn } of steps) {
    const found = yield* obstacle(field, from, burn.ignition)
    if (found) return found
    from = burn.after
  }
  return null
}

/** The cheapest clear plan, or a sooner one that costs about the same. */
function* choose(goal: Goal, view: View): Generator<void, Plan | string, void> {
  const least = goal.least(view)
  let reason = shortage(view.craft, 0.98 * least) && shortage(view.craft, least + reserve(least))
  if (reason) return reason
  const { period } = view.orbit
  for (let i = 0; i < 6; i++) {
    const later = { ...view, earliest: view.earliest + (i * (period ?? 0)) / 6 }
    let moving = false
    for (const group of goal.options(view)) {
      const clear: Plan[] = []
      for (const option of group) {
        const plan = yield* solution(goal, later, option, (from) =>
          goal.passage(view, option.place, from),
        )
        if (!plan) continue
        const blocked = yield* blockage(view, plan)
        if (!blocked) clear.push(plan)
        reason ??= blocked?.reason ?? null
        moving ||= blocked?.moving ?? false
      }
      if (!clear.length) continue
      const most = 1.02 * Math.min(...clear.map(costOf)) + 2
      return clear
        .filter((plan) => costOf(plan) <= most)
        .reduce((a, b) => (b.steps[0].burn.ignition < a.steps[0].burn.ignition ? b : a))
    }
    // Start later only to let a moon move out of the way.
    if (!moving || period === null) break
  }
  return reason ?? goal.failure(view)
}

interface Memory extends Option {
  readonly time: number
}

/** Solve the remembered burn again at the passage it meant, never a turn later.
 * A nearly circular orbit can lose its apse line. Then keep the time itself. */
function* recall(goal: Goal, view: View, memory: Memory) {
  const { place, time } = memory
  const { period } = view.orbit
  const turn = period ?? 1200
  const passage = goal.passage(view, place, Math.max(view.craft.epoch, time - turn / 2))
  const moved = passage === null || Math.abs(passage - time) > turn / 10
  const same = moved ? time : passage
  // A passage that now comes too early to turn for still beats the next one.
  const plan = yield* solution(goal, view, memory, (from) =>
    from - same < turn / 10 ? Math.max(from, same) : null,
  )
  return plan && (yield* blockage(view, plan)) ? null : plan
}

/** What the program wants in the tank beyond its own burns. */
const reserve = (cost: number) => 2 + 0.01 * cost

function shortage(craft: Craft, cost: number): string | null {
  const left = deltaVLeft(craft)
  return cost > left ? `Needs ${speed(cost)} of Δv · ${speed(left)} left` : null
}

function burns(title: string, goal: Goal): AutopilotProgram {
  let home: string | null = null
  let memory: Memory | null = null
  let progress = untouched
  let missed = 0
  const stop = (reason: string) => ({ kind: 'stop', reason }) as const
  return {
    title,
    *quote(situation) {
      const no = (reason: string) => ({ ok: false, reason }) as const
      const view = viewOf(fieldOf(situation), craftOf(situation), lead + 15)
      const refusal = goal.refusal(view)
      if (refusal) return no(refusal)
      const done = goal.reached(view)
      if (done) return no('Already there · ' + done[0]!.toLowerCase() + done.slice(1))
      const plan = yield* choose(goal, view)
      if (typeof plan === 'string') return no(plan)
      const cost = costOf(plan)
      const deltaV = cost + reserve(cost)
      const short = shortage(view.craft, deltaV)
      if (short) return no(short)
      const end = plan.steps.at(-1)!.burn.after
      const legs: QuoteLeg[] = plan.steps.map(({ label, burn }) => ({
        label,
        deltaV: burn.size,
        time: burn.time,
      }))
      legs.push({ label: 'Trim allowance', deltaV: reserve(cost), time: null })
      return {
        ok: true,
        quote: { deltaV, arrival: end.epoch, legs, summary: goal.summary(view, end) },
      }
    },
    *next(situation) {
      const field = fieldOf(situation)
      home ??= field.source.body.id
      if (home !== field.source.body.id)
        return stop(`Left the first orbit · now around ${field.source.body.name}`)
      const craft = craftOf(situation)
      const view = viewOf(field, craft, lead + 15, progress)
      const { flown } = progress
      const refusal = goal.refusal(view)
      if (refusal) return stop(refusal)
      const done = goal.reached(view)
      if (done) return { kind: 'done', message: done }
      if (flown >= limit) return stop('Orbit did not settle after ' + limit + ' burns')
      let plan =
        memory && (yield* recall(goal, { ...view, earliest: craft.epoch + lead + 1 }, memory))
      const fresh = !plan && !flown
      if (memory !== null && !plan) missed++
      if (missed > chases) {
        // Take what the trims got as soon as it counts, or stop chasing.
        const near = goal.reached({ ...view, settling: true })
        return near ? { kind: 'done', message: near } : stop('Orbit keeps shifting · trims stopped')
      }
      if (!plan) {
        const chosen = yield* choose(goal, view)
        if (typeof chosen === 'string') return stop(chosen)
        plan = chosen
      }
      const cost = costOf(plan)
      const short = shortage(craft, fresh ? cost + reserve(cost) : cost)
      if (short) return stop(short)
      const { place, last, steps } = plan
      const { label, burn } = steps[0]
      const leg = towards(situation, label, burn.time, burn.deltaV, brisk)
      const left = leg.kind === 'coast' ? leg.until - craft.epoch : 0
      const checking = goal.corrects && flown > 0 && left > longCoast
      memory = leg.kind === 'coast' ? { place, last, time: burn.time } : null
      if (leg.kind === 'burn') missed = 0
      progress =
        leg.kind === 'burn'
          ? { begun: true, flown: flown + 1, settling: last, checking }
          : { ...progress, begun: true, checking }
      if (checking && leg.kind === 'coast')
        return { ...leg, label: 'Path check', until: craft.epoch + checkpoint * left }
      return leg
    },
  }
}

function coastTo(to: Apsis): AutopilotProgram {
  let home: string | null = null
  let goal: number | null = null
  const arrived = ({ field, orbit }: View) =>
    `${to === 'periapsis' ? 'Periapsis' : 'Apoapsis'} at ${height(field, radiusAt(orbit, to))}`
  /** Time of the passage, or why it will not happen. */
  function* plan(view: View): Generator<void, number | string, void> {
    const { field, craft, orbit } = view
    if (orbit.eccentricity < 1e-4) return 'A circular orbit has no apsides'
    const time = apsisPassage(view, to, view.earliest)
    if (time === null)
      return to === 'apoapsis' ? 'No apoapsis on an escape path' : 'Periapsis is already behind'
    const blocked = yield* obstacle(field, craft, time)
    return blocked ? blocked.reason : time
  }
  return {
    title: 'Coast to ' + to,
    *quote(situation) {
      const view = viewOf(fieldOf(situation), craftOf(situation), 1)
      const time = yield* plan(view)
      if (typeof time === 'string') return { ok: false, reason: time }
      const summary = arrived(view)
      const legs = [{ label: 'Coast to ' + to, deltaV: 0, time }]
      return { ok: true, quote: { deltaV: 0, arrival: time, legs, summary } }
    },
    *next(situation) {
      const view = viewOf(fieldOf(situation), craftOf(situation), 1)
      const { field, craft, orbit } = view
      const { body } = field.source
      const coast = (until: number) => ({ kind: 'coast', label: 'Coast to ' + to, until }) as const
      if (home !== null && home !== body.id)
        return { kind: 'stop', reason: `Reached ${body.name} before ${to}` }
      home = body.id
      if (goal === null) {
        const time = yield* plan(view)
        if (typeof time === 'string') return { kind: 'stop', reason: time }
        goal = time
        return coast(time)
      }
      yield
      // Other bodies bend a long coast, so the apsis comes a little early or late.
      const near = orbit.period === null ? Infinity : orbit.period / 2
      const due = apsisPassage(view, to, Math.max(craft.epoch, goal - near))
      const { position, velocity } = craft.state
      const climb = Math.abs(inner(position, velocity)) / (norm(position) * norm(velocity))
      const left = due === null ? 0 : due - craft.epoch
      const arrivedNow = goal - craft.epoch <= 1 && (climb < 2e-3 || left > near)
      // Other bodies can open the orbit on the way. Then there is no apoapsis.
      if (to === 'apoapsis' && orbit.apoapsis === null)
        return { kind: 'stop', reason: 'No apoapsis on an escape path' }
      if (left <= 1 || arrivedNow) return { kind: 'done', message: arrived(view) }
      const blocked = yield* obstacle(field, craft, due!)
      if (blocked) {
        const sunk = !blocked.moving && orbit.periapsis < field.hazard
        const low = 'Periapsis sank to ' + height(field, orbit.periapsis)
        return { kind: 'stop', reason: sunk ? low : blocked.reason }
      }
      goal = due!
      return coast(goal)
    },
  }
}

/** Without a plane there are no apsides, nor directions to burn in. */
export function noOrbit({ ship }: Situation): string | null {
  if (ship.landed) return 'On the ground'
  return radial(ship) ? 'Not in orbit · no sideways speed' : null
}

export function createOrbital(request: OrbitalRequest, bodies: readonly Body[]): AutopilotProgram {
  const program = programFor(request, bodies)
  return {
    title: program.title,
    *quote(situation) {
      const reason = noOrbit(situation)
      return reason ? { ok: false, reason } : yield* program.quote(situation)
    },
    *next(situation) {
      const reason = noOrbit(situation)
      return reason ? { kind: 'stop', reason } : yield* program.next(situation)
    },
  }
}

function programFor(request: OrbitalRequest, bodies: readonly Body[]): AutopilotProgram {
  switch (request.program) {
    case 'circularize':
      return burns('Circularize at ' + request.at, circularize(request.at))
    case 'altitude': {
      const km = grouped.format(request.altitude / 1000)
      return burns(`Change orbit to ${km} km`, changeAltitude(request.altitude))
    }
    case 'plane': {
      const { targetId } = request
      const name = bodies.find((body) => body.id === targetId)?.name ?? targetId ?? ''
      const title = targetId === null ? 'Match the equator' : 'Match the plane of ' + name
      return burns(title, matchPlane(targetId, name))
    }
    case 'coast':
      return coastTo(request.to)
  }
}
