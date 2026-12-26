import type { Borrowed, State, Vec3 } from '../core/contracts'
import { conic, kepler, nextPeriapsis, type Conic } from '../physics/kepler'
import { across, add, cross, inner, norm, sub, times, unit, vec } from '../physics/vectors'

// Conic geometry for leaving one body and meeting another. Nothing here knows
// about ships, engines or the ephemeris.

const turn = 2 * Math.PI

/** The waiting orbit, addressed by its angle from a fixed direction in its plane. */
export interface Parking {
  readonly period: number
  readonly periapsis: number
  readonly apoapsis: number
  readonly eccentricity: number
  readonly normal: Vec3
  /** Seconds per radian at periapsis, the scale for moving a burn. */
  readonly dwell: number
  state(angle: number): State
  /** Seconds in [0, period) after the epoch until the ship is at this angle. */
  delay(angle: number): number
  /** Angle of the projection of a direction into the plane. */
  angleOf(direction: Readonly<Vec3>): number
}

/** Null when the orbit is not bound. */
export function parking(start: Borrowed<State>, mu: number): Parking | null {
  const orbit = conic(start, mu)
  const { period, apoapsis, normal } = orbit
  if (period === null || apoapsis === null) return null
  // On a circle neither the apse nor the time since it means anything.
  const round = orbit.eccentricity < 1e-6
  const e = round ? 0 : orbit.eccentricity
  const since = round ? 0 : orbit.sincePeriapsis
  const ahead = round ? unit(start.position) : orbit.apse
  const side = cross(normal, ahead)
  const width = orbit.periapsis * (1 + e)
  const pace = Math.sqrt(mu / width)
  const squeeze = Math.sqrt((1 - e) / (1 + e))
  return {
    period,
    periapsis: orbit.periapsis,
    apoapsis,
    eccentricity: e,
    normal,
    dwell: orbit.periapsis / (pace * (1 + e)),
    state(angle) {
      const c = Math.cos(angle)
      const s = Math.sin(angle)
      const r = width / (1 + e * c)
      return {
        position: add(times(ahead, r * c), side, r * s),
        velocity: add(times(ahead, -pace * s), side, pace * (e + c)),
      }
    },
    delay(angle) {
      const anomaly = 2 * Math.atan2(squeeze * Math.sin(angle / 2), Math.cos(angle / 2))
      const time = ((anomaly - e * Math.sin(anomaly)) / turn) * period - since
      const left = time - period * Math.floor(time / period)
      return left < period ? left : 0
    },
    angleOf: (direction) => Math.atan2(inner(direction, side), inner(direction, ahead)),
  }
}

/** Velocity at a position whose hyperbola leaves along a given excess velocity.
 * Null when the body is in the way. */
export function escapeVelocity(
  position: Readonly<Vec3>,
  excess: Readonly<Vec3>,
  mu: number,
): Vec3 | null {
  const r = norm(position)
  const speed = norm(excess)
  if (!(speed > 0)) return null
  const open = 1 + inner(position, excess) / (r * speed)
  if (!(open > 1e-6)) return null
  const d = Math.sqrt(mu / (r * open) + (speed * speed) / 4)
  return add(times(excess, (d + speed / 2) / speed), position, (d - speed / 2) / r)
}

/** Velocity far away on a path that escapes. The inverse of escapeVelocity. */
export function asymptote(state: Borrowed<State>, mu: number): Vec3 | null {
  const { energy, eccentricity: e, apse, normal } = conic(state, mu)
  if (!(energy > 0)) return null
  const speed = Math.sqrt(2 * energy)
  return add(
    times(apse, -speed / e),
    cross(normal, apse),
    speed * Math.sqrt(Math.max(0, 1 - 1 / (e * e))),
  )
}

export interface Passage {
  /** Relative to the target, on its sphere of influence. */
  readonly position: Vec3
  /** Seconds from there to periapsis. */
  readonly lead: number
}

/** Where to enter a sphere of influence with this relative velocity so that
 * the passage has the wanted periapsis, turning as close as it can to the sense
 * of the given normal. Null when even a grazing entry falls too steeply. */
