import type {
  Borrowed,
  Controls,
  Pilot,
  Propulsion,
  Quaternion,
  Ship,
  State,
  Vec3,
} from '../core/contracts'
import { guidance, integrate, normalize, rotate } from './attitude.ts'

export { createBurnGuidance } from './guidance.ts'
export { createShield } from './shield.ts'

const g0 = 9.80665
const mainThrust = 240_000
const jet = 1500
const arm = 3
const inertia = 36_000
const maxAlpha = (2 * jet * arm) / inertia
const jetExhaust = 300 * g0
const zero = { x: 0, y: 0, z: 0 }

function copyVector(out: Vec3, v: Vec3) {
  out.x = v.x
  out.y = v.y
  out.z = v.z
}

function copyAttitude(out: Quaternion, v: Quaternion) {
  out.x = v.x
  out.y = v.y
  out.z = v.z
  out.w = v.w
}

function exhaust(level: number) {
  if (!Number.isInteger(level) || level < 0 || level > 3)
    throw new RangeError('Invalid engine level')
  return (450 + 15 * level) * g0
}

function checkMass({ dryMass, fuel }: Borrowed<Ship>) {
  if (!(dryMass > 0 && fuel >= 0 && Number.isFinite(dryMass + fuel))) {
    throw new RangeError('Invalid mass')
  }
}

function checkTime(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) throw new RangeError('Invalid elapsed seconds')
}

function checkControls(c: Controls) {
  if (!(
    c.throttle >= 0 &&
    c.throttle <= 1 &&
    Math.abs(c.pitch) <= 1 &&
    Math.abs(c.yaw) <= 1 &&
    Math.abs(c.roll) <= 1 &&
    Math.abs(c.strafe) <= 1 &&
    Math.abs(c.lift) <= 1 &&
    Math.abs(c.surge) <= 1
  )) {
    throw new RangeError('Invalid flight control')
  }
}

function refresh(ship: Ship, level: number) {
  checkMass(ship)
  ship.deltaV = exhaust(level) * Math.log1p(ship.fuel / ship.dryMass)
}

export function createShip(frameId: string, initial: State): Ship {
  const ship: Ship = {
    frameId,
    position: { ...initial.position },
    velocity: { ...initial.velocity },
    attitude: { x: 0, y: 0, z: 0, w: 1 },
    angularVelocity: { ...zero },
    hold: 'manual',
    dryMass: 6000,
    fuel: 18_000,
    heat: 0,
    integrity: 1,
    deltaV: 0,
    landed: false,
  }
  refresh(ship, 0)
  return ship
}

