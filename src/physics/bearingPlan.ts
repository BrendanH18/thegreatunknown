import type { Burn, Flight } from '../core/contracts'
import { burnVector, engineExhaust, scheduleBurn } from '../ship/burn'
import { apsisSpeed, conic, kepler, nextApoapsis, radial } from './kepler'
import { add, inner, norm } from './vectors'

/** Editable estimate after a vertical launch on a small airless moon.
 * The planner still has to forecast the impulse before the pilot can fly it. */
export function bearingPlan(flight: Flight): Burn | undefined {
  const { ship, primary, time, controls, reliefBound } = flight
  const { body, soi } = primary
  const { mu, radius } = body
  const r = norm(ship.position)
  const up = inner(ship.position, ship.velocity) / r
  if (
    body.atmosphere ||
    ship.frameId !== body.id ||
    ship.landed ||
    flight.nodes.length ||
    controls.throttle !== 0 ||
    !(ship.integrity > 0 && ship.heat < 1 && ship.fuel > 5 && ship.dryMass > 0) ||
    !(reliefBound !== undefined && reliefBound >= 0 && flight.altitude > reliefBound) ||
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
  if (coast.periapsis >= floor) return

  // Wait for the high point where possible. On a fast climb (including
  // Deimos at Launch's +3 m/s), brake before crossing half the available gap.
  const brake = (coast.apoapsis ?? Infinity) > middle
  const delay = Math.round(brake ? (middle - r) / up : nextApoapsis(coast)!)
  if (!(delay > 40 && delay <= 3600)) return
  const before = kepler(ship, mu, delay)
  const at = norm(before.position)
  const speed = norm(before.velocity)
  const prograde = brake ? -Math.round(speed * 100) / 100 : 0
  // Normal is perpendicular to the existing drift. For a low arc, aim
  // higher on the far side to leave room for tides during the next 45°.
  const far = at < floor + 0.2 * room ? floor + 0.85 * room : at
  const normal = Math.sqrt(apsisSpeed(mu, at, far) ** 2 - (speed + prograde) ** 2)
  const burn = { time: time + delay, prograde, normal: Math.round(normal * 100) / 100, radial: 0 }
  const cost = Math.hypot(prograde, burn.normal)
  if (!(burn.normal > 0 && cost <= ship.deltaV)) return

  // Screen the rounded impulse and allow for pointing with the stock engine.
  const velocity = add(before.velocity, burnVector(burn, before))
  const after = conic({ position: before.position, velocity }, mu)
  if (!(after.periapsis > floor && after.apoapsis && after.apoapsis < soi)) return
  const schedule = { ignition: 0, duration: 0, mainKg: 0 }
  scheduleBurn(ship, burn.time, cost, engineExhaust(0), 1, schedule)
  if (schedule.ignition - time > 40 && schedule.mainKg + 5 <= ship.fuel) return burn
}
