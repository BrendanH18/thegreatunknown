import type { State, Vec3 } from '../core/contracts'
import { conic, kepler } from '../physics/kepler'
import { lambert } from '../physics/lambert'
import { cross, inner, norm, sub } from '../physics/vectors'
import { fall, fallWithin, hohmann } from './departureArcs'
import { captureCost, homeward, width, type Course } from './departureCourse'

/** A departure date worth solving properly. Impulsive, and blind to the size
 * of the spheres of influence. */
export interface Window {
  readonly departure: number
  readonly arrival: number
  readonly turn: number
  /** Departure plus capture in m/s. */
  readonly total: number
}

const turn = 2 * Math.PI
const blocks = 48

/** Next time the ship is at a place on its orbit, as close as possible to the
 * wish and never before the earliest time. */
export function nearest(course: Course, delay: number, wish: number, earliest: number) {
  const { period } = course.orbit
  const first = course.epoch + delay
  const time = first + period * Math.round((wish - first) / period)
  return time < earliest ? time + period * Math.ceil((earliest - time) / period) : time
}

/** Roughly how long the body moves on while the ship climbs out of its sphere
 * of influence. */
function exitDelay({ hop, from, to, home, periapsis }: Course) {
  const around = home.body.mu
  const other = hop === 'parent' ? periapsis : width(to)
  const { excess } = hohmann(around, width(from), other)
  return from.soi / Math.sqrt(excess * excess + (4 * from.body.mu) / from.soi)
}

interface Post {
  readonly state: State
  readonly delay: number
}

/** Evenly spaced places to burn from. */
function posts(course: Course, count: number): readonly Post[] {
  return Array.from({ length: count }, (_, i) => {
    const angle = (turn * i) / count
    return { state: course.orbit.state(angle), delay: course.orbit.delay(angle) }
  })
}

/** Size of the impulse that leaves along an excess velocity. */
function injection(course: Course, from: State, excess: Readonly<Vec3>, speed: number) {
  const { mu } = course.from.body
  const { position: p, velocity: v } = from
  const r = norm(p)
  const cosine = inner(p, excess) / (r * speed)
  const open = 1 + cosine
  if (!(open > 1e-4)) return Infinity
  const d = Math.sqrt(mu / (r * open) + (speed * speed) / 4)
  const along = (d + speed / 2) / speed
  const up = (d - speed / 2) / r
  if (d * open < (speed / 2) * (1 - cosine)) {
    // Still falling after the burn, so periapsis lies ahead.
    const spin = r * (d + speed / 2) * Math.sqrt(Math.max(0, 1 - cosine * cosine))
    const width = (spin * spin) / mu
    const e = Math.sqrt(1 + (speed * speed * width) / mu)
    if (width / (1 + e) < course.floor) return Infinity
  }
  const x = along * excess.x + up * p.x - v.x
  const y = along * excess.y + up * p.y - v.y
  const z = along * excess.z + up * p.z - v.z
  return Math.sqrt(x * x + y * y + z * z)
}

/** Impulse from a place towards a moon, with the capture it leads to. */
function direct(course: Course, from: State, there: State, seconds: number) {
  const { mu } = course.from.body
  const arc = lambert(mu, from.position, there.position, seconds, course.sense)
  if (!arc) return null
  if (inner(from.position, arc.departure) < 0) {
    const path = conic({ position: from.position, velocity: arc.departure }, mu)
    if (path.periapsis < course.floor) return null
  }
  const impulse = norm(sub(arc.departure, from.velocity))
  const approach = sub(arc.arrival, there.velocity)
  return { impulse, total: impulse + captureCost(course, inner(approach, approach)) }
}

/** Planes at the parent that are worth a look, from the moon's own. */
export const tilts = [0, -0.4, 0.4, -0.8, 0.8, -1.2, 1.2]

/** Impulsive cost of leaving at one time to arrive at another. */
export function glance(
  course: Course,
  departure: number,
  arrival: number,
  tilt: number,
): number | null {
  const { hop, home, sense, periapsis, origin, goal } = course
  const state = kepler(course.start, course.from.body.mu, departure - course.epoch)
  if (hop === 'child')
    return direct(course, state, goal(arrival), arrival - departure)?.total ?? null
  const around = home.body.mu
  const left = departure + exitDelay(course)
  const body = origin(left)
  const seconds = arrival - left
  let velocity: Vec3
  let energy: number
  if (hop === 'parent') {
    const r = norm(body.position)
    const path = fallWithin(around, r, periapsis, 0.8 * home.soi, seconds)
    if (!path) return null
    velocity = homeward(course, body.position, path.radial, path.tangential, tilt)
    energy = inner(velocity, velocity) - (2 * around) / r
  } else {
    const there = goal(arrival)
    const arc = lambert(around, body.position, there.position, seconds, sense)
    if (!arc) return null
    velocity = arc.departure
    const approach = sub(arc.arrival, there.velocity)
    energy = inner(approach, approach)
  }
  const excess = sub(velocity, body.velocity)
  return injection(course, state, excess, norm(excess)) + captureCost(course, energy)
}

