import type { Borrowed, State, Vec3 } from '../core/contracts'
import { add, cross, inner, norm, times, unit } from './vectors'

const turn = 2 * Math.PI
/** Eccentricity below which an apse line is only rounding noise. */
const circle = 1e-9

/** (1 - cos √z)/z and (√z - sin √z)/√z³ with their hyperbolic counterparts. */
function stumpff(z: number): [number, number] {
  if (Math.abs(z) < 0.5) {
    let c = 1 / 2,
      s = 1 / 6,
      tc = c,
      ts = s
    for (let n = 4; n <= 20; n += 2) {
      tc *= -z / (n * (n - 1))
      ts *= -z / (n * (n + 1))
      c += tc
      s += ts
    }
    return [c, s]
  }
  const q = Math.sqrt(Math.abs(z))
  if (z > 0) return [(1 - Math.cos(q)) / z, (q - Math.sin(q)) / (z * q)]
  return [(1 - Math.cosh(q)) / z, (q - Math.sinh(q)) / (z * q)]
}

/** Two-body coast over any signed interval, including several revolutions.
 * The flight solver's coast() only covers short arcs. Course planning needs
 * whole transfers, so solve the universal anomaly with Laguerre's method. */
export function kepler(start: Borrowed<State>, mu: number, seconds: number): State {
  const { position: p, velocity: v } = start
  const r = norm(p)
  const root = Math.sqrt(mu)
  const sigma = inner(p, v) / root
  const alpha = 2 / r - inner(v, v) / mu
  if (!(r > 0 && mu > 0 && Number.isFinite(alpha + sigma + seconds)))
    throw new RangeError('Invalid coast')
  let dt = seconds
  if (alpha > 0) {
    const period = turn / (root * alpha * Math.sqrt(alpha))
    dt -= period * Math.round(dt / period)
  }
  if (dt === 0) return { position: { ...p }, velocity: { ...v } }
  const goal = root * dt
  let x = alpha * goal
  if (alpha <= 0) {
    // Logarithmic growth of a distant hyperbola. Before that shows, the start's
    // tangent or the cubic growth of a parabola, whichever is nearer.
    const a = -1 / alpha
    const sign = Math.sign(dt)
    const growth =
      (2 * -alpha * root * Math.abs(dt)) / (sign * sigma + Math.sqrt(a) * (1 - r * alpha))
    x =
      growth > 8
        ? sign * Math.sqrt(a) * Math.log(growth)
        : sign * Math.min(Math.abs(goal) / r, Math.cbrt(6 * Math.abs(goal)))
  }
  let previous = Infinity
  // Time always grows with x. Near a centre hit the slope almost vanishes and
  // a step can leap far past the root, so keep it inside the known bracket.
  let low = dt > 0 ? 0 : -Infinity
  let high = dt > 0 ? Infinity : 0
  for (let i = 0; i < 64; i++) {
    const z = alpha * x * x
    const [c, s] = stumpff(z)
    const u0 = 1 - z * c
    const u1 = x * (1 - z * s)
    const u2 = x * x * c
    const u3 = x * x * x * s
    const f = r * u1 + sigma * u2 + u3 - goal
    const radius = r * u0 + sigma * u1 + u2
    const slope = sigma * u0 + (1 - alpha * r) * u1
    const step = (-5 * f) / (radius + Math.sqrt(Math.abs(16 * radius * radius - 20 * f * slope)))
    const size = Math.abs(step)
    // A dive from far away cancels digits in f. Stop once its noise is reached.
    if (
      size <= 1e-13 * Math.abs(x) ||
      Math.abs(f) <= 1e-15 * Math.abs(goal) ||
      (size <= 1e-6 * Math.abs(x) && size >= previous)
    ) {
      const g = dt - u3 / root
      return {
        position: add(times(p, 1 - u2 / r), v, g),
        velocity: add(times(p, (-root * u1) / (radius * r)), v, 1 - u2 / radius),
      }
    }
    previous = size
    if (f > 0) high = x
    else low = x
    x += step
    if (Number.isFinite(low + high) && !(x > low && x < high)) x = (low + high) / 2
    if (!Number.isFinite(x)) break
  }
  throw new RangeError('Coast did not converge')
}

