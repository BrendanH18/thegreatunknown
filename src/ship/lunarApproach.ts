import { Quaternion, Vector3 } from 'three'
import type { Body, Controls, Journal, Ship, Vec3 } from '../core/contracts'
import { createLocalPose } from '../core/localPose'
import { facet, padExclusions, type Patch } from '../planet/ground/contact'
import { engineExhaust, thrust } from './burn'

const dt = 1 / 60,
  align = 20,
  duration = 290,
  reserve = 500
const zero = { x: 0, y: 0, z: 0 }
export type ApproachState = { ship: Ship; time: number; journal: Journal; engineLevel: number }
type Phase = 'idle' | 'slew' | 'brake' | 'vertical' | 'handoff' | 'refused' | 'aborted'

// Boundary conditions at braking start and at the top of a final 45 s
// vertical approach. These reference curves never write to the ship.
function track(p: number, v: number, a: number, finish = 0, rate = 0) {
  const T = duration
  const d = finish - p - T * v - (a * T * T) / 2
  const s = (rate - v - a * T) * T
  const b = -a * T * T
  const c3 = 10 * d - 4 * s + b / 2,
    c4 = -15 * d + 7 * s - b,
    c5 = 6 * d - 3 * s + b / 2
  return (time: number, x: number, w: number) => {
    const t = Math.min(T, time),
      u = t / T
    const position =
      p + t * (v + (a * t) / 2) + u ** 3 * (c3 + u * (c4 + u * c5)) + rate * (time - t)
    const speed = v + a * t + (u * u * (3 * c3 + u * (4 * c4 + 5 * u * c5))) / T
    const accel = time >= T ? 0 : a + (u * (6 * c3 + u * (12 * c4 + 20 * u * c5))) / (T * T)
    return accel + 0.032 * (position - x) + 0.3 * (speed - w)
  }
}

