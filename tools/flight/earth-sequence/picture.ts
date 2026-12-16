import { bodyRotation, relativeState } from '../../../src/core'
import type { Controls, ShieldState, Ship } from '../../../src/core/contracts'
import { arrivalTime } from '../../../src/flight/arrival'
import { createEphemeris } from '../../../src/physics'
import { empty, length } from '../../../src/physics/integration'
import { earthGround } from '../../../src/planet/ground/earth'
import { rotate } from '../../../src/ship/attitude'
import { solarSystem } from '../../../src/universe/sol'
import { earth } from '../../physics/earth-envelope/frame'
import { motion, vector } from '../return-guidance/assist'
import type { ReturnSample } from '../return-guidance'
import type { Reading } from '../earth-support/rig'

export function freeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const item of Object.values(value)) freeze(item)
    Object.freeze(value)
  }
  return value
}

// The gate has its own accepted air and last burn. Subsequent readings
// use the committed inertial ship and the same rotating terrain oracle.
export function pictures(bits: Uint8Array, gate: ReturnSample, ship: Ship) {
  const tree = createEphemeris(solarSystem()),
    sun = tree.frame('sun'),
    body = tree.frame('earth'),
    offset = empty()
  const ground = earthGround(bits, 596),
    m = motion(earth, ship)
  return (contact: Reading, shield: ShieldState, air: ReturnSample['air'], controls: Controls) => {
    const { time, ticks } = contact
    const rotation = { x: 0, y: 0, z: 0, w: 1 },
      up = vector()
    m.measure()
    bodyRotation(earth, time, rotation)
    rotate(rotation, m.normal, up, -1)
    const altitude = length(ship.position) - earth.radius
    tree.sample(time)
    relativeState(sun, body, offset)
    const x = offset.position.x - ship.position.x,
      y = offset.position.y - ship.position.y,
      z = offset.position.z - ship.position.z,
      d = Math.hypot(x, y, z)
    return freeze(
      structuredClone({
        time,
        tick: gate.tick + ticks,
        elapsed: time - arrivalTime,
        contact,
        ship,
        controls,
        throttle: controls.throttle,
        altitude: ticks ? altitude : gate.altitude,
        clearance: ticks ? altitude - ground.height(up) : gate.clearance,
        bodyRotation: rotation,
        bodyFixedUp: up,
        relativeVelocity: m.relative,
        up: m.up,
        drift: m.drift,
        relativeSpeed: length(m.relative),
        sun: { x: x / d, y: y / d, z: z / d },
        air,
        shield,
        temperature: shield.temperatureK,
        integrity: shield.integrity,
        ablator: shield.shieldKg,
        fuel: ship.fuel,
      }),
    )
  }
}
