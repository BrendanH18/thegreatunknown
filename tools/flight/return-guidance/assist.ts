import type { Body, Controls, Ship, Vec3 } from '../../../src/core/contracts'
import { airSample, evaluateAir } from '../../../src/physics/air'
import { dot, length } from '../../../src/physics/integration'
import { rotate } from '../../../src/ship/attitude'
import { thrust } from '../../../src/ship/burn'
import { checkApproach } from '../earth-return'

export const vector = (): Vec3 => ({ x: 0, y: 0, z: 0 })
export const fixed = 1 / 60

// Stop before the next solve. C2206's guard leaves more than one tick
// above the 360 m terrain envelope. Require a valid sampled gap as well.
export function guard(
  altitude: number,
  clearance: number,
  speed: number,
  warp: number,
  fuel: number,
  reserve: number,
) {
  checkApproach(altitude, speed, warp)
  if (!(clearance > 240 && clearance <= altitude && altitude - clearance < 360))
    throw Error('Unsafe terrain clearance')
  // Full stock flow including all jet circuits is below 60 kg/s. Only
  // unpowered vacuum coasts can warp.
  if (!(fuel >= reserve + 1)) throw Error('Fuel reserve reached')
}

export function motion(earth: Body, ship: Ship) {
  const normal = vector(),
    relative = vector(),
    side = vector()
  const { pole: k, spinRate: w } = earth
  let up = 0,
    drift = 0
  function measure() {
    const { position: p, velocity: v } = ship
    const r = length(p)
    normal.x = p.x / r
    normal.y = p.y / r
    normal.z = p.z / r
    relative.x = v.x - w * (k.y * p.z - k.z * p.y)
    relative.y = v.y - w * (k.z * p.x - k.x * p.z)
    relative.z = v.z - w * (k.x * p.y - k.y * p.x)
    up = dot(relative, normal)
    side.x = relative.x - up * normal.x
    side.y = relative.y - up * normal.y
    side.z = relative.z - up * normal.z
    drift = length(side)
  }
  return {
    normal,
    relative,
    side,
    measure,
    get up() {
      return up
    },
    get drift() {
      return drift
    },
  }
}

// Return requested controls only. C206 applies torque, fuel, thrust and
// attitude over the accepted interval. No predicted state is committed.
export function createAssist(earth: Body, ship: Ship, m: ReturnType<typeof motion>) {
  const air = airSample(),
    aim = vector(),
    axis = vector(),
    forward = { x: 0, y: 0, z: -1 }
  return (height: number, c: Controls, radialDemand?: number) => {
    const { normal, side, up, drift } = m
    const mass = ship.dryMass + ship.fuel
    const r = length(ship.position)
    // Tilt toward the measured cross-track correction. Limit tilt to
    // ~15 degrees so most authority remains available to arrest descent.
    const gain = Math.min(0.018, 0.26 / Math.max(drift, 1))
    aim.x = normal.x - gain * side.x
    aim.y = normal.y - gain * side.y
    aim.z = normal.z - gain * side.z
    // Feed forward the transverse acceleration of the rotating vertical.
    // A steady radial descent still needs centripetal and Coriolis terms.
    const { spinRate: w, pole: k } = earth
    const latitude = dot(normal, k)
    const poleward = (w * w * r * latitude) / 9.81,
      east = (2 * w * up) / 9.81
    aim.x += poleward * (k.x - latitude * normal.x) + east * (k.y * normal.z - k.z * normal.y)
    aim.y += poleward * (k.y - latitude * normal.y) + east * (k.z * normal.x - k.x * normal.z)
    aim.z += poleward * (k.z - latitude * normal.z) + east * (k.x * normal.y - k.y * normal.x)
    rotate(ship.attitude, aim, aim, -1)
    const sin = Math.hypot(aim.x, aim.y)
    const scale = Math.min(0.36, 1.35 * Math.atan2(sin, -aim.z)) / Math.max(sin, 1e-12)
    const spin = ship.angularVelocity
    const pitch = 4 * (aim.y * scale - spin.x)
    const yaw = 4 * (-aim.x * scale - spin.y)
    // A 1500 N couple on 3 m arms with 36000 kg m² inertia.
    const limit = Math.max(0.25, Math.hypot(pitch, yaw))
    c.pitch = pitch / limit
    c.yaw = yaw / limit
    rotate(ship.attitude, forward, axis)
    const alignment = dot(axis, normal)
    // Use measured radial motion and remaining height to target -1.5 m/s
    // near 1050 m ASL. Radial acceleration includes inertial curvature.
    // The local drag estimate sizes thrust only. The live solver still
    // integrates the full atmosphere, tides, changing mass and attitude.
    const remaining = Math.max(1, height - 1050)
    const stop = (up * up - 1.5 ** 2) / (2 * remaining)
    const demand = radialDemand ?? Math.min(5.3, stop, 1.35 * (-1.5 - up))
    evaluateAir(earth, ship, mass, air)
    const gravity = earth.mu / (r * r)
    const curvature = (dot(ship.velocity, ship.velocity) - up * up) / r
    const required = gravity - curvature - dot(air.acceleration, normal) + demand
    c.throttle =
      alignment > 0.94 ? Math.min(1, Math.max(0, (required * mass) / (thrust * alignment))) : 0
  }
}
