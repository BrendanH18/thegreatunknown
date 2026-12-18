import type { Situation } from '../core/contracts'
import { norm, sub } from '../physics/vectors'
import { minimise } from './departureArcs'
import {
  captureCost,
  fly,
  hintOf,
  obstruction,
  plot,
  recall,
  runUp,
  type Course,
  type Flight,
} from './departureCourse'
import { glance, nearest, survey, tilts, type Window } from './departureSurvey'
import { approach, lead } from './legs'
import type { RoutePlan, RouteResult } from './route'

/** Delta-v worth paying to save the whole length of a search. */
const impatience = 0.02
/** A route that meets another moon is only flown when it is this much cheaper. */
const detour = 600
const number = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 })

function planOf(course: Course, flight: Flight): RoutePlan {
  return {
    hop: course.hop,
    fromId: course.from.body.id,
    targetId: course.to.body.id,
    departure: flight.departure,
    deltaV: flight.deltaV,
    arrival: flight.arrival,
    excess: flight.excess,
  }
}

const total = (flight: Flight) => flight.size + flight.capture

/** Search departure windows from the current orbit. `budget` is the delta-v
 * that may be spent on departure plus capture. */
export function* searchDeparture(
  situation: Situation,
  targetId: string,
  budget: number,
): Generator<void, RouteResult, void> {
  const course = plot(situation, targetId)
  if (typeof course === 'string') return { ok: false, reason: course }
  const { epoch, span, orbit } = course
  const { period } = orbit
  const notice = epoch + lead + approach
  const windows = yield* survey(course, notice + runUp(course, 4000))
  const first = windows[0]
  if (!first) return { ok: false, reason: 'No route to ' + course.to.body.name + ' from here' }
  const price = (impatience * first.total) / span
  // Lean towards the affordable side, or a descent ends right on the edge.
  const worth = (spent: number, arrival: number) =>
    spent + 2 * Math.max(0, spent - budget + 1) + price * (arrival - epoch)
  const ranked = windows
    .map((window) => ({ window, cost: worth(window.total, window.arrival) }))
    .sort((a, b) => a.cost - b.cost || a.window.departure - b.window.departure)

  let choice: Flight | null = null
  let least = Infinity
  let cheapest = Infinity
  let passing = ''
  const offer = (flight: Flight, blocked: boolean) => {
    const spent = total(flight)
    cheapest = Math.min(cheapest, spent)
    const beyond = spent > budget ? 1e6 : 0
    const cost = worth(spent, flight.arrival) + flight.strain + beyond + (blocked ? detour : 0)
    if (cost < least) {
      least = cost
      choice = flight
    }
  }
  for (const { window, cost } of ranked.slice(0, 16)) {
    // The survey may be off by a fifth among moons. Skip what cannot catch up.
    if (cost > 1.5 * least) continue
    const flight = yield* polish(course, window, notice, worth)
    if (!flight) continue
    const obstacle = yield* obstruction(course, flight)
    const pause = obstacle?.pause
    if (pause === null) {
      passing = obstacle!.body.name
      continue
    }
    offer(flight, pause !== undefined)
    if (pause === undefined) continue
    // Let the moon in the way move on, or go before it gets there.
    for (const side of [1, -1, 2, -2]) {
      const shift = period * (Math.round((side * pause) / period) || side)
      const start = {
        ...flight,
        departure: flight.departure + shift,
        arrival: flight.arrival + shift,
      }
      const other = yield* tune(course, start, createTrial(course, notice, worth))
      if (!other || (yield* obstruction(course, other))) continue
      offer(other, false)
      break
    }
  }
  if (!choice) {
    const reason = passing
      ? `${passing} passes too close before any departure · change the orbit first`
      : `No route to ${course.to.body.name} from here`
    return { ok: false, reason }
  }
  if (total(choice) > budget) {
    const needs = number.format(Math.ceil(cheapest / 10) * 10)
    const have = number.format(Math.max(0, Math.floor(budget)))
    // The budget is what is left after the reserve and the correction
    // allowance, so it is less than the ship's whole Δv. Say so.
    return { ok: false, reason: `Needs ${needs} m/s · ${have} available after margins` }
  }
  return { ok: true, plan: planOf(course, choice) }
}

type Worth = (spent: number, arrival: number) => number

/** Flies trial departures and remembers the best. */
function createTrial(course: Course, notice: number, worth: Worth) {
  // A descent may otherwise slide into a window beyond the promised wait.
  const last = notice + course.span + course.orbit.period
  let least = Infinity
  return {
    best: null as Flight | null,
    *cost(departure: number, arrival: number, turn: number) {
      if (departure > last) return Infinity
      const hint = this.best && hintOf(course, this.best)
      const flight = yield* fly(course, departure, arrival, turn, hint)
      if (!flight || departure - runUp(course, flight.size) < notice) return Infinity
      const cost = worth(total(flight), arrival) + flight.strain
      if (cost < least) {
        least = cost
        this.best = flight
      }
      return cost
    },
  }
}

type Trial = ReturnType<typeof createTrial>