// One owner, one pass and one trusted C305 R3 patch. The owner publishes
// requested hold changes and steps C206/C304. This adapter only observes.
export function createLunarApproach(moon: Body, patch: Patch) {
  const parent = { id: moon.id, position: zero, velocity: zero, parent: null }
  const bridge = createLocalPose(moon, parent, 0, patch.up, patch.height, 0)
  const local = {
    position: new Vector3(),
    velocity: new Vector3(),
    attitude: new Quaternion(),
    angularVelocity: new Vector3(),
  }
  const controls: Controls = {
    throttle: 0,
    pitch: 0,
    yaw: 0,
    roll: 0,
    lift: 0,
    surge: 0,
    strafe: 0,
  }
  const target = new Vector3(),
    aim = new Vector3(),
    speed = new Vector3(),
    r = new Vector3(),
    cross = new Vector3()
  const spin = new Vector3().copy(moon.pole).multiplyScalar(moon.spinRate)
  const command = { hold: 'target' as const, controls, target }
  const { position: p, velocity: v } = local
  type Curve = ReturnType<typeof track>
  let x: Curve | undefined, y: Curve | undefined, z: Curve | undefined
  let phase: Phase = 'idle',
    reason = '',
    ticks = 0,
    epoch = 0,
    level = -1,
    usable = 0,
    pending = false
  let owner: Ship,
    journal: Journal,
    previousFuel = 18000
  const active = () => phase === 'slew' || phase === 'brake' || phase === 'vertical'
  function stop(end: Phase, why: string) {
    phase = end
    reason = why
    pending = false
    controls.throttle = 0
    target.setScalar(0)
    return null
  }
  function refuse(why: string) {
    return stop('refused', why)
  }
  function observe(state: ApproachState, at: number, hold: 'manual' | 'target') {
    const { ship, time } = state
    if (
      ship !== owner ||
      state.journal !== journal ||
      time !== at ||
      !Number.isFinite(time) ||
      Math.abs(time) >= 1e9 ||
      ship.frameId !== 'moon' ||
      ship.hold !== hold ||
      ship.landed
    )
      return 'stale'
    if (!(
      level === state.engineLevel &&
      journal.upgrades.engine === level &&
      Number.isInteger(level) &&
      level >= 0 &&
      level <= 3
    ))
      return 'engine'
    const { attitude: q, dryMass, fuel } = ship
    if (!(
      dryMass === 6000 &&
      ship.integrity === 1 &&
      ship.heat === 0 &&
      fuel <= previousFuel &&
      fuel > reserve &&
      Math.abs(Math.hypot(q.x, q.y, q.z, q.w) - 1) < 1e-8 &&
      Math.abs(ship.deltaV - engineExhaust(level) * Math.log1p(fuel / dryMass)) < 1e-8
    ))
      return 'ledger'
    try {
      bridge.sample(time)
      bridge.toLocal(ship, local)
    } catch {
      return 'pose'
    }
    if (!(p.z > 40 && local.angularVelocity.length() < 2)) return 'unsafe'
    return ''
  }
  // site is an independently sampled Moon-relative origin at state.time.
  function arm(state: ApproachState, site: Vec3) {
    if (phase !== 'idle') return false
    owner = state.ship
    journal = state.journal
    epoch = state.time
    level = state.engineLevel
    const error = observe(state, epoch, 'manual')
    const up = new Vector3(1, 0.42, 0.2).normalize()
    if (error) refuse(error)
    else if (
      moon.id !== 'moon' ||
      moon.atmosphere ||
      patch.kind !== moon.kind ||
      patch.radius !== moon.radius ||
      patch.seed !== 1106 ||
      !(
        up.distanceTo(patch.up) < 1e-14 && r.copy(site).distanceTo(bridge.origin.position) < 1e-7
      ) ||
      patch.excluded.length !== 32768 ||
      patch.excluded.some(Boolean)
    )
      refuse('site')
    else if (!(
      Math.abs(p.x + 229000) < 10000 &&
      Math.abs(p.y) < 20000 &&
      v.x > 1550 &&
      v.x < 1700 &&
      Math.abs(v.y) < 60 &&
      v.z > 150 &&
      v.z < 250 &&
      p.z > 38000 &&
      p.z < 60000
    ))
      refuse('pass')
    else {
      usable =
        engineExhaust(level) * Math.log((owner.dryMass + owner.fuel) / (owner.dryMass + reserve))
      if (!(usable >= 2500)) refuse('reserve')
      else {
        phase = 'slew'
        previousFuel = owner.fuel
      }
    }
    return active()
  }
  // Borrow until the next call. Only the owner can apply this request.
  function plan(state: ApproachState, input: Controls) {
    if (!active()) return null
    if (pending) return refuse('pending')
    if (state.ship.fuel !== previousFuel) return refuse('ledger')
    const error = observe(state, epoch + ticks * dt, 'target')
    if (error) return refuse(error)
    if (
      input.pitch !== 0 ||
      input.yaw !== 0 ||
      input.roll !== 0 ||
      input.throttle !== 0 ||
      input.lift !== 0 ||
      input.surge !== 0 ||
      input.strafe !== 0
    )
      return stop('aborted', 'manual')
    pending = true
    const t = ticks * dt - align
    const ship = state.ship
    if (t < 0) {
      aim.set(-7.87, 0, -4.48)
      bridge.impulseToInertial(aim, target)
      return command
    }
    if (!x || !y || !z) {
      if (!(
        Math.abs(p.x + 197000) < 14000 &&
        Math.abs(p.y) < 20000 &&
        p.z > 45000 &&
        p.z < 62000 &&
        v.x > 1550 &&
        v.x < 1700 &&
        Math.abs(v.y) < 60 &&
        v.z > 140 &&
        v.z < 210
      ))
        return refuse('window')
      x = track(p.x, v.x, -7.7)
      y = track(p.y, v.y, 0)
      z = track(p.z, v.z, -6, 270, -5)
    }
    phase = t < duration ? 'brake' : 'vertical'
    aim.set(x(t, p.x, v.x), y(t, p.y, v.y), z(t, p.z, v.z))
    // Transform the requested rotating acceleration into an inertial
    // engine vector. The pilot still has to turn with finite torque.
    r.copy(ship.position)
    bridge.impulseToInertial(v, speed)
    bridge.impulseToInertial(aim, target)
    target.addScaledVector(r, moon.mu / r.length() ** 3)
    target.addScaledVector(cross.crossVectors(spin, speed), 2)
    cross.crossVectors(spin, r)
    target.add(cross.crossVectors(spin, cross))
    const throttle = (target.length() * (ship.dryMass + ship.fuel)) / thrust

    if (!(throttle > 0 && throttle <= 1)) return refuse('power')
    if (!(aim.set(0, 0, -1).applyQuaternion(ship.attitude).angleTo(target) < 0.08))
      return refuse('alignment')
    controls.throttle = throttle
    return command
  }
  function covered() {
    const reach = v.length() * dt + 10 * dt ** 2 + 1e-5
    if (!(
      Math.max(Math.abs(p.x), Math.abs(p.y)) + reach < 4 &&
      p.z - reach > 25 &&
      p.z + reach < 60 &&
      v.length() <= 12 &&
      Math.abs(p.z - 45) < 0.01 &&
      Math.abs(v.z + 5) < 0.01 &&
      Math.hypot(v.x, v.y) < 0.01 &&
      local.angularVelocity.length() < 0.01 &&
      aim.set(0, 0, -1).applyQuaternion(local.attitude).z > Math.cos(0.08)
    ))
      return false
    for (const a of [-3, 3])
      for (const b of [-3, 3]) {
        aim.set(a, b, 7.75).applyQuaternion(local.attitude).add(p)
        if (padExclusions(patch, aim.x, aim.y)) return false
        const gap = aim.z - 0.25 - facet(patch, aim.x, aim.y, r)
        if (!(gap > 30 && gap < 50)) return false
      }
    return true
  }
  function accept(state: ApproachState) {
    if (!active()) return false
    const error = pending ? observe(state, epoch + (ticks + 1) * dt, 'target') : 'unplanned'
    if (error) {
      refuse(error)
      return false
    }
    previousFuel = owner.fuel
    pending = false
    ticks++
    if (ticks === (align + duration + 45) * 60) {
      if (!covered()) {
        refuse('coverage')
        return false
      }
      stop('handoff', '')
    }
    return true
  }
  return {
    arm,
    plan,
    accept,
    abort() {
      if (active()) stop('aborted', 'cancelled')
    },
    status: () => ({
      phase,
      reason,
      ticks,
      usable,
      level,
      pending,
      hold: active() ? 'target' : 'manual',
    }),
  }
}
