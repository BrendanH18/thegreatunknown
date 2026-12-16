import type { Vec3 } from '../../../src/core/contracts'
import type { earthGround } from '../../../src/planet/ground/earth'

// C704 (src/physics/contact.ts): four 0.25 m pads at (±3,±3,7.75)
// and pressure, engine and radiator boxes. Farthest corner is the
// radiator at (8.65,1.4,6.1). C704's 11 m ball includes every attitude.
// One more metre encloses a tick of centre travel in Earth axes:
// 25 m/s × 1/60 + 100 m/s² × (1/60)² < 0.45 m. In this flight
// thrust < 35 m/s², gravity < 10, and drag + transport < 5.
export const sweep = 12
// On a constant land patch C905 scales the C305 ocean height gradient
// (<4 m/m, noise.test.ts) by 0.015. Allow projection and roundoff.
export const rise = 0.063
export const lowerBound = (gap: number) => gap - sweep * (1 + rise)

type Ground = Pick<ReturnType<typeof earthGround>, 'dry' | 'seed'>

// Where cos(latitude) > 0.5 a cell is >2 km even at the poleward
// edge. Testing the adjacent cell centres covers the whole swept ball,
// including the extra two-cell exclusion in dry(), even at a seam.
export function dryPatch(ground: Ground, n: Vec3) {
  const { x, y, z } = n
  if (!(
    ground.seed === 596 &&
    Math.abs(x * x + y * y + z * z - 1) < 1e-10 &&
    Math.hypot(x, y) > 0.5 &&
    ground.dry(x, y, z)
  ))
    return false
  const cell = Math.PI / 4096
  const col = Math.floor(Math.atan2(y, x) / cell)
  const row = Math.floor(Math.asin(z) / cell)
  for (let i = -1; i <= 1; i++) {
    const lat = (row + i + 0.5) * cell,
      r = Math.cos(lat)
    for (let j = -1; j <= 1; j++) {
      const lon = (col + j + 0.5) * cell
      if (!ground.dry(r * Math.cos(lon), r * Math.sin(lon), Math.sin(lat))) return false
    }
  }
  return true
}

export function certify(
  ground: Ground,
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
    speed < 25 &&
    altitude < 1400 &&
    altitude - gap > 1 &&
    altitude - gap < 360 &&
    lowerBound(gap) > 35 &&
    dryPatch(ground, n)
  ))
    throw Error('Uncertain dry footprint · Hold airborne')
  if (!(fuel >= reserve + 1)) throw Error('Fuel reserve reached')
}

// The only commands are C206 steering couples and main throttle.
// Limit demanded radial acceleration. Slow before capture, then damp
// the final height error. A climb can preempt any part of the descent.
export function demand(gap: number, up: number, climbing: boolean) {
  const delta = gap - 54
  const target = climbing ? 9 : -Math.min(18, Math.sqrt(4 * Math.max(0, delta)), 0.42 * delta)
  return Math.max(-3, Math.min(4, 1.6 * (target - up)))
}
export function holding(gap: number, up: number, drift: number, throttle: number) {
  return Math.abs(gap - 54) <= 0.25 && Math.abs(up) <= 0.05 && drift <= 0.05 && throttle > 0
}
