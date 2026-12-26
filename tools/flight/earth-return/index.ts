function check(value: unknown, message: string): asserts value {
  if (!value) throw Error(message)
}

// The C905 land envelope is below 360 m. A single 1x tick covers
// <201 m even at 12 km/s. Warp must be guarded by the outer air stop.
export function checkApproach(altitude: number, speed: number, warp: number) {
  check(
    (warp === 1 || (warp === 1000 && altitude >= 120000)) &&
      Number.isFinite(altitude) &&
      altitude > 600 &&
      speed >= 0 &&
      speed < 12000,
    'safety margin',
  )
}