type Keep = (departure: number, arrival: number, tilt: number, total: number, far: boolean) => void

/** The best impulsive departures over the search, cheapest first. Short and
 * long arcs are kept apart. Between them lies half a turn, where the plane of
 * the cruise flips, and no later descent crosses that ridge. */
export function* survey(course: Course, earliest: number): Generator<void, Window[], void> {
  const best: (Window | undefined)[][] = [[], []]
  const keep: Keep = (departure, arrival, tilt, total, far) => {
    const share = ((departure - course.epoch) / course.span) * blocks
    const block = Math.min(blocks - 1, Math.max(0, Math.floor(share)))
    const side = best[far ? 1 : 0]!
    if (total < (side[block]?.total ?? Infinity))
      side[block] = { departure, arrival, turn: tilt, total }
  }
  if (course.hop === 'child') yield* moonward(course, earliest, keep)
  else yield* outward(course, earliest, keep)
  // One entry per valley. A neighbour on the same slope adds nothing.
  return best
    .flatMap((side) =>
      Array.from(side).filter((window, i): window is Window => {
        if (!window) return false
        const before = side[i - 1]?.total ?? Infinity
        const after = side[i + 1]?.total ?? Infinity
        return window.total <= before && window.total < after
      }),
    )
    .sort((a, b) => a.total - b.total || a.departure - b.departure)
}

function* moonward(course: Course, earliest: number, keep: Keep): Generator<void, void, void> {
  const { orbit, cruise, span, epoch, goal, to } = course
  const paces = [0.42, 0.5, 0.58, 0.66, 0.75, 0.84, 0.93, 1.02, 1.12]
  const month = turn * Math.sqrt(width(to) ** 3 / (course.from.body.mu + to.body.mu))
  const step = Math.min(month, span) / 360
  const last = epoch + span
  let work = 0
  for (let arrival = earliest + paces[0]! * cruise; arrival < last + cruise; arrival += step) {
    const there = goal(arrival)
    const angle = orbit.angleOf(there.position)
    for (let sweep = 1.95; sweep < 4.4; sweep += 0.0975) {
      const place = angle - sweep
      const state = orbit.state(place)
      const delay = orbit.delay(place)
      let previous = NaN
      for (const pace of paces) {
        const wish = arrival - pace * cruise
        const departure = nearest(course, delay, wish, earliest)
        const seconds = arrival - departure
        if (departure > last || departure === previous || seconds < 0.35 * cruise) continue
        previous = departure
        const found = direct(course, state, there, seconds)
        if (found) keep(departure, arrival, 0, found.total, sweep > Math.PI)
        if (++work % 64 === 0) yield
      }
    }
  }
}

function* outward(course: Course, earliest: number, keep: Keep): Generator<void, void, void> {
  const { hop, home, origin, goal, cruise, span, sense, periapsis } = course
  const around = home.body.mu
  const places = posts(course, 36)
  const delay = exitDelay(course)
  const dates = hop === 'parent' ? 120 : 360
  const paces = Array.from({ length: 36 }, (_, i) => 0.35 * 1.045 ** i)
  let work = 0
  const cheapest = function* (date: number, velocity: Vec3) {
    const left = origin(date + delay)
    const excess = sub(velocity, left.velocity)
    const speed = norm(excess)
    let least = Infinity
    let place: Post | null = null
    for (const post of places) {
      const impulse = injection(course, post.state, excess, speed)
      if (impulse < least) {
        least = impulse
        place = post
      }
    }
    if (++work % 32 === 0) yield
    if (!place) return null
    return { impulse: least, departure: nearest(course, place.delay, date, earliest) }
  }
  for (let i = 0; i < dates; i++) {
    const date = earliest + (span * i) / dates
    const left = origin(date + delay)
    const r = norm(left.position)
    if (hop === 'parent') {
      const circle = Math.sqrt(around / r)
      for (let radial = -1.4; radial < 0.45; radial += 0.2) {
        const path = fall(around, r, periapsis, radial * circle)
        if (!path) continue
        const arrival = date + delay + path.seconds
        for (const tilt of tilts) {
          const velocity = homeward(course, left.position, path.radial, path.tangential, tilt)
          const found = yield* cheapest(date, velocity)
          const energy = inner(velocity, velocity) - (2 * around) / r
          if (found)
            keep(found.departure, arrival, tilt, found.impulse + captureCost(course, energy), false)
        }
      }
    } else
      for (const pace of paces) {
        const seconds = pace * cruise
        const arrival = date + delay + seconds
        const there = goal(arrival)
        const arc = lambert(around, left.position, there.position, seconds, sense)
        if (!arc) continue
        const found = yield* cheapest(date, arc.departure)
        const approach = sub(arc.arrival, there.velocity)
        if (found)
          keep(
            found.departure,
            arrival,
            0,
            found.impulse + captureCost(course, inner(approach, approach)),
            inner(cross(left.position, there.position), sense) < 0,
          )
      }
  }
}