export function passage(
  velocity: Readonly<Vec3>,
  mu: number,
  soi: number,
  periapsis: number,
  normal: Readonly<Vec3>,
): Passage | null {
  const speed = norm(velocity)
  if (!(speed > 0)) return null
  const peak = Math.sqrt(speed * speed + 2 * mu * (1 / periapsis - 1 / soi))
  const offset = (periapsis * peak) / speed
  if (!(offset < 0.98 * soi)) return null
  const forward = times(velocity, 1 / speed)
  const side = add(normal, forward, -inner(normal, forward))
  const spin =
    norm(side) > 1e-6 ? unit(side) : across(Math.abs(forward.x) < 0.8 ? vec(1) : vec(0, 1), forward)
  const position = add(
    times(forward, -Math.sqrt(soi * soi - offset * offset)),
    cross(forward, spin),
    offset,
  )
  const { sincePeriapsis } = conic({ position, velocity }, mu)
  return { position, lead: -sincePeriapsis }
}

/** Seconds from periapsis out to a radius. Null for one that the path never crosses. */
export function rise(orbit: Conic, radius: number): number | null {
  const { mu, energy, eccentricity: e, periapsis, apoapsis } = orbit
  if (radius < periapsis || (apoapsis !== null && radius >= apoapsis)) return null
  if (Math.abs(e - 1) < 1e-6) {
    // The usual anomalies vanish with the energy, so time the state at the crossing.
    const swing = Math.sqrt(mu * periapsis * (1 + e)) / radius
    const climb = Math.sqrt(Math.max(0, 2 * (energy + mu / radius) - swing * swing))
    return conic({ position: vec(radius), velocity: vec(climb, swing) }, mu).sincePeriapsis
  }
  const a = -mu / (2 * energy)
  const cosine = (1 - radius / a) / e
  const rate = Math.sqrt(mu / Math.abs(a)) / Math.abs(a)
  if (energy < 0) {
    const anomaly = Math.acos(Math.max(-1, Math.min(1, cosine)))
    return (anomaly - e * Math.sin(anomaly)) / rate
  }
  const anomaly = Math.acosh(Math.max(1, cosine))
  return (e * Math.sinh(anomaly) - anomaly) / rate
}

/** Coast outwards to a radius. Null when the path never gets there. */
export function leave(start: State, mu: number, radius: number) {
  const orbit = conic(start, mu)
  const time = rise(orbit, radius)
  if (time === null) return null
  const seconds = time - orbit.sincePeriapsis
  if (!(seconds > 0)) return null
  return { state: kepler(start, mu, seconds), seconds }
}

export interface Fall {
  /** Outward. Negative falls faster than a path that starts at its apoapsis. */
  readonly radial: number
  readonly tangential: number
  readonly seconds: number
}

/** The path from radius r to a lower periapsis with a given radial speed. */
export function fall(mu: number, r: number, periapsis: number, radial: number): Fall | null {
  const gain = 2 * mu * (1 / periapsis - 1 / r)
  const tangential =
    periapsis * Math.sqrt((radial * radial + gain) / (r * r - periapsis * periapsis))
  const state = { position: vec(r), velocity: vec(radial, tangential) }
  const seconds = nextPeriapsis(conic(state, mu))
  return seconds === null || !(seconds > 0) ? null : { radial, tangential, seconds }
}

/** The same path chosen by its duration instead. It never climbs past the
 * ceiling on the way. */
export function fallWithin(
  mu: number,
  r: number,
  periapsis: number,
  ceiling: number,
  seconds: number,
): Fall | null {
  if (!(seconds > 0 && r > 1.01 * periapsis && ceiling > r)) return null
  const share = periapsis ** 2 / (r * r - periapsis * periapsis)
  const fastest = 2 * mu * (1 / r - 1 / (periapsis + ceiling))
  const gain = 2 * mu * (1 / periapsis - 1 / r)
  let low = -Math.max(6 * Math.sqrt(mu / r), (2 * r) / seconds)
  let high = Math.sqrt(Math.max(0, (fastest - share * gain) / (1 + share)))
  const goal = Math.log(seconds)
  const error = (path: Fall | null) => (path ? Math.log(path.seconds) - goal : NaN)
  let below = error(fall(mu, r, periapsis, low))
  let above = error(fall(mu, r, periapsis, high))
  if (!(below < 0 && above > 0)) return null
  // Regula falsi with the Illinois weight. The duration grows monotonically.
  for (let i = 0; i < 60; i++) {
    const radial = (low * above - high * below) / (above - below)
    const path = fall(mu, r, periapsis, radial)
    const miss = error(path)
    if (!path || Number.isNaN(miss)) return null
    if (Math.abs(miss) < 1e-11 || high - low < 1e-9) return path
    if (miss < 0) {
      low = radial
      below = miss
      above /= 2
    } else {
      high = radial
      above = miss
      below /= 2
    }
    if (i % 8 === 7) {
      // Bisect now and then so that a lopsided bracket still closes.
      const middle = (low + high) / 2
      const halfway = error(fall(mu, r, periapsis, middle))
      if (halfway < 0) {
        low = middle
        below = halfway
      } else {
        high = middle
        above = halfway
      }
    }
  }
  return null
}

