import type { Burn, State } from '../core/contracts'

// Normal arrival, 400 km over 35° N 79° W, heading 47°. Snapshot the
// translation so the numerical comparison needs no renderer or game root.
export const epoch = 21_074_220
export const departure: State = {
  position: { x: 3501646.1176119205, y: 5491293.650879472, z: 1852221.1692167635 },
  velocity: { x: -6246.553170990995, y: 2819.7785133782586, z: 3449.364967013266 },
}

export const capture: Burn[] = [
  { time: epoch + 60, prograde: 3120, normal: 0, radial: 0 },
  { time: epoch + 54000, prograde: -223, normal: 721, radial: 85 },
  { time: epoch + 298000, prograde: -600, normal: 0, radial: 0 },
]