export function createPilot(): Pilot {
  const start = { ...zero, w: 1 }
  const spin = { ...zero }
  const force = { ...zero }
  const alpha = { ...zero }
  const goal = { ...zero }
  const q = { ...start }
  const w = { ...zero }
  const stats = {
    hold: 'manual',
    assisting: false,
    engineLevel: 0,
    mainKgS: 0,
    translationKgS: 0,
    torqueKgS: 0,
    lastFuelKg: 0,
    lastPoweredSeconds: 0,
  }
  let pending: Borrowed<Ship> | null = null
  const burn = { dry: 0, fuel: 0, ve: 0, linearFlow: 0, combinedFlow: 0, pulse: 0, cutoff: 0 }

  function steer(ship: Borrowed<Ship>, c: Controls, target: Vec3) {
    const manual = c.pitch !== 0 || c.yaw !== 0 || c.roll !== 0
    stats.assisting = !manual && burn.fuel > 0 && guidance(ship, start, target, goal)
    burn.pulse = Infinity
    if (stats.assisting) {
      // A bounded torque couple, ending exactly at the requested rate.
      const dx = goal.x - spin.x
      const dy = goal.y - spin.y
      const dz = goal.z - spin.z
      burn.pulse = Math.max(1 / 60, Math.sqrt(dx * dx + dy * dy + dz * dz) / maxAlpha)
      alpha.x = dx / burn.pulse
      alpha.y = dy / burn.pulse
      alpha.z = dz / burn.pulse
    } else {
      alpha.x = c.pitch * maxAlpha
      alpha.y = c.yaw * maxAlpha
      alpha.z = c.roll * maxAlpha
    }
    return (inertia / arm) * (Math.abs(alpha.x) + Math.abs(alpha.y) + Math.abs(alpha.z))
  }

  function fuelAt(t: number) {
    if (t >= burn.cutoff) return 0
    const together = Math.min(t, burn.pulse)
    return Math.max(0, burn.fuel - burn.combinedFlow * together - burn.linearFlow * (t - together))
  }

  function attitudeAt(t: number) {
    copyAttitude(q, start)
    copyVector(w, spin)
    const powered = Math.min(t, burn.cutoff, burn.pulse)
    if (powered > 0) integrate(q, w, alpha, powered)
    if (powered === burn.pulse) copyVector(w, goal)
    if (t > powered) integrate(q, w, zero, t - powered)
    normalize(q)
  }

  // A stale reference must never sample a later burn. Only the identity is
  // per plan. Methods and all numerical scratch are shared by this pilot.
  let profile: Profile
  class Profile implements Propulsion {
    get active() {
      return this === profile && pending !== null && burn.cutoff > 0 && burn.combinedFlow > 0
    }
    // Elapsed seconds from plan, even beyond this tick. An empty tank is
    // inactive at zero. Idle and pulses that leave fuel have no finite cutoff.
    get cutoffSeconds() {
      if (this !== profile) throw new Error('Replaced trial')
      return burn.cutoff
    }
    massAt(t: number) {
      if (!pending || this !== profile) throw new Error('No matching planned trial')
      checkTime(t)
      return burn.dry + fuelAt(t)
    }
    accelerationAt(t: number, out: Vec3) {
      if (!pending || this !== profile) throw new Error('No matching planned trial')
      checkTime(t)
      if (t >= burn.cutoff || burn.linearFlow === 0) {
        out.x = out.y = out.z = 0
        return
      }
      attitudeAt(t)
      rotate(q, force, out)
      const mass = burn.dry + fuelAt(t)
      out.x /= mass
      out.y /= mass
      out.z /= mass
    }
  }

  return {
    refresh,
    plan(ship, c, target, level) {
      pending = null
      checkMass(ship)
      checkControls(c)
      burn.ve = exhaust(level)
      burn.dry = ship.dryMass
      burn.fuel = ship.fuel
      copyAttitude(start, ship.attitude)
      normalize(start)
      copyVector(spin, ship.angularVelocity)
      if (!Number.isFinite(spin.x * spin.x + spin.y * spin.y + spin.z * spin.z))
        throw new RangeError('Invalid spin')
      const couples = steer(ship, c, target)
      const jets = jet * (Math.abs(c.strafe) + Math.abs(c.lift) + Math.abs(c.surge))
      const main = mainThrust * c.throttle
      force.x = jet * c.strafe
      force.y = jet * c.lift
      force.z = -main - jet * c.surge
      stats.engineLevel = level
      stats.hold = ship.hold
      stats.mainKgS = main / burn.ve
      stats.translationKgS = jets / jetExhaust
      stats.torqueKgS = couples / jetExhaust
      burn.linearFlow = stats.mainKgS + stats.translationKgS
      burn.combinedFlow = stats.mainKgS + (jets + couples) / jetExhaust

      // Both circuits drain together until empty or the steering pulse
      // ends. Only translation can run past the end of that pulse.
      burn.cutoff = burn.fuel === 0 ? 0 : burn.fuel / burn.combinedFlow
      if (burn.cutoff > burn.pulse) {
        burn.cutoff =
          burn.linearFlow > 0
            ? burn.pulse + (burn.fuel - burn.pulse * burn.combinedFlow) / burn.linearFlow
            : Infinity
      }
      pending = ship
      profile = new Profile()
      return profile
    },
    commit(ship, seconds) {
      if (ship !== pending) throw new Error('Expected matching uncommitted trial')
      checkTime(seconds)
      if (seconds > 0) {
        attitudeAt(seconds)
        copyAttitude(ship.attitude, q)
        copyVector(ship.angularVelocity, w)
        ship.fuel = fuelAt(seconds)
        ship.deltaV = burn.ve * Math.log1p(ship.fuel / burn.dry)
      }
      stats.lastFuelKg = burn.fuel - ship.fuel
      stats.lastPoweredSeconds = !profile.active
        ? 0
        : Math.min(seconds, burn.cutoff, burn.linearFlow > 0 ? Infinity : burn.pulse)
      pending = null
    },
    stats: () => stats,
    dispose() {
      pending = null
    },
  }
}
