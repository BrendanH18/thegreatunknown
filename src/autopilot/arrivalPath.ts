import type { Borrowed, GravitySource, State, Vec3 } from '../core/contracts'
import { propagate } from '../physics/conics'
import { empty } from '../physics/integration'
import { conic, kepler, nextPeriapsis, radial } from '../physics/kepler'
import { across, add, aside, cross, inner, norm, sub, times, unit, vec } from '../physics/vectors'

// Patched-conic prediction of what a coast does at its target, and the
// smallest push that puts its periapsis somewhere better.

/** Seconds until an orbit next climbs through a radius. Zero when already
 * above and outbound. Null when its apoapsis stays below. */
export function climbTime(state: Borrowed<State>, mu: number, radius: number): number | null {
  const orbit = conic(state, mu)
  const { energy, eccentricity: e, sincePeriapsis } = orbit
  if (orbit.apoapsis !== null && orbit.apoapsis <= radius) return null
  const a = -mu / (2 * energy)
  const cosine = (1 - radius / a) / e
  const rate = Math.sqrt(mu / Math.abs(a)) / Math.abs(a)
  const anomaly =
    energy < 0 ? Math.acos(Math.max(-1, Math.min(1, cosine))) : Math.acosh(Math.max(1, cosine))
  const climb = energy < 0 ? anomaly - e * Math.sin(anomaly) : e * Math.sinh(anomaly) - anomaly
  return Math.max(0, climb / rate - sincePeriapsis)
}

/** Root of a continuous function with opposite signs at both ends. */
function between(f: (t: number) => number, a: number, b: number) {
  let left = f(a)
  let right = f(b)
  for (let i = 0; i < 60 && Math.abs(b - a) > 1e-6; i++) {
    // Regula falsi with the Illinois halving, and a bisection every third round.
    const t = i % 3 === 2 ? (a + b) / 2 : b - (right * (b - a)) / (right - left)
    const value = f(t)
    if (value === 0) return t
    if (value > 0 === right > 0) left /= 2
    else {
      a = b
      left = right
    }
    b = t
    right = value
  }
  return b
}

/** A path that comes this near to a body is bent by it. The flight slows down
 * here, too. */
export const nearby = ({ body, soi }: GravitySource) => 1.25 * Math.max(soi, body.radius)

export interface Passage {
  /** Entry into the target's sphere of influence, else the first pass nearby,
   * else closest approach. */
  readonly time: number
  readonly entered: boolean
  /** Relative to the target at that time. */
  readonly state: State
}

/** First arrival at a target along a coast about the parent they share. A ship
 * on its way out from the target is not arriving, even inside its sphere. */
export function passage(
  start: Borrowed<State>,
  epoch: number,
  parent: GravitySource,
  target: GravitySource,
  until: number,
): Passage {
  const { mu } = parent.body
  const { body, soi } = target
  const moving = empty()
  // The ephemeris conic of one body, without restamping the whole system.
  const at = (time: number): State => {
    const ship = kepler(start, mu, time - epoch)
    propagate(body.orbit!, mu + body.mu, time, moving)
    return {
      position: sub(ship.position, moving.position),
      velocity: sub(ship.velocity, moving.velocity),
    }
  }
  const gap = (s: State) => norm(s.position) - soi
  const opening = (s: State) => inner(s.position, s.velocity)
  let time = epoch
  let state = at(time)
  let leaving = opening(state) >= 0
  if (gap(state) <= 0 && !leaving) return { time, entered: true, state }
  let best: Passage = { time, entered: false, state }
  const cap = Math.max(1, (until - epoch) / 48)
  while (time < until) {
    const stride = (0.3 * (Math.max(0, gap(state)) + 0.2 * soi)) / norm(state.velocity)
    const later = Math.min(until, time + Math.min(cap, stride))
    const next = at(later)
    if (leaving) {
      leaving = opening(next) >= 0
      time = later
      state = next
      if (!leaving) {
        best = { time, entered: gap(state) <= 0, state }
        if (best.entered) return best
      }
      continue
    }
    let low = later
    let lowest = next
    if (opening(state) < 0 && opening(next) > 0) {
      low = between((t) => opening(at(t)), time, later)
      lowest = at(low)
    }
    if (gap(lowest) <= 0) {
      const entry = between((t) => gap(at(t)), time, low)
      return { time: entry, entered: true, state: at(entry) }
    }
    if (gap(lowest) < gap(best.state)) best = { time: low, entered: false, state: lowest }
    // What follows a close pass is not the path that this coast predicts.
    if (low < later && norm(lowest.position) < nearby(target)) return best
    time = later
    state = next
  }
  return best
}

/** Seconds until a coast about the parent is at least this far from one of its
 * moons. Zero when it already is, null when it does not get there in time. */
