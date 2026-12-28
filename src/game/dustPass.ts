import { reserve as steering } from '../autopilot/arrival'
import type { Flight, Journal } from '../core/contracts'
import { apsisSpeed, leastAltitudeCost } from '../physics/kepler'
import { engineExhaust } from '../ship/burn'
import { fareLevel } from './guide'
import { dustRange, jumpCost, scanRange } from './payload'

export const passGuide = 'Flights → New & saved flights → Survey guide'

// Called only for a settled orbit where a lower pass could fund a cheaper
// drive. Keep Change altitude if its ideal cost fits the guide's limit or
// Autopilot cannot coast to an apsis. Otherwise try just the first burn.
export function dustBrake(
  f: Flight,
  j: Journal,
  limit: number | 'reserve',
  level = fareLevel(f, j, 1),
) {
  const { apoapsis: high, periapsis: low, period, eccentricity } = f.orbit
  if (!high || eccentricity < 1e-4) return 'round'
  const { body } = f.primary
  const height = dustRange(body) - 50_000
  if (limit !== 'reserve' && leastAltitudeCost(body.mu, low, high, body.radius + height) < limit)
    return 'round'

  // The Orbit editor's default 60 s delay should span at most 1% of the orbit.
  if (
    !level ||
    !period ||
    period < 6000 ||
    height <= (f.reliefBound ?? 0) ||
    (height > scanRange(j.upgrades.scanner, f.outfit, f.merit) &&
      !j.discoveries.some((d) => d.bodyId === body.id))
  )
    return 'unsafe'

  const speed = apsisSpeed(body.mu, high, low)
  const target = apsisSpeed(body.mu, high, body.radius + height)
  const brake = Math.round((speed - target) * 10) / 10
  // On a very long ellipse even rounding by 0.05 m/s can move the pass.
  // Keep half of the 50 km margin on either side of the aim point.
  if (
    speed - brake < apsisSpeed(body.mu, high, body.radius + height - 25_000) ||
    speed - brake > apsisSpeed(body.mu, high, body.radius + height + 25_000)
  )
    return 'unsafe'

  // Price the exact entry shown to the pilot, with the engine still fitted.
  // Preserve a full steering allowance in addition to the unrounded fare.
  const { fuel, dryMass } = f.ship
  const fare = jumpCost(level, f.outfit, f.merit).fuelKg
  const budget = engineExhaust(j.upgrades.engine) * Math.log((dryMass + fuel) / (dryMass + fare))
  return brake > 0 && brake + steering < budget ? brake : 'unsafe'
}

export function keepsStationAllowance(brake: number, budget: number | 'reserve') {
  return typeof budget === 'number' && brake + steering < budget
}
