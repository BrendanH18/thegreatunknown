import type { Flight, OrbitReading } from '../core/contracts'
import { readingAngle } from '../core/missions'
import { norm } from '../physics/vectors'

/** Tangential speed in the rotating frame used by the landing instruments. */
export function groundDrift({ primary, ship }: Flight, up: number) {
  const { position: p, velocity: v } = ship
  const { spinRate, pole } = primary.body
  const radial = up / norm(p)
  return Math.hypot(
    v.x - radial * p.x - spinRate * (pole.y * p.z - pole.z * p.y),
    v.y - radial * p.y - spinRate * (pole.z * p.x - pole.x * p.z),
    v.z - radial * p.z - spinRate * (pole.x * p.y - pole.y * p.x),
  )
}

export function clearOfSurface(f: Flight) {
  const { ship, altitude, density } = f
  const clearance = f.clearance ?? altitude
  return (
    !ship.landed &&
    !f.excursion &&
    !f.station?.docked &&
    ship.integrity > 0 &&
    ship.integrity <= 1 &&
    ship.heat >= 0 &&
    ship.heat < 1 &&
    density === 0 &&
    Number.isFinite(altitude) &&
    altitude > (f.primary.body.atmosphere?.top ?? 0) &&
    Number.isFinite(clearance) &&
    clearance > 0
  )
}

export function inOrbit(f: Flight) {
  const { body, soi } = f.primary
  const { energy, periapsis, apoapsis, period } = f.orbit
  const floor = Math.max(f.reliefBound ?? 0, body.atmosphere?.top ?? 0)
  const radius = body.radius + f.altitude
  // A hover can have negative energy too. Both apsides must enclose the
  // ship (allow the same millimetre of roundoff as the campaign guide).
  return (
    clearOfSurface(f) &&
    Number.isFinite(energy) &&
    energy < 0 &&
    period !== null &&
    Number.isFinite(period) &&
    period > 0 &&
    periapsis > body.radius + floor &&
    periapsis <= radius + 0.001 &&
    apoapsis !== null &&
    apoapsis >= radius - 0.001 &&
    apoapsis < soi
  )
}

// A reading needs only free flight. Encouraging a pilot to speed up the
// clock needs a clear orbit, with no thrust or other burn to come.
export function canCoastForReading(f: Flight) {
  return !f.controls.throttle && !f.nodes.length && inOrbit(f)
}

export function separation(flight: Flight, first: OrbitReading) {
  const { x, y, z } = flight.ship.position
  const r = Math.hypot(x, y, z)
  return readingAngle(first, { x: x / r, y: y / r, z: z / r })
}