/** Duration and speed change of the cotangential transfer between two circles. */
export function hohmann(mu: number, from: number, to: number) {
  const a = (from + to) / 2
  return {
    seconds: Math.PI * Math.sqrt(a ** 3 / mu),
    excess: Math.abs(Math.sqrt((mu * to) / (from * a)) - Math.sqrt(mu / from)),
  }
}

const apply = (rows: readonly Vec3[], v: Vec3): Vec3 =>
  vec(inner(rows[0]!, v), inner(rows[1]!, v), inner(rows[2]!, v))

/** Broyden's method in three unknowns, for a remainder that shrinks nearly one
 * for one with them. Needs no derivatives, so one trial per round suffices. */
export function createSecant() {
  let inverse = [vec(1), vec(0, 1), vec(0, 0, 1)]
  let last: { left: Vec3; step: Vec3 } | null = null
  return {
    /** Keep the slope but not the last point, after the goal has moved. */
    restart() {
      last = null
    },
    /** Start again from a measured slope, given as the rows of its inverse. */
    seed(rows: readonly Vec3[]) {
      inverse = rows.map((row) => ({ ...row }))
      last = null
    },
    step(left: Vec3, limit: number): Vec3 {
      if (last) {
        const { step } = last
        const moved = apply(inverse, sub(left, last.left))
        const scale = inner(step, moved)
        if (Math.abs(scale) > 1e-9 * norm(step) * norm(moved)) {
          const row = add(add(times(inverse[0]!, step.x), inverse[1]!, step.y), inverse[2]!, step.z)
          const off = times(add(step, moved), -1 / scale)
          inverse = [
            add(inverse[0]!, row, off.x),
            add(inverse[1]!, row, off.y),
            add(inverse[2]!, row, off.z),
          ]
        }
      }
      const move = apply(inverse, left)
      const length = norm(move)
      const step = length > limit ? times(move, limit / length) : move
      last = { left, step }
      return step
    },
  }
}

/** A cost that may take a few slices to work out. */
export type Cost = (x: readonly number[]) => Generator<void, number, void>

/** Nelder and Mead's simplex, for a handful of smooth variables. Infeasible
 * points cost Infinity. Ends once both the costs and the points agree. */
export function* minimise(
  cost: Cost,
  start: readonly number[],
  steps: readonly number[],
  tolerance: number,
  limit: number,
): Generator<void, void, void> {
  const size = start.length
  const points: { x: readonly number[]; y: number }[] = []
  let used = 0
  const measure = function* (x: readonly number[]) {
    used++
    const y = yield* cost(x)
    yield
    return { x, y }
  }
  for (let i = 0; i <= size; i++)
    points.push(yield* measure(start.map((v, j) => (j === i - 1 ? v + steps[j]! : v))))
  while (used < limit) {
    // A stable sort, so ties always fall the same way.
    points.sort((a, b) => (a.y === b.y ? 0 : a.y - b.y))
    const worst = points[size]!
    const next = points[size - 1]!
    const best = points[0]!
    if (best.y === Infinity) return
    // Two points either side of the minimum may cost the same.
    const close = points.every(({ x }) =>
      x.every((v, j) => Math.abs(v - best.x[j]!) < 0.05 * steps[j]!),
    )
    if (worst.y - best.y < tolerance && close) return
    const centre = start.map((_, j) => {
      let sum = 0
      for (let i = 0; i < size; i++) sum += points[i]!.x[j]!
      return sum / size
    })
    const along = (scale: number) => centre.map((v, j) => v + scale * (v - worst.x[j]!))
    const mirror = yield* measure(along(1))
    if (mirror.y < best.y) {
      const far = yield* measure(along(2))
      points[size] = far.y < mirror.y ? far : mirror
    } else if (mirror.y < next.y) points[size] = mirror
    else {
      const near = yield* measure(along(mirror.y < worst.y ? 0.5 : -0.5))
      if (near.y < Math.min(worst.y, mirror.y)) points[size] = near
      else
        for (let i = 1; i <= size; i++)
          points[i] = yield* measure(points[i]!.x.map((v, j) => (v + best.x[j]!) / 2))
    }
  }
}
