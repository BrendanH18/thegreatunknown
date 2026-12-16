import type { Borrowed, Controls, Quaternion, Ship, Vec3 } from '../core/contracts'
import { rotate } from './attitude.ts'
import { engineExhaust, thrust } from './burn.ts'
import type { createDepartureSupport } from './departure'

export interface GroundSample {
  clearance: number // lowest pad, m
  velocity: Vec3 // ground-relative ENU, m/s
  enu: Quaternion // local ENU to parent inertial axes
  gravity: number // positive downward, m/s²
  engineOnline?: boolean // private failure input, stock engine otherwise
}

type Support = ReturnType<typeof createDepartureSupport>
type Request =
  | { mode: 'land' }
  | { mode: 'hover'; height: number }
  | { mode: 'depart'; height: number; support?: Support }
type Stop =
  'cancelled' | 'contact' | 'invalid' | 'thrust' | 'attitude' | 'clearance' | 'fuel' | 'support'
type Phase = 'idle' | 'braking' | 'descending' | 'climbing' | 'hovering' | Stop

function unit(q: Quaternion) {
  return Math.abs(Math.hypot(q.x, q.y, q.z, q.w) - 1) < 1e-8
}

/** Private, one explicit activation. The root selects target hold, passes
 * unassisted controls and samples anew after each accepted 1× flight step.
 * A null result relinquishes ALL controls. Cut/abort events call cancel(). */
