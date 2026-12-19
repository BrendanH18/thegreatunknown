import { kepler, nextApoapsis, nextPeriapsis, type Conic } from '../physics/kepler'
import { add, inner, norm, sub } from '../physics/vectors'
import { nearby } from './arrivalPath'
import type { Course, Stretch } from './departureCourse'

/** Prove the cruise cannot have an early encounter. A failed bound says
 * nothing about the flight, so the caller still runs the full passage search.
 * Never use the sampled points here as an estimate of the actual entry. */
export function clearBefore(
  { home, to, goal }: Course,
  { state, from, until }: Stretch,
  orbit: Conic,
  cutoff: number,
) {
  const shape = to.body.orbit
  const { apoapsis, period } = orbit
  if (
    !shape ||
    !(shape.eccentricity < 1) ||
    !period ||
    !apoapsis ||
    !(from < cutoff && cutoff < until && until - from < period)
  )
    return false
  const { mu } = home.body
  const low = from + nextPeriapsis(orbit)!
  const high = from + nextApoapsis(orbit)!
  const innerRadius = shape.periapsis
  const outer = (innerRadius * (1 + shape.eccentricity)) / (1 - shape.eccentricity)
  // Give the full solver all near ties and poorly conditioned orbits.
  const pad = 1e-6 * (outer + apoapsis)
  const reach = nearby(to) + pad
  const pull = (mu + to.body.mu) / innerRadius ** 2
  function sample(time: number) {
    const ship = time === from ? state : kepler(state, mu, time - from)
    const target = goal(time)
    const offset = sub(ship.position, target.position)
    return {
      time,
      radius: norm(ship.position),
      offset,
      distance: norm(offset),
      velocity: sub(ship.velocity, target.velocity),
    }
  }
  type Point = ReturnType<typeof sample>
  // Less than one revolution, so each apsis occurs at most once.
  const minimum = (a: Point, b: Point) =>
    low >= a.time && low <= b.time ? orbit.periapsis : Math.min(a.radius, b.radius)
  const acceleration = (a: Point, b: Point) => pull + mu / minimum(a, b) ** 2
  // A subdivision limit only caps this shortcut's overhead.
  const apart = (a: Point, b: Point, depth: number): boolean => {
    if (!(a.distance > reach && b.distance > reach)) return false
    const maximum = high >= a.time && high <= b.time ? apoapsis : Math.max(a.radius, b.radius)
    if (maximum < innerRadius - reach || minimum(a, b) > outer + reach) return true
    // A curve with |acceleration| <= A stays within A dt² / 8 of its
    // straight chord. Check the whole chord, including its closest point.
    const chord = sub(b.offset, a.offset)
    const fraction = Math.min(1, Math.max(0, -inner(a.offset, chord) / inner(chord, chord)))
    const distance = norm(add(a.offset, chord, fraction))
    const dt = b.time - a.time
    if (distance > reach + (acceleration(a, b) * dt * dt) / 8) return true
    if (!depth) return false
    const middle = sample((a.time + b.time) / 2)
    return apart(a, middle, depth - 1) && apart(middle, b, depth - 1)
  }

  const cut = sample(cutoff)
  if (!(cut.distance > to.soi + pad)) return false
  if (cut.distance > reach) return apart(sample(from), cut, 5)

  // Already nearby, as on a lunar transfer. If separation is strictly
  // decreasing through the end, neither entry nor closest approach can
  // precede the cutoff. Bound d(p·v)/dt = |v|² + p·a from below by -|p|A.
  const last = sample(cutoff - (until - cutoff))
  const end = sample(until)
  const dt = until - last.time
  const bound = acceleration(last, end)
  const speed = norm(end.velocity)
  const farthest = end.distance + dt * (speed + (bound * dt) / 2)
  return (
    end.distance + pad < cut.distance &&
    inner(end.offset, end.velocity) + dt * bound * farthest < -pad * speed &&
    apart(sample(from), last, 5)
  )
}
