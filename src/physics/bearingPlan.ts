import type { Burn, Flight } from '../core/contracts'
import { burnVector, engineExhaust, scheduleBurn } from '../ship/burn'
import { apsisSpeed, conic, kepler, nextApoapsis, radial } from './kepler'
import { add, inner, norm } from './vectors'

/** Site geometry only. The mission checks whether assisted ascent is available.
 * With very little room, high-latitude departures can fall back to the surface
 * within one revolution despite both predicted apsides clearing it (Mimas). */
export function bearingSite({ primary, reliefBound, ship }: Flight): boolean {
  const { body, soi } = primary
  if (body.atmosphere || ship.frameId !== body.id || reliefBound === undefined) return false
  const room = soi - body.radius - reliefBound
  const sinLat = inner(ship.position, body.pole) / norm(ship.position)
  return (
    Number.isFinite(room + sinLat) &&
    reliefBound >= 0 &&
    room > 0.04 * body.radius &&
    (room >= body.radius / 3 || Math.abs(sinLat) <= 0.5)
  )
}

/** Editable estimate after a vertical launch on a small airless moon.
 * The planner still has to forecast the impulse before the pilot can fly it. */
export function bearingPlan(flight: Flight): Burn | undefined {
  const { ship, primary, time, controls, reliefBound } = flight
  const { body, soi } = primary
  const { mu, radius, pole } = body
  const r = norm(ship.position)
  const up = inner(ship.position, ship.velocity) / r
  if (
    !bearingSite(flight) ||
    ship.landed ||
    flight.nodes.length ||
    controls.throttle !== 0 ||
    !(ship.integrity > 0 && ship.heat < 1 && ship.fuel > 5 && ship.dryMass > 0) ||
    !(reliefBound !== undefined && flight.altitude > reliefBound) ||
    !((flight.clearance ?? flight.altitude) > 0 && mu > 0 && radius > 0 && up > 0) ||
    !Number.isFinite(soi + mu + time + ship.dryMass + ship.fuel + ship.deltaV) ||
    radial(ship)
  )
    return
  const floor = radius + reliefBound
  const room = soi - floor
  const middle = floor + room / 2
  if (!(r > floor && r < middle)) return
  const coast = conic(ship, mu)
  if (!(coast.periapsis < floor && norm(ship.velocity) < 2 * Math.sqrt(mu / r))) return

  // On a fast climb (including Deimos at Launch's +3 m/s), brake before
  // crossing half the available gap. Otherwise turn just past the estimated
  // peak, allowing for outward tidal acceleration of ~2% of local gravity.
  const high = coast.apoapsis
  const brake = high === null || high > middle
  const delay = Math.round(
    brake ? (middle - r) / up : nextApoapsis(coast)! + (0.02 * high) / Math.sqrt(mu / high),
  )
  if (!(delay > 40 && delay <= 3600)) return
  const before = kepler(ship, mu, delay)
  const at = norm(before.position)
  const speed = norm(before.velocity)
  const prograde = brake ? -Math.round(speed * 100) / 100 : 0

  // Turn toward the equator. On low arcs, raise the far side for the next
  // 45° while leaving more headroom away from the equator. Normal adds in
  // quadrature to the drift left after braking.
  const sinLat = inner(ship.position, pole) / r
  const far = Math.max(at, floor + Math.min(radius / 5, (room * (2 - sinLat ** 2)) / 3))
  const side = sinLat * inner(coast.normal, pole) > 0 ? -1 : 1
  const needed = Math.sqrt(apsisSpeed(mu, at, far) ** 2 - (speed + prograde) ** 2)
  const normal = (side * Math.round(needed * 100)) / 100
  const burn = { time: time + delay, prograde, normal, radial: 0 }
  const cost = Math.hypot(prograde, normal)
  if (!(Math.abs(normal) > 0 && cost <= ship.deltaV)) return

  // Screen the rounded impulse and allow for pointing with the stock engine.
  const velocity = add(before.velocity, burnVector(burn, before))
  const after = conic({ position: before.position, velocity }, mu)
  if (!(after.periapsis > floor + 0.02 * radius && after.apoapsis && after.apoapsis < soi)) return
  const schedule = { ignition: 0, duration: 0, mainKg: 0 }
  scheduleBurn(ship, burn.time, cost, engineExhaust(0), 1, schedule)
  if (schedule.ignition - time > 40 && schedule.mainKg + 5 <= ship.fuel) return burn
}
