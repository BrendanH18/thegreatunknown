import type { Borrowed, Controls, Quaternion, Ship, Vec3 } from '../core/contracts'
import { guidance, normalize, rotate } from './attitude.ts'
import { engineExhaust, thrust } from './burn.ts'

// Mirror C206's private jet layout and isotropic inertia. A steering pulse
// lasts at least one tick, so only exhaustion can change flow within a plan.
const tick = 1 / 60
const jet = 1500
const arm = 3
const inertia = 36_000
const maxAlpha = (2 * jet * arm) / inertia
const jetExhaust = 300 * 9.80665
const zero = { x: 0, y: 0, z: 0 }

/** Private A015 sampler for one ship. The contact solver owns all motion.
 * Plan from inertial ship readings. Supply ship-to-ENU attitude from the
 * solver for each substep, including after a contact impulse. */
export function createLocalForce(ship: Ship) {
  const attitude = { ...zero, w: 1 }
  const force = { ...zero }
  const torque = { ...zero }
  const goal = { ...zero }
  const part = { end: 0, seconds: 0, kg: 0, force: { ...zero }, torque: { ...zero } }
  const stats = { assisting: false, kgPerSecond: 0, poweredSeconds: 0, lastFuelKg: 0 }
  let serial = 0
  let pending = false
  let fuel = 0
  let dry = 0
  let exhaust = 0
  let cutoff = 0

  function orient(q: Readonly<Quaternion>) {
    attitude.x = q.x
    attitude.y = q.y
    attitude.z = q.z
    attitude.w = q.w
    normalize(attitude)
  }

  function plan(c: Readonly<Controls>, target: Readonly<Vec3>, level: number) {
    pending = false
    dry = ship.dryMass
    fuel = ship.fuel
    exhaust = engineExhaust(level)
    const w = ship.angularVelocity
    if (!(
      dry > 0 &&
      fuel >= 0 &&
      Number.isFinite(dry + fuel) &&
      Number.isFinite(w.x * w.x + w.y * w.y + w.z * w.z) &&
      c.throttle >= 0 &&
      c.throttle <= 1 &&
      Math.abs(c.pitch) <= 1 &&
      Math.abs(c.yaw) <= 1 &&
      Math.abs(c.roll) <= 1 &&
      Math.abs(c.strafe) <= 1 &&
      Math.abs(c.lift) <= 1 &&
      Math.abs(c.surge) <= 1
    ))
      throw new RangeError('Invalid local propulsion trial')
    orient(ship.attitude)
    const manual = c.pitch !== 0 || c.yaw !== 0 || c.roll !== 0
    stats.assisting = !manual && fuel > 0 && guidance(ship, attitude, target, goal)
    let ax = c.pitch * maxAlpha
    let ay = c.yaw * maxAlpha
    let az = c.roll * maxAlpha
    if (stats.assisting) {
      const x = goal.x - w.x
      const y = goal.y - w.y
      const z = goal.z - w.z
      const pulse = Math.max(tick, Math.sqrt(x * x + y * y + z * z) / maxAlpha)
      ax = x / pulse
      ay = y / pulse
      az = z / pulse
    }
    torque.x = inertia * ax
    torque.y = inertia * ay
    torque.z = inertia * az
    const main = thrust * c.throttle
    force.x = jet * c.strafe
    force.y = jet * c.lift
    force.z = -main - jet * c.surge
    // Opposing jets consume propellant even when net force vanishes.
    const jets = jet * (Math.abs(c.strafe) + Math.abs(c.lift) + Math.abs(c.surge))
    const couples = (inertia / arm) * (Math.abs(ax) + Math.abs(ay) + Math.abs(az))
    stats.kgPerSecond = main / exhaust + (jets + couples) / jetExhaust
    cutoff = fuel === 0 ? 0 : fuel / stats.kgPerSecond
    stats.poweredSeconds = stats.kgPerSecond > 0 ? Math.min(tick, cutoff) : 0
    pending = true
    return ++serial
  }

  function check(id: number) {
    if (!pending || id !== serial) throw new Error('Expected current local trial')
    if (ship.fuel !== fuel || ship.dryMass !== dry) throw new Error('Mass changed during trial')
  }

  function remaining(t: number) {
    return t >= cutoff ? 0 : Math.max(0, fuel - stats.kgPerSecond * t)
  }

  /** Borrowed until the next sample. Advance only through end, then sample
   * again at end for any unpowered remainder. Times are absolute in the tick. */
  function sample(
    id: number,
    from: number,
    to: number,
    bodyToEnu: Readonly<Quaternion>,
  ): Borrowed<typeof part> {
    check(id)
    if (!(0 <= from && from < to && to <= tick)) throw new RangeError('Invalid local interval')
    orient(bodyToEnu)
    const powered = from < cutoff && stats.kgPerSecond > 0
    part.end = powered ? Math.min(to, cutoff) : to
    part.seconds = part.end - from
    part.kg = dry + remaining(from + part.seconds / 2)
    rotate(attitude, powered ? force : zero, part.force)
    rotate(attitude, powered ? torque : zero, part.torque)
    return part
  }

  function commit(id: number, seconds: number) {
    check(id)
    if (!(seconds >= 0 && seconds <= tick)) throw new RangeError('Invalid local duration')
    if (seconds > 0) {
      ship.fuel = remaining(seconds)
      ship.deltaV = exhaust * Math.log1p(ship.fuel / dry)
    }
    stats.lastFuelKg = fuel - ship.fuel
    pending = false
  }

  function abort(id: number) {
    check(id)
    pending = false
  }

  return { plan, sample, commit, abort, stats: (): Readonly<typeof stats> => stats }
}
