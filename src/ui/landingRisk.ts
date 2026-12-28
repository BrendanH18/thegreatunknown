import type { Flight, LandingReading } from '../core/contracts'
import { inner } from '../physics/vectors'
import { rotate } from '../ship/attitude'
import { thrust } from '../ship/burn'

export const localRange = 5000

// Match the deck's final approach and allowance for ten seconds to react
// before full upright braking. An unsafe speed alone can be minutes away
// from the pads. Keep climbs signed and clear a fall already braking in time.
function descentRisk(gap: number, down: number, gravity: number, full: number, lift: number) {
  const acceleration = gravity - lift
  const speed = down + 10 * Math.max(0, acceleration)
  if (speed <= 0.7 || down * down + 2 * acceleration * gap <= 0.7 ** 2) return false
  // Outside the landing envelope this only qualifies an existing orbital
  // collision warning. It must not pre-empt command feedback there.
  if (gap > localRange) return true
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
  )
}

const nose = { x: 0, y: 0, z: -1 }
const axis = { x: 0, y: 0, z: 0 }

// Cut and direct thrust release the landing instruments. Use the same
// radial motion and thrust axis as the landing pilot, with 8 m to the pads.
export function unassistedRisk(flight: Flight) {
  const { ship, primary, controls } = flight
  const gap = (flight.clearance ?? flight.altitude) - 8
  if (gap > localRange || primary.body.kind === 'gas') return false
  const { position, velocity } = ship
  const radius = primary.body.radius + flight.altitude
  const vertical = inner(position, velocity) / radius
  const tangent2 = Math.max(0, inner(velocity, velocity) - vertical * vertical)
  const gravity = primary.body.mu / (radius * radius) - tangent2 / radius
  const full = ship.fuel > 0 ? thrust / (ship.dryMass + ship.fuel) : 0
  rotate(ship.attitude, nose, axis)
  const upright = inner(axis, position) / radius
  return descentRisk(gap, -vertical, gravity, full, full * controls.throttle * upright)
}