export function createDescent(ship: Borrowed<Ship>) {
  const frame = ship.frameId
  const target = { x: 0, y: 0, z: 0 }
  const controls = { throttle: 0, pitch: 0, yaw: 0, roll: 0, strafe: 0, lift: 0, surge: 0 }
  const command = { target, controls }
  const stats = {
    phase: 'idle' as Phase,
    mode: 'idle' as Request['mode'] | 'idle',
    height: 0,
    tilt: 0,
    spin: 0,
    attitudeMargin: 0,
    horizontal: 0,
    thrustMargin: 0,
    clearanceMargin: 0,
    estimatedKg: 0,
    targetUp: 0,
    throttle: 0,
  }
  let active = false
  let lifting = false
  let support: Support | undefined
  let commanded = false

  function stop(reason: Stop) {
    active = false
    stats.phase = reason
    controls.throttle = stats.throttle = 0
    return null
  }

  function activate(request: Request) {
    if (stats.phase !== 'idle') throw new Error('Descent already used')
    if (request.mode !== 'land' && !(request.height > 0 && Number.isFinite(request.height)))
      throw new RangeError('Invalid hover clearance')
    stats.mode = request.mode
    stats.height = request.mode === 'land' ? 0 : request.height
    lifting = request.mode === 'depart'
    if (request.mode === 'depart') support = request.support
    if (ship.landed !== lifting) return stop('invalid')
    active = true
    stats.phase = lifting ? 'climbing' : 'braking'
  }

  function plan(
    ground: Borrowed<GroundSample>,
    manual: Readonly<Controls>,
    level: number,
  ): Borrowed<typeof command> | null {
    if (!active) return null
    if (
      ship.frameId !== frame ||
      ship.hold !== 'target' ||
      manual.pitch !== 0 ||
      manual.yaw !== 0 ||
      manual.roll !== 0 ||
      manual.strafe !== 0 ||
      manual.lift !== 0 ||
      manual.surge !== 0 ||
      manual.throttle !== 0
    )
      return stop('cancelled')

    const { clearance: h, gravity: g, velocity: v, enu } = ground
    const w = ship.angularVelocity
    const mass = ship.dryMass + ship.fuel
    stats.horizontal = Math.hypot(v.x, v.y)
    stats.spin = Math.hypot(w.x, w.y, w.z)
    if (!(
      g > 0 &&
      ship.dryMass > 0 &&
      ship.fuel >= 0 &&
      Number.isFinite(g + mass + Math.abs(h) + Math.abs(v.z) + stats.horizontal + stats.spin) &&
      unit(enu) &&
      unit(ship.attitude) &&
      Number.isInteger(level) &&
      level >= 0 &&
      level <= 3
    ))
      return stop('invalid')
    if (!lifting && (ship.landed || h <= 0)) return stop('contact')
    if (support && !ship.landed && (!commanded || !support.separated(ground)))
      return stop('contact')
    if (!ship.landed) lifting = false

    // Main force is body -Z. Charge even the worst outward spin its
    // stopping angle at the pilot's 0.25 rad/s² torque limit.
    target.x = target.y = 0
    target.z = -1
    rotate(ship.attitude, target, target)
    rotate(enu, target, target, -1)
    stats.tilt = Math.atan2(Math.hypot(target.x, target.y), target.z)
    stats.attitudeMargin = (h < 2 ? 0.08 : 0.4) - stats.tilt - stats.spin ** 2 / 0.5
    if (stats.attitudeMargin < 0 || stats.spin > (h < 2 ? 0.05 : 0.32)) return stop('attitude')

    // Reserve 10% of thrust for projection and control. Ignore future
    // mass loss when screening for stopping distance to 0.5 m/s.
    const full = ground.engineOnline === false ? 0 : thrust / mass
    stats.thrustMargin = 0.9 * full - g
    if (stats.thrustMargin <= 0) return stop('thrust')
    const sink = Math.max(0, -v.z)
    stats.clearanceMargin = h - Math.max(0, sink ** 2 - 0.25) / (2 * stats.thrustMargin)
    // Only an explicit departure with current, sustained support can use
    // the loaded gap. Keep the raw margin even on that ignition tick.
    const loaded = lifting ? support : undefined
    if (loaded && !loaded.permits(ship, ground)) return stop('support')
    if ((!loaded && stats.clearanceMargin < 0) || (h < 2 && stats.horizontal > 0.3))
      return stop('clearance')

    const land = stats.mode === 'land'
    const error = stats.height - h
    const brake = Math.min(3, stats.thrustMargin * 0.45)
    // Planning allowance, not a guaranteed endurance. Reprice each tick,
    // including gravity losses, lateral trim and a shared RCS reserve.
    const distance = Math.abs(error) + Math.max(0, v.z) ** 2 / (2 * g)
    const seconds = 12 + distance / (land ? 50 : 5) + 2 * Math.sqrt((2 * distance) / brake)
    const budget = Math.abs(v.z) + stats.horizontal + g * seconds
    stats.estimatedKg = 10 + mass * -Math.expm1(-budget / engineExhaust(level))
    if (ship.fuel < stats.estimatedKg) return stop('fuel')

    // Smooth the constant-deceleration speed curve into a shallow flare.
    // Feed forward d(targetUp)/dt along the curve, then close on velocity.
    let feed = 0
    if (land) {
      const root = Math.sqrt((2 * brake) ** 2 + 2 * brake * h)
      stats.targetUp = -Math.min(50, 0.35 + root - 2 * brake)
      if (stats.targetUp > -50) feed = (-stats.targetUp * brake) / root
    } else {
      stats.targetUp = Math.max(-5, Math.min(5, error * 0.4))
    }
    const up = Math.max(0, g + feed + 2 * (stats.targetUp - v.z))
    stats.throttle = controls.throttle = Math.min(1, up / (full * target.z))
    if (land) stats.phase = v.z < stats.targetUp - 0.5 ? 'braking' : 'descending'
    else if (Math.abs(error) >= 0.1) stats.phase = error > 0 ? 'climbing' : 'descending'
    else stats.phase = Math.hypot(stats.horizontal, v.z) < 0.1 ? 'hovering' : 'braking'

    // Target hold slews the actual vehicle. Limit the requested tilt to
    // atan(0.28) and compensate only the *current* vertical projection.
    const gain = 0.42 / Math.max(g, up, 1.5 * stats.horizontal)
    target.x = -v.x * gain
    target.y = -v.y * gain
    target.z = 1
    rotate(enu, target, target)
    commanded = true
    return command
  }

  return {
    activate,
    plan,
    cancel() {
      if (active || stats.phase === 'idle') stop('cancelled')
    },
    stats: (): Readonly<typeof stats> => stats,
  }
}
