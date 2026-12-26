import type { Borrowed, Burn, Controls, Propulsion, Ship, State, Vec3 } from '../core/contracts'
import { copyAttitude, normalize, rotate } from './attitude.ts'
import { burnVector, engineExhaust, scheduleBurn, thrust } from './burn.ts'

type Phase =
  | 'aligning'
  | 'waiting'
  | 'burning'
  | 'complete'
  | 'cancelled'
  | 'fuel'
  | 'late'
  | 'drift'
  | 'residual'

interface Trial {
  readonly controls: Readonly<Controls>
  readonly target: Readonly<Vec3>
  readonly seconds: number
}

const tick = 1 / 60
const axisTolerance = 1e-8 // m/s
const vectorTolerance = 1e-5 // m/s

/** One explicit execution. The root selects target hold and owns the clock,
 * Pilot.plan, numerical translation and Pilot.commit. Never edits the ship. */
export function createBurnGuidance(
  ship: Borrowed<Ship>,
  node: Readonly<Burn>,
  before: Borrowed<State>,
  level: number,
  limit = 1,
) {
  if (!(limit > 0 && limit <= 1)) throw new RangeError('Invalid throttle limit')
  const remaining = burnVector(node, before)
  const requested = Math.hypot(remaining.x, remaining.y, remaining.z)
  if (requested <= axisTolerance) throw new RangeError('Burn below guidance resolution')
  const target = {
    x: remaining.x / requested,
    y: remaining.y / requested,
    z: remaining.z / requested,
  }
  const epoch = node.time
  const frame = ship.frameId
  const exhaust = engineExhaust(level)
  const controls: Controls = {
    throttle: 0,
    pitch: 0,
    yaw: 0,
    roll: 0,
    strafe: 0,
    lift: 0,
    surge: 0,
  }
  const trial = { controls, target, seconds: 0 }
  const q = { x: 0, y: 0, z: 0, w: 1 }
  const a = { x: 0, y: 0, z: 0 }
  const stats = {
    phase: 'aligning' as Phase,
    requested,
    ignition: 0,
    duration: 0,
    mainKg: 0,
    error: requested,
    axial: requested,
    pointing: 0,
    spin: 0,
  }
  scheduleBurn(ship, epoch, requested, exhaust, limit, stats)
  let done = false
  let pending = false
  let start = 0
  let expected: number | undefined

  function stop(phase: Phase) {
    done = true
    pending = false
    stats.phase = phase
    controls.throttle = 0
    return null
  }

  function plan(time: number, seconds: number, engineLevel: number): Trial | null {
    if (done) return null
    if (pending) throw new Error('Unresolved guidance trial')
    if (!(seconds > 0 && seconds <= tick && Number.isFinite(time) && time + seconds > time))
      throw new RangeError('Invalid guidance tick')
    if (ship.landed || ship.frameId !== frame || ship.hold !== 'target' || engineLevel !== level)
      return stop('cancelled')
    const tolerance = 4 * Number.EPSILON * Math.max(1, Math.abs(time), Math.abs(epoch))
    if (expected !== undefined && Math.abs(expected - time) > tolerance) return stop('late')
    // During a long burn, per-tick tank debits accumulate rounding error.
    // Use the delivery tolerance for reserve checks once thrust is underway.
    const reserveTolerance = stats.phase === 'burning' ? vectorTolerance : axisTolerance
    if (
      !(ship.dryMass > 0 && ship.fuel > 0 && Number.isFinite(ship.dryMass + ship.fuel)) ||
      exhaust * Math.log1p(ship.fuel / ship.dryMass) + reserveTolerance < stats.axial
    )
      return stop('fuel')

    copyAttitude(q, ship.attitude)
    normalize(q)
    a.x = a.y = 0
    a.z = -1
    rotate(q, a, a)
    stats.pointing =
      2 * Math.asin(Math.min(1, Math.hypot(a.x - target.x, a.y - target.y, a.z - target.z) / 2))
    const w = ship.angularVelocity
    stats.spin = Math.hypot(w.x, w.y, w.z)
    if (!Number.isFinite(stats.spin)) throw new RangeError('Invalid angular velocity')
    const settled = stats.pointing <= 1e-7 && stats.spin <= 1e-7
    trial.seconds = seconds
    if (stats.phase !== 'burning') {
      // Steering draws from the same tank. Re-centre until ignition.
      scheduleBurn(ship, epoch, requested, exhaust, limit, stats)
      const wait = stats.ignition - time
      if (wait < -tolerance) return stop('late')
      if (wait > tolerance) {
        // Even allowing the whole lead to the node, target hold cannot
        // exceed its 0.3 rad/s goal or an already higher initial rate.
        if (!settled && stats.pointing > Math.max(0.3, stats.spin) * (epoch - time) + 1e-7)
          return stop('late')
        trial.seconds = Math.min(wait, seconds)
        stats.phase = settled ? 'waiting' : 'aligning'
      } else {
        if (!settled) return stop('late')
        stats.phase = 'burning'
      }
    }
    if (stats.phase === 'burning') {
      if (!settled) return stop('drift')
      // Clip the final tick by inverting Tsiolkovsky for the remaining
      // parallel component. Never turn around to chase a lateral error.
      const kg = (ship.dryMass + ship.fuel) * -Math.expm1(-stats.axial / exhaust)
      controls.throttle = Math.min(limit, (kg * exhaust) / (thrust * seconds))
    }
    pending = true
    start = time
    return trial
  }

  /** After W4 accepts a step, before the pilot releases its frozen profile.
   * Integrate only the powered interval with two interior Gauss samples. */
  function accept(profile: Propulsion, seconds: number) {
    if (!pending) throw new Error('No guidance trial')
    if (!(seconds >= 0 && seconds <= trial.seconds)) throw new RangeError('Invalid acceptance')
    if (stats.phase === 'burning' && seconds > 0) {
      const half = Math.min(seconds, profile.cutoffSeconds ?? Infinity) / 2
      for (let i = -1; i <= 1; i += 2) {
        profile.accelerationAt(half * (1 + i / Math.sqrt(3)), a)
        remaining.x -= a.x * half
        remaining.y -= a.y * half
        remaining.z -= a.z * half
      }
      stats.axial = remaining.x * target.x + remaining.y * target.y + remaining.z * target.z
      stats.error = Math.hypot(remaining.x, remaining.y, remaining.z)
      if (stats.axial <= axisTolerance)
        stop(stats.error <= vectorTolerance ? 'complete' : 'residual')
      else if (seconds >= (profile.cutoffSeconds ?? Infinity))
        stop(stats.error <= vectorTolerance ? 'complete' : 'fuel')
    }
    expected = start + seconds
    pending = false
  }

  return {
    plan,
    accept,
    cancel() {
      if (!done) stop('cancelled')
    },
    stats: (): Readonly<typeof stats> => stats,
  }
}
