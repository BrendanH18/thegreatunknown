import { bodyRotation, relativeState } from '../../../src/core'
import { arrivalTime } from '../../../src/flight/arrival'
import { createEphemeris } from '../../../src/physics'
import { empty, length } from '../../../src/physics/integration'
import { earthGround } from '../../../src/planet/ground/earth'
import { rotate } from '../../../src/ship/attitude'
import { solarSystem } from '../../../src/universe/sol'
import { earth } from '../../physics/earth-envelope/frame'
import { motion, vector } from '../return-guidance/assist'
import type { AirFrame } from '../air-link'

// The camera clearance follows the radial surface. The swept margin and
// pad clearance still belong to the accepted step on the local mesh.
// Keep the sample itself for comparison. Never invent a contact reading.
export function airPictures(bits: Uint8Array) {
  const sky = createEphemeris(solarSystem())
  const sun = sky.frame('sun'),
    body = sky.frame('earth'),
    offset = empty()
  const ground = earthGround(bits, 596)
  return (accepted: AirFrame) => {
    const { ship, time, shield, controls, clearance: centre, ...rest } = accepted
    const spin = { x: 0, y: 0, z: 0, w: 1 }
    const up = vector(),
      m = motion(earth, ship)
    m.measure()
    bodyRotation(earth, time, spin)
    rotate(spin, m.normal, up, -1)
    sky.sample(time)
    relativeState(sun, body, offset)
    const x = offset.position.x - ship.position.x,
      y = offset.position.y - ship.position.y,
      z = offset.position.z - ship.position.z,
      d = Math.hypot(x, y, z)
    const altitude = length(ship.position) - earth.radius
    const clearance = altitude - ground.height(up)
    if (!(
      clearance > 0 &&
      d > 0 &&
      centre > 0 &&
      accepted.air.bodyId === 'earth' &&
      rest.padGap > 0 &&
      rest.sweptMargin > 0
    ))
      throw Error('Invalid airborne geometry')
    return Object.freeze({
      ...rest,
      phase: 'airborne' as const,
      bodyId: accepted.air.bodyId,
      accepted,
      ship,
      time,
      shield,
      controls,
      centre,
      clearance,
      altitude,
      bodyRotation: Object.freeze(spin),
      bodyFixedUp: Object.freeze(up),
      relativeVelocity: Object.freeze(m.relative),
      up: m.up,
      drift: m.drift,
      relativeSpeed: length(m.relative),
      elapsed: time - arrivalTime,
      sun: Object.freeze({ x: x / d, y: y / d, z: z / d }),
      throttle: controls.throttle,
      fuel: ship.fuel,
      temperature: shield.temperatureK,
      integrity: shield.integrity,
      ablator: shield.shieldKg,
    })
  }
}
export type FlightPicture = ReturnType<ReturnType<typeof airPictures>>
