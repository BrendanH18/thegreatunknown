import type { AirFrame } from '../air-link'
import { freeze, views } from '../earth-sequence/picture'

// The camera clearance follows the radial surface. The swept margin and
// pad clearance still belong to the accepted step on the local mesh.
// Keep the sample itself for comparison. Never invent a contact reading.
export function airPictures(bits: Uint8Array) {
  const view = views(bits)
  return (accepted: AirFrame) => {
    const { ship, time, shield, controls, clearance: centre, ...rest } = accepted
    const seen = freeze(view(ship, time))
    if (!(
      seen.clearance > 0 &&
      Number.isFinite(seen.sun.x) &&
      centre > 0 &&
      accepted.air.bodyId === 'earth' &&
      rest.padGap > 0 &&
      rest.sweptMargin > 0
    ))
      throw Error('Invalid airborne geometry')
    return Object.freeze({
      ...rest,
      ...seen,
      phase: 'airborne' as const,
      bodyId: accepted.air.bodyId,
      accepted,
      ship,
      time,
      shield,
      controls,
      centre,
      throttle: controls.throttle,
      fuel: ship.fuel,
      temperature: shield.temperatureK,
      integrity: shield.integrity,
      ablator: shield.shieldKg,
    })
  }
}
export type FlightPicture = ReturnType<ReturnType<typeof airPictures>>