export function recede(
  start: Borrowed<State>,
  epoch: number,
  parent: GravitySource,
  moon: GravitySource,
  distance: number,
  until: number,
): number | null {
  const { mu } = parent.body
  const moving = empty()
  const apart = (time: number) => {
    const ship = kepler(start, mu, time - epoch)
    propagate(moon.body.orbit!, mu + moon.body.mu, time, moving)
    return {
      gap: distance - norm(sub(ship.position, moving.position)),
      speed: norm(sub(ship.velocity, moving.velocity)),
    }
  }
  let time = epoch
  let inside = epoch
  for (let i = 0; i < 200 && time <= until; i++) {
    const { gap, speed } = apart(time)
    if (gap <= 0) {
      if (time === epoch) return 0
      // Stepped past it. Close in on the crossing to a second.
      for (let j = 0; j < 40 && time - inside > 1; j++) {
        const middle = (inside + time) / 2
        if (apart(middle).gap <= 0) time = middle
        else inside = middle
      }
      return time - epoch
    }
    inside = time
    time += Math.max(60, (1.05 * gap) / speed)
  }
  return null
}

/** Where a moon that the ship is leaving lets go of it. The conic about the
 * parent forgets the moon at the edge. The flight does not, as long as it is
 * nearby. An escape so slow that it falls back before this distance is `caught`,
 * with the state relative to the moon as it enters the sphere again. Null for
 * one that does neither within a turn of the moon. */
export function release(
  start: Borrowed<State>,
  epoch: number,
  parent: GravitySource,
  moon: GravitySource,
  distance: number,
): { readonly state: State; readonly time: number; readonly caught: boolean } | null {
  const { mu } = parent.body
  const { body, soi } = moon
  let free: ReturnType<typeof release> = null
  const own = body.mu
  const moving = empty()
  const until = epoch + 2 * Math.PI * Math.sqrt(body.orbit!.periapsis ** 3 / mu)
  propagate(body.orbit!, mu + own, epoch, moving)
  let offset = sub(start.position, moving.position)
  let velocity = sub(start.velocity, moving.velocity)
  // Relative to the moon there is its own pull and the parent's tide.
  const pull = () => {
    const ship = add(moving.position, offset)
    const tide = add(
      times(ship, -mu / norm(ship) ** 3),
      moving.position,
      mu / norm(moving.position) ** 3,
    )
    return add(tide, offset, -own / norm(offset) ** 3)
  }
  let force = pull()
  const edge = Math.min(nearby(moon), distance)
  for (let time = epoch, i = 0; time < until && i < 1000; i++) {
    const r = norm(offset)
    if (!free && r >= edge) {
      const state = {
        position: add(moving.position, offset),
        velocity: add(moving.velocity, velocity),
      }
      free = { state, time, caught: false }
    }
    if (r >= distance) return free
    if (r < soi && inner(offset, velocity) < 0)
      return { state: { position: offset, velocity }, time, caught: true }
    const speed = norm(velocity)
    // Past the edge the flight no longer feels the moon. Do not step over it.
    const most = free ? Infinity : Math.max(1, (edge - r) / speed)
    const step = Math.min(most, 0.03 * Math.min(r / speed, Math.sqrt(r ** 3 / own)))
    time += step
    const half = add(velocity, force, step / 2)
    offset = add(offset, half, step)
    propagate(body.orbit!, mu + own, time, moving)
    force = pull()
    velocity = add(half, force, step / 2)
  }
  return null
}

/** Seconds to the next periapsis around a body. Zero when there is none to come. */
export function fall(state: Borrowed<State>, mu: number) {
  // Straight at the centre a conic has no plane. Near enough.
  if (radial(state)) return norm(state.position) / norm(state.velocity)
  return nextPeriapsis(conic(state, mu)) ?? 0
}

/** Squared excess speed. Negative while loosely bound to the target. */
export function surplus({ position, velocity }: Borrowed<State>, mu: number) {
  return inner(velocity, velocity) - (2 * mu) / norm(position)
}

/** The same for a state that a coast about the parent leads to. The flight
 * already feels the target's pull from `nearby` on, and that coast does not. */
export function arriving({ position, velocity }: Borrowed<State>, target: GravitySource) {
  const from = Math.max(norm(position), nearby(target))
  return inner(velocity, velocity) - (2 * target.body.mu) / from
}

/** Excess speed from its signed square. Negative on a path that is bound to the
 * target all along, like every way down from a moon to its planet. */
export function excessOf(free: number) {
  return Math.sign(free) * Math.sqrt(Math.abs(free))
}

/** Periapsis of the path around a target from any point on it. Well defined
 * right through the centre, where the flight geometry of conic() is not. */
