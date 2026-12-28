import type { Flight, LandingDisplay, LandingReading } from '../core/contracts'
import { inner } from '../physics/vectors'
import { rotate } from '../ship/attitude'
import { thrust } from '../ship/burn'

const localRange = 5000

// Match the deck's final approach and allowance for ten seconds to react
// before full upright braking. An unsafe speed alone can be minutes away
// from the pads. Keep climbs signed and clear a fall already braking in time.
function descentRisk(
  gap: number,
  down: number,
  gravity: number,
  full: number,
  lift: number,
  forecastOnly = false,
) {
  const acceleration = gravity - lift
  const speed = down + 10 * Math.max(0, acceleration)
  if (speed <= 0.7 || down * down + 2 * acceleration * gap <= 0.7 ** 2) return false
  // A distant orbital collision can qualify for a reminder even when
  // there is still time to brake. Only imminent danger interrupts commands.
  if (forecastOnly) return true
  const fall = 5 * (down + speed)
  const brake = full - gravity
  return gap < 40 || brake <= 0 || gap <= fall + (speed * speed) / (2 * brake)
}

export function trimRisk(
  reading: Pick<LandingReading, 'vertical' | 'gravity' | 'gap'>,
  throttle: number,
  hover: number,
  upright: number,
) {
  if (!(hover > 0)) return true
  const full = reading.gravity / hover
  return descentRisk(
    reading.gap,
    -reading.vertical,
    reading.gravity,
    full,
    full * throttle * upright,
    reading.gap > localRange,
  )
}

const nose = { x: 0, y: 0, z: -1 }
const axis = { x: 0, y: 0, z: 0 }

function motionRisk(flight: Flight, gap: number, throttle: number) {
  const { ship, primary } = flight
  const { body } = primary
  if (body.kind === 'gas') return false
  // Only extend priority where air masks a surface crossing.
  if (gap > localRange && (!body.atmosphere || flight.altitude > body.atmosphere.top)) return false
  const { position, velocity } = ship
  const radius = body.radius + flight.altitude
  const down = -inner(position, velocity) / radius
  const full = ship.fuel > 0 ? thrust / (ship.dryMass + ship.fuel) : 0
  if (gap > localRange) {
    if (down <= 0 || flight.orbit.periapsis > radius - gap) return false
    // With little spare lift (e.g. a full tank on Earth), constant mass
    // can imply a huge stopping distance even in a slow drift. Look ahead
    // one minute at current speed plus braking distance without gravity.
    const stoppingDistance = full > 0 ? (down * down) / (2 * full) : 0
    if (gap > 60 * down + stoppingDistance) return false
  }
  const tangent2 = Math.max(0, inner(velocity, velocity) - down * down)
  const gravity = body.mu / (radius * radius) - tangent2 / radius
  rotate(ship.attitude, nose, axis)
  const upright = inner(axis, position) / radius
  return descentRisk(gap, down, gravity, full, full * throttle * upright)
}

// Inside the local approach the landing instruments already assess the
// controller and trim. Further out, include orbital motion in the estimate.
export function inLandingRange(flight: Flight, landing: LandingDisplay) {
  const { gap } = landing.reading
  return gap <= localRange
    ? flight.primary.body.kind !== 'gas'
    : motionRisk(flight, gap, landing.throttle)
}

// Cut and direct thrust release the instruments. Allow 8 m for the pads.
export function unassistedRisk(flight: Flight) {
  return motionRisk(flight, (flight.clearance ?? flight.altitude) - 8, flight.controls.throttle)
}