export interface Conic {
  readonly mu: number
  readonly radius: number
  readonly energy: number
  readonly eccentricity: number
  readonly periapsis: number
  readonly apoapsis: number | null
  readonly period: number | null
  /** Signed seconds since the nearest periapsis passage. Zero on a circle. */
  readonly sincePeriapsis: number
  readonly normal: Vec3
  /** Unit vector towards periapsis, or the current radius on a circle. */
  readonly apse: Vec3
}

/** At rest or moving straight up or down. Such a path has no plane. */
export const radial = ({ position, velocity }: Borrowed<State>) =>
  !(norm(cross(position, velocity)) > 1e-9 * norm(position) * norm(velocity))

/** Timing and geometry of a non-radial orbit, for choosing a manoeuvre. */
export function conic(state: Borrowed<State>, mu: number): Conic {
  const { position: p, velocity: v } = state
  const r = norm(p)
  const speed = norm(v)
  const h = cross(p, v)
  const momentum = norm(h)
  if (!(momentum > 1e-12 * r * speed)) throw new RangeError('Radial orbit')
  const energy = (speed * speed) / 2 - mu / r
  const shape = add(times(cross(v, h), 1 / mu), p, -1 / r)
  const e = norm(shape)
  const periapsis = (momentum * momentum) / (mu * (1 + e))
  const alpha = (-2 * energy) / mu
  const bound = alpha > 0
  // Universal anomaly since periapsis. E - e sin E would cancel next to the parabola.
  let since = 0
  if (e > circle) {
    const root = Math.sqrt(Math.abs(alpha))
    const u1 = inner(p, v) / (Math.sqrt(mu) * e)
    const x = bound
      ? Math.atan2(root * u1, 1 - (alpha * (r - periapsis)) / e) / root
      : root > 0
        ? Math.asinh(root * u1) / root
        : u1
    const z = alpha * x * x
    const [, s] = stumpff(z)
    since = (x * (periapsis * (1 - z * s) + x * x * s)) / Math.sqrt(mu)
  }
  return {
    mu,
    radius: r,
    energy,
    eccentricity: e,
    periapsis,
    apoapsis: bound ? (1 + e) / alpha : null,
    period: bound ? turn / (Math.sqrt(mu * alpha) * alpha) : null,
    sincePeriapsis: since,
    normal: times(h, 1 / momentum),
    apse: e > circle ? times(shape, 1 / e) : unit(p),
  }
}

/** Next passage strictly after a delay. Null on an outbound escape. */
export function nextPeriapsis(orbit: Conic, delay = 0): number | null {
  const { period, sincePeriapsis } = orbit
  if (period === null) return -sincePeriapsis > delay ? -sincePeriapsis : null
  return after(-sincePeriapsis, period, delay)
}

export function nextApoapsis(orbit: Conic, delay = 0): number | null {
  const { period, sincePeriapsis } = orbit
  return period === null ? null : after(period / 2 - sincePeriapsis, period, delay)
}

function after(first: number, period: number, delay: number) {
  let n = Math.floor((delay - first) / period) + 1
  // The quotient can round across a passage.
  if (first + period * (n - 1) > delay) n--
  else if (first + period * n <= delay) n++
  return first + period * n
}

/** Speed at radius r on the ellipse whose opposite apsis is at other. */
export function apsisSpeed(mu: number, r: number, other: number) {
  return Math.sqrt((2 * mu * other) / (r * (r + other)))
}

function altitudeCost(mu: number, near: number, far: number, goal: number, circular: number) {
  return (
    Math.abs(apsisSpeed(mu, near, goal) - apsisSpeed(mu, near, far)) +
    Math.abs(apsisSpeed(mu, goal, near) - circular)
  )
}

/** Ideal Δv to change altitude and circularize at the goal radius, starting at either apsis. */
export function leastAltitudeCost(mu: number, low: number, high: number, goal: number) {
  const circular = Math.sqrt(mu / goal)
  return Math.min(
    altitudeCost(mu, low, high, goal, circular),
    altitudeCost(mu, high, low, goal, circular),
  )
}