/** Bring one window to its best real burn. */
function* polish(
  course: Course,
  window: Window,
  notice: number,
  worth: Worth,
): Generator<void, Flight | null, void> {
  const { period, dwell } = course.orbit
  const cruise = window.arrival - window.departure
  const tilted = course.hop === 'parent'
  const trial = createTrial(course, notice, worth)
  // Place on the orbit, date, arrival. The orbit is usually far shorter than
  // the window, so let the date choose the revolution.
  const early = notice + runUp(course, window.total / 2)
  const when = (place: number, date: number) => nearest(course, place - course.epoch, date, early)
  // Half a turn away from the target no plane holds the cruise. The survey may
  // end up right beside it, so try a little earlier and later as well.
  // A large moon takes long to leave, and the way down from it may need far
  // longer than the survey thought.
  for (const shift of [0, -0.05, 0.05, -0.12, 0.12, ...(tilted ? [0.25, 0.4, 0.6] : [])]) {
    const arrival = window.arrival + shift * cruise
    yield* minimise(
      (x) => trial.cost(when(x[0]!, x[1]!), x[2]!, tilted ? x[3]! : 0),
      [window.departure, window.departure, arrival, ...(tilted ? [window.turn] : [])],
      [
        0.16 * dwell,
        Math.max(0.04 * cruise, 0.7 * period),
        0.03 * cruise,
        ...(tilted ? [0.3] : []),
      ],
      0.5,
      160,
    )
    if (trial.best) return yield* tune(course, trial.best, trial)
  }
  return null
}

/** Settle the last metres per second within one revolution. */
function* tune(course: Course, start: Flight, trial: Trial): Generator<void, Flight | null, void> {
  const tilted = course.hop === 'parent'
  const cruise = start.arrival - start.departure
  yield* minimise(
    (x) => trial.cost(x[0]!, x[1]!, tilted ? x[2]! : 0),
    [start.departure, start.arrival, ...(tilted ? [start.turn] : [])],
    [0.03 * course.orbit.dwell, 0.004 * cruise, ...(tilted ? [0.05] : [])],
    0.01,
    80,
  )
  return trial.best
}

/** Solve the same departure again from a newer state, without a new search.
 * Holds the arrival and the revolution unless moving them clearly pays, so
 * refining a refined plan returns the same departure. */
export function* refineDeparture(
  situation: Situation,
  plan: RoutePlan,
): Generator<void, RoutePlan | null, void> {
  const course = plot(situation, plan.targetId)
  if (typeof course === 'string' || course.from.body.id !== plan.fromId) return null
  const { epoch, orbit } = course
  const { period, dwell } = orbit
  const size = norm(plan.deltaV)
  const planned = size + captureCost(course, plan.excess * Math.abs(plan.excess))
  // Some slack, in case the burn grows. Not for a plan that already fits.
  const ready = plan.departure - runUp(course, size) >= epoch + lead
  const early = Math.min(
    epoch + lead + 1 + runUp(course, 1.05 * size),
    ready ? plan.departure : Infinity,
  )
  // Nobody about to burn wants to wait another revolution for a little less.
  const stay = (departure: number) => {
    const shift = Math.abs(departure - plan.departure) / period
    return impatience * size * shift + (ready && shift > 0.5 ? 0.1 * planned : 0)
  }

  const known = recall(course, plan.departure, plan.deltaV)
  let hint = known?.hint ?? null
  let best: Flight | null = null
  let least = Infinity
  const consider = function* (time: number, arrival: number, turn: number) {
    const departure = Math.max(time, early)
    const flight = yield* fly(course, departure, arrival, turn, hint)
    if (!flight || departure - runUp(course, flight.size) < epoch + lead) return Infinity
    // The plane of a fall home hardly matters. Keep the one already announced.
    const swing = 0.02 * norm(sub(flight.deltaV, plan.deltaV))
    const cost = total(flight) + flight.strain + stay(departure) + swing
    if (cost < least) {
      least = cost
      best = flight
      hint = hintOf(course, flight)
    }
    return cost
  }

  const places = 48
  const tilted = course.hop === 'parent'
  const glimpse = (departure: number) => {
    let start = { cost: Infinity, departure, turn: 0 }
    for (const turn of tilted ? tilts : [0]) {
      const cost = (glance(course, departure, plan.arrival, turn) ?? Infinity) + stay(departure)
      if (cost < start.cost) start = { cost, departure, turn }
    }
    return start
  }
  // Try the present time first, then the most promising place on the orbit. A
  // departure squeezed against the clock also competes with the next one.
  const here = glimpse(Math.max(early, plan.departure))
  let there = here
  let after = here
  for (let i = 0; i < places; i++) {
    const delay = orbit.delay((2 * Math.PI * i) / places)
    const start = glimpse(nearest(course, delay, plan.departure, early))
    if (start.cost < there.cost) there = start
    const next = start.departure > here.departure + period / 4
    if (!ready && next && (after === here || start.cost < after.cost)) after = start
    if (i % 4 === 3) yield
  }
  const usual = known ? { ...here, turn: known.turn } : here
  for (const start of new Set([usual, there, after]))
    yield* minimise(
      (x) => consider(x[0]!, plan.arrival, tilted ? x[1]! : 0),
      [start.departure, ...(tilted ? [start.turn] : [])],
      [0.1 * dwell, ...(tilted ? [0.1] : [])],
      0.002,
      60,
    )
  if (!(least < 1.02 * planned + 5)) {
    const held = best as Flight | null
    const departure = (held ?? there).departure
    const cruise = plan.arrival - departure
    for (const shift of held ? [0] : [0, 0.03, -0.03, 0.1]) {
      yield* minimise(
        (x) => consider(x[0]!, x[1]!, tilted ? x[2]! : 0),
        [departure, plan.arrival + shift * cruise, ...(tilted ? [held?.turn ?? 0] : [])],
        [0.1 * dwell, 0.02 * cruise, ...(tilted ? [0.1] : [])],
        0.01,
        100,
      )
      if (best) break
    }
  }
  const chosen = best as Flight | null
  if (!chosen) return null
  if (plan.departure >= early)
    for (const tilt of new Set([usual.turn, chosen.turn])) {
      const same = yield* fly(course, plan.departure, chosen.arrival, tilt, hint)
      if (same && total(same) + same.strain < total(chosen) + chosen.strain + 0.05)
        return planOf(course, same)
    }
  return planOf(course, chosen)
}