export function lowest({ position, velocity }: Borrowed<State>, mu: number) {
  const h = norm(cross(position, velocity))
  const energy = surplus({ position, velocity }, mu)
  return (h * h) / (mu + Math.sqrt(Math.max(0, mu * mu + energy * h * h)))
}

/** Least delta-v that leads to this periapsis, in any plane. `reach` returns the
 * state near the target, at entry or closest approach, after a given push.
 *
 * Periapsis itself is a useless measure near an impact, where its slope
 * vanishes. Steer the miss vector across the line of flight instead, which is
 * close to linear in the push, towards a circle of the right size. */
export function* aim(
  reach: (deltaV: Vec3) => State,
  mu: number,
  goal: number,
  pole: Readonly<Vec3>,
  step: number,
): Generator<void, Vec3 | null, void> {
  // Miss distance that gives this periapsis at the speed of approach.
  const size = (s: State) => {
    const speed = norm(s.velocity)
    return (goal * Math.sqrt(Math.max(0, surplus(s, mu) + (2 * mu) / goal))) / speed
  }
  let x = vec()
  let previous = x
  let last = Infinity
  let side: Vec3 | null = null
  for (let round = 0; round < 24; round++) {
    const base = reach(x)
    yield
    const fast = norm(base.velocity)
    if (!(fast > 0 && Number.isFinite(fast))) return null
    const along = unit(base.velocity)
    const i = aside(along)
    const j = cross(along, i)
    const read = (s: State, towards: Vec3): [number, number] => {
      // Position across the new line of flight, less the wanted miss.
      const axis = unit(s.velocity)
      const miss = add(s.position, axis, -inner(s.position, axis))
      const error = add(miss, across(towards, axis), -size(s))
      return [inner(error, i), inner(error, j)]
    }
    if (side) {
      const error = Math.hypot(...read(base, side))
      if (error <= 1e-4 * goal) return x
      if (error > 1.5 * last) {
        x = times(add(x, previous), 0.5)
        continue
      }
      last = error
    }
    // Rows of the sensitivity of the miss vector to the push.
    const toward: Vec3 = side ?? i
    const [p, q] = read(base, toward)
    const rows = [vec(), vec()] as const
    for (const axis of ['x', 'y', 'z'] as const) {
      const push = vec()
      push[axis] = step
      const [a, b] = read(reach(add(x, push)), toward)
      rows[0][axis] = (a - p) / step
      rows[1][axis] = (b - q) / step
      yield
    }
    const [u, v] = rows
    const uu = inner(u, u)
    const uv = inner(u, v)
    const vv = inner(v, v)
    const det = uu * vv - uv * uv
    if (!(det > 1e-12 * uu * vv)) return null
    const offset = [inner(u, x), inner(v, x)] as const
    const miss = add(base.position, along, -inner(base.position, along))
    const wanted = size(base)
    /** Smallest whole push that the linear model sends to this side. */
    const solve = (cosine: number, sine: number): Vec3 => {
      const a = offset[0] - inner(miss, i) + wanted * cosine
      const b = offset[1] - inner(miss, j) + wanted * sine
      return add(times(u, (vv * a - uv * b) / det), v, (uu * b - uv * a) / det)
    }
    if (round < 3) {
      const north = [inner(i, pole), inner(j, pole)] as const
      const backwards = (angle: number) => Math.sin(angle) * north[0] < Math.cos(angle) * north[1]
      // Going round with the planets is worth a few metres per second.
      const price = (angle: number) =>
        norm(solve(Math.cos(angle), Math.sin(angle))) + (backwards(angle) ? 5 : 0)
      const degree = Math.PI / 180
      let best = 0
      let cheapest = Infinity
      for (let k = 0; k < 360; k++) {
        const cost = price(k * degree)
        if (cost < cheapest) {
          cheapest = cost
          best = k * degree
        }
      }
      // Far out the circle is wide, and half a degree off it is a plane
      // change of tens of metres per second. A near polar orbit keeps its
      // degree of margin from turning backwards.
      const sense = backwards(best)
      let low = best - degree
      let high = best + degree
      if (backwards(low) === sense && backwards(high) === sense) {
        for (let k = 0; k < 40; k++) {
          const a = (2 * low + high) / 3
          const b = (low + 2 * high) / 3
          if (price(a) < price(b)) high = b
          else low = a
        }
        if (price((low + high) / 2) < cheapest) best = (low + high) / 2
      }
      side = add(times(i, Math.cos(best)), j, Math.sin(best))
      last = Infinity
    }
    const flat = across(side!, along)
    previous = x
    // The model only holds for small turns of the path.
    const move = sub(solve(inner(flat, i), inner(flat, j)), x)
    x = add(x, move, Math.min(1, (0.3 * fast) / norm(move)))
  }
  return null
}
