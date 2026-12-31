import type { Borrowed, Ship } from '../core/contracts'
import { apsisSpeed } from '../physics/kepler'
import { rotate } from '../ship/attitude'
import { engineExhaust, thrust } from '../ship/burn'

/** One borrowed burn trial. Aims the hull at a direction and throttles for the
 * part of the wanted acceleration that the present attitude can deliver. */
export function createThruster() {
  const target = { x: 0, y: 0, z: 1 }
  const controls = { throttle: 0, pitch: 0, yaw: 0, roll: 0, strafe: 0, lift: 0, surge: 0 }
  const trial = { controls, target, seconds: 0 }
  const nose = { x: 0, y: 0, z: -1 }

  /** Any vector but zero. Returns the cosine of the angle still to turn. */
  function aim(ship: Borrowed<Ship>, x: number, y: number, z: number) {
    const size = Math.sqrt(x * x + y * y + z * z)
    target.x = x / size
    target.y = y / size
    target.z = z / size
    nose.x = nose.y = 0
    nose.z = -1
    rotate(ship.attitude, nose, nose)
    return nose.x * target.x + nose.y * target.y + nose.z * target.z
  }

  /** Wanted thrust acceleration in m/s², after aiming. Off axis the engine
   * mostly pushes the wrong way, so wait until the hull has nearly turned. */
  function push(x: number, y: number, z: number, full: number, cosine: number) {
    const part = nose.x * x + nose.y * y + nose.z * z
    const ready = Math.min(1, Math.max(0, (cosine - 0.7) / 0.25))
    controls.throttle = Math.min(1, Math.max(0, (part / full) * ready))
  }

  return { trial, aim, push }
}

export function budget({ dryMass, fuel }: Borrowed<Ship>, level: number) {
  return engineExhaust(level) * Math.log1p(fuel / dryMass)
}

/** Time in the hover that a descent has to leave fuel for. */
export const visit = 60

/** Delta-v to brake from `speed` at the ground, hover and climb back to a
 * parking orbit. Shared by Descend and the mission office. */
export function visitCost(
  mu: number,
  radius: number,
  parking: number,
  speed: number,
  full: number,
) {
  return speed + visit * (mu / radius ** 2) + climbCost(mu, radius, parking, 0, 0, full)
}

export function accelerationOf({ dryMass, fuel }: Borrowed<Ship>) {
  return thrust / (dryMass + fuel)
}

/** Delta-v from local motion at radius r to a circular orbit at `goal`,
 * including steering and gravity losses. `forward` is the inertial speed in
 * the direction of launch. A little high on purpose. */
export function climbCost(
  mu: number,
  r: number,
  goal: number,
  vertical: number,
  forward: number,
  full: number,
) {
  const gravity = mu / (r * r)
  const speed = apsisSpeed(mu, r, goal)
  const gain = Math.max(0, speed - forward)
  const round = Math.sqrt(mu / goal) - apsisSpeed(mu, goal, r)
  // Holding the ship up while the horizontal speed builds, and the rise at the
  // start. Fitted to whole climbs from several worlds with light and full tanks.
  const loss = (gravity * gravity * gain) / (4 * full * full) + 14 * gravity + 0.005 * speed + 10
  return gain + round + loss + (Math.max(0, -vertical) * full) / (full - gravity)
}
