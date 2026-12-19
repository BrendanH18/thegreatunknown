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

/** Evenly spaced places to burn from. */
function posts(course: Course, count: number) {
  return Array.from({ length: count }, (_, i) => {
    const angle = (turn * i) / count
    const state = course.orbit.state(angle)
    return {
      state,
      r: norm(state.position),
      delay: course.orbit.delay(angle),
      departure: 0,
      block: 0,
    }
  })
}

/** Size of the impulse that leaves along an excess velocity. */
function injection(course: Course, from: State, excess: Readonly<Vec3>, speed: number, r: number) {
  const { mu } = course.from.body
  const { position: p, velocity: v } = from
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
  return impulse + captureCost(course, inner(approach, approach))
}

/** Planes at the parent that are worth a look, from the moon's own. */
const tilts = [0, -0.4, 0.4, -0.8, 0.8, -1.2, 1.2]

/** Cheapest impulsive departure at a given time, including the price of
 * moving the planned departure. A fall home has the same radial solution
 * for every tilt. Solve it once before comparing the planes. */
export function cheapestAt(course: Course, departure: number, arrival: number, penalty: number) {
  const { hop, home, sense, periapsis, origin, goal } = course
  const state = kepler(course.start, course.from.body.mu, departure - course.epoch)
  const best = { departure, cost: Infinity, turn: 0 }
  if (hop === 'child') {
    const cost = (direct(course, state, goal(arrival), arrival - departure) ?? Infinity) + penalty
    if (cost < best.cost) best.cost = cost
    return best
  }
  const around = home.body.mu
  const left = departure + exitDelay(course)
  const body = origin(left)
  const seconds = arrival - left
  const radius = norm(state.position)
  const consider = (velocity: Vec3, energy: number, turn: number) => {
    const excess = sub(velocity, body.velocity)
    const cost =
      injection(course, state, excess, norm(excess), radius) + captureCost(course, energy) + penalty
    if (cost < best.cost) {
      best.cost = cost
      best.turn = turn
    }
  }
  if (hop === 'parent') {
    const r = norm(body.position)
    const path = fallWithin(around, r, periapsis, 0.8 * home.soi, seconds)
    if (!path) return best
    for (const tilt of tilts) {
      const velocity = homeward(course, body.position, path.radial, path.tangential, tilt)
      consider(velocity, inner(velocity, velocity) - (2 * around) / r, tilt)
    }
  } else {
    const there = goal(arrival)
    const arc = lambert(around, body.position, there.position, seconds, sense)
    if (!arc) return best
    const approach = sub(arc.arrival, there.velocity)
    consider(arc.departure, inner(approach, approach), 0)
  }
  return best
}

type Side = (Window | undefined)[]
type Best = [Side, Side]

function blockOf(course: Course, departure: number) {
  const share = ((departure - course.epoch) / course.span) * blocks
  return Math.min(blocks - 1, Math.max(0, Math.floor(share)))
}

/** The best impulsive departures over the search, cheapest first. Short and
 * long arcs are kept apart. Between them lies half a turn, where the plane of
 * the cruise flips, and no later descent crosses that ridge. */
