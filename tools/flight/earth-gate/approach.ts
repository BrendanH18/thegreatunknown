import type { Vec3 } from '../../../src/core/contracts'
import { dryPatch, rise, sweep } from '../earth-final/envelope'

// In addition to the 12 m C2506 enclosure, sweep its centre over
// the next accepted interval. Keep the 100 m/s² acceleration budget
// even on the slower leg, with a full dt² allowance for curvature.
export function sweptGap(gap: number, speed: number) {
  return gap - (sweep + speed / 60 + 100 / 3600) * (1 + rise)
}

// Use only after the 54 m hold and a separate pilot decision. Retain
// the C2506 dry neighbourhood and reserve. The 12 m/s limit bounds
// travel below 0.23 m. At >= 6976 kg even full thrust is < 35 m/s².
export function certifyGate(
  ground: Parameters<typeof dryPatch>[0],
  n: Vec3,
  altitude: number,
  gap: number,
  speed: number,
  warp: number,
  fuel: number,
  reserve: number,
) {
  if (!(
    warp === 1 &&
    speed >= 0 &&
    speed < 12 &&
    altitude < 1400 &&
    altitude - gap > 1 &&
    altitude - gap < 360 &&
    sweptGap(gap, speed) > 3 &&
    dryPatch(ground, n)
  ))
    throw Error('Uncertain swept footprint · Hold airborne')
  if (!(fuel >= reserve + 1)) throw Error('Fuel reserve reached')
}

// Track 3 m/s down initially. Bleed that off above 17 m, leaving
// room to settle at 0.2 m/s before the first eligible accepted tick.
export function approach(gap: number, up: number) {
  const speed = Math.min(3, Math.max(0.2, 0.55 * (gap - 17)))
  return Math.max(-2, Math.min(2, 2 * (-speed - up)))
}

export function crossing(gap: number, up: number, drift: number) {
  if (gap > 16.01) return false
  if (!(gap >= 15.99 && up >= -0.25 && up <= -0.15 && drift >= 0 && drift <= 0.05))
    throw Error('Split envelope missed · Frozen airborne')
  return true
}
