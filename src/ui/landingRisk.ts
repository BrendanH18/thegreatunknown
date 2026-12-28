import type { LandingReading } from '../core/contracts'

// Manual and Level leave thrust to the pilot. A slight tilt at hover
// can imply an unsafe speed many minutes from now. Warn when the ship
// could exceed the deck's 0.7 m/s limit within ten seconds and would
// still exceed it at the pads under the current vertical acceleration.
export function trimRisk(
  reading: Pick<LandingReading, 'vertical' | 'gravity' | 'gap'>,
  throttle: number,
  hover: number,
  upright: number,
) {
  if (!throttle || !(hover > 0)) return true
  const down = Math.max(0, -reading.vertical)
  const acceleration = reading.gravity * (1 - (throttle / hover) * upright)
  if (down + 10 * Math.max(0, acceleration) <= 0.7) return false
  return down * down + 2 * acceleration * reading.gap > 0.7 ** 2
}