export function* survey(course: Course, earliest: number): Generator<void, Window[], void> {
  const best: Best = [[], []]
  if (course.hop === 'child') yield* moonward(course, earliest, best)
  else yield* outward(course, earliest, best)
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

/** Lower bound for every Lambert arc between these points. The velocity
 * change must cancel the component outside the transfer plane. In that plane
 * it must at least reach the speed needed to climb to the target's radius.
 * The target's own out-of-plane velocity also survives into the capture.
 * Leave a roundoff margin and always solve nearly collinear cases. */
function directFloor(course: Course, from: State, there: State, distance: number) {
  const r = norm(from.position)
  const plane = cross(from.position, there.position)
  const area = norm(plane)
  if (!(area > 1e-4 * r * distance)) return 0
  if (distance > 2 * r && inner(plane, course.sense) < 0) {
    // A long arc can go past half a turn by starting before periapsis
    // or ending past apoapsis. Bound both angles with the conic equation
    // cos(f) = q/r - (1 - q/r)/e. To reach R, e >= (R-r)/(R+r).
    // On the way down q must clear the floor. At the far end q <= r,
    // and only an ellipse (e < 1) can come back from beyond R.
    const q = course.floor / r
    const before = Math.acos(q - ((1 - q) * (distance + r)) / (distance - r))
    const after = Math.acos(1 - (2 * r) / distance)
    const past = Math.acos(-inner(from.position, there.position) / (r * distance))
    if (past > before + after + 1e-5) return Infinity
  }
  const up = inner(plane, from.velocity) / area
  const along = norm(cross(plane, from.velocity)) / area
  const climb = Math.sqrt(Math.max(0, 2 * course.from.body.mu * (1 / r - 1 / distance)))
  const gain = Math.max(0, climb - along)
  const approach = inner(plane, there.velocity) / area
  const margin = 1e-6 * (climb + norm(from.velocity) + norm(there.velocity))
  return Math.sqrt(up * up + gain * gain) + captureCost(course, approach * approach) - margin
}

function* moonward(course: Course, earliest: number, best: Best): Generator<void, void, void> {
  const { orbit, cruise, span, epoch, goal, to } = course
  const paces = [0.42, 0.5, 0.58, 0.66, 0.75, 0.84, 0.93, 1.02, 1.12]
  const month = turn * Math.sqrt(width(to) ** 3 / (course.from.body.mu + to.body.mu))
  const step = Math.min(month, span) / 360
  const last = epoch + span
  let work = 0
  for (let arrival = earliest + paces[0]! * cruise; arrival < last + cruise; arrival += step) {
    const there = goal(arrival)
    const angle = orbit.angleOf(there.position)
    const distance = norm(there.position)
    for (let sweep = 1.95; sweep < 4.4; sweep += 0.0975) {
      const place = angle - sweep
      const state = orbit.state(place)
      const delay = orbit.delay(place)
      const floor = directFloor(course, state, there, distance)
      const side = best[sweep > Math.PI ? 1 : 0]
      let previous = NaN
      for (const pace of paces) {
        const wish = arrival - pace * cruise
        const departure = nearest(course, delay, wish, earliest)
        const seconds = arrival - departure
        if (departure > last || departure === previous || seconds < 0.35 * cruise) continue
        previous = departure
        const block = blockOf(course, departure)
        const limit = side[block]?.total ?? Infinity
        if (!(floor >= limit)) {
          const total = direct(course, state, there, seconds) ?? Infinity
          if (total < limit) side[block] = { departure, arrival, turn: 0, total }
        }
        // Every original trial, including a proven loss, still counts.
        if (++work % 64 === 0) yield
      }
    }
  }
}

function* outward(course: Course, earliest: number, best: Best): Generator<void, void, void> {
  const { hop, home, origin, goal, cruise, span, sense, periapsis } = course
  const around = home.body.mu
  const places = posts(course, 36)
  const delay = exitDelay(course)
  const dates = hop === 'parent' ? 120 : 360
  const paces = Array.from({ length: 36 }, (_, i) => 0.35 * 1.045 ** i)
  let work = 0
  const possible: number[] = []
  const escape2 = (2 * course.from.body.mu) / course.orbit.periapsis
  const peak = Math.sqrt(
    (course.from.body.mu * (1 + course.orbit.eccentricity)) / course.orbit.periapsis,
  )
  const offer = (excess: Vec3, capture: number, arrival: number, tilt: number, side: Side) => {
    const speed = norm(excess)
    // By vis-viva the required increase in speed is smallest at periapsis.
    // Even a prograde burn there must compete in at least one possible
    // departure block. The guard leaves near ties to the full search.
    const needed = Math.sqrt(speed * speed + escape2)
    const floor = needed - peak + capture - 1e-6 * (needed + peak)
    if (possible.every((block) => floor > (side[block]?.total ?? Infinity))) return
    let least = Infinity
    let place: (typeof places)[number] | null = null
    for (const post of places) {
      const impulse = injection(course, post.state, excess, speed, post.r)
      if (impulse < least) {
        least = impulse
        place = post
      }
    }
    if (!place) return
    const total = least + capture
    const { block, departure } = place
    if (total < (side[block]?.total ?? Infinity))
      side[block] = { departure, arrival, turn: tilt, total }
  }
  for (let i = 0; i < dates; i++) {
    const date = earliest + (span * i) / dates
    const left = origin(date + delay)
    possible.length = 0
    for (const post of places) {
      post.departure = nearest(course, post.delay, date, earliest)
      post.block = blockOf(course, post.departure)
      if (!possible.includes(post.block)) possible.push(post.block)
    }
    if (hop === 'parent') {
      const r = norm(left.position)
      const circle = Math.sqrt(around / r)
      for (let radial = -1.4; radial < 0.45; radial += 0.2) {
        const path = fall(around, r, periapsis, radial * circle)
        if (!path) continue
        const arrival = date + delay + path.seconds
        for (const tilt of tilts) {
          const velocity = homeward(course, left.position, path.radial, path.tangential, tilt)
          const energy = inner(velocity, velocity) - (2 * around) / r
          offer(sub(velocity, left.velocity), captureCost(course, energy), arrival, tilt, best[0])
          if (++work % 32 === 0) yield
        }
      }
    } else
      for (const pace of paces) {
        const seconds = pace * cruise
        const arrival = date + delay + seconds
        const there = goal(arrival)
        const arc = lambert(around, left.position, there.position, seconds, sense)
        if (!arc) continue
        const approach = sub(arc.arrival, there.velocity)
        const far = inner(cross(left.position, there.position), sense) < 0
        offer(
          sub(arc.departure, left.velocity),
          captureCost(course, inner(approach, approach)),
          arrival,
          0,
          best[far ? 1 : 0],
        )
        if (++work % 32 === 0) yield
      }
  }
}
