import type { Body, Controls, GearPhase, LandingGear, Ship, Surface, Vec3 } from '../core/contracts'
import { earthStand } from '../ship/departure'
import { createLocalForce } from '../ship/localForce'
import { landingContact, landingRuntime } from './landingContact'
import { norm, vec } from './vectors'

const idle = { throttle: 0, pitch: 0, yaw: 0, roll: 0, strafe: 0, lift: 0, surge: 0 }
const tick = 1 / 60
type Contact = ReturnType<typeof landingContact>

export function quietSupport({
  pose,
  reading: a,
}: {
  pose: Contact['pose']
  reading: Pick<Contact['reading'], 'hull' | 'tilt' | 'nearPads' | 'padClearance'>
}) {
  return (
    !a.hull &&
    a.tilt <= 12 &&
    a.nearPads >= 3 &&
    Math.abs(a.padClearance) < 0.01 &&
    norm(pose.velocity) < 0.04 &&
    norm(pose.angularVelocity) < 0.02
  )
}

/** One owner from the last metres of descent through powered separation.
 * The flight clock advances exactly when step returns true. */
export function createLandingGear(ship: Ship, surface: Surface): LandingGear {
  return session(ship, surface)
}

/** Validate against live terrain before the caller replaces the previous flight.
 * Return the same prepared contact world for the first resumed tick. */
export async function restoreLandingGear(
  ship: Ship,
  surface: Surface,
  body: Body,
  time: number,
  signal: AbortSignal,
): Promise<LandingGear> {
  signal.throwIfAborted()
  if (!ship.landed || ship.hold !== 'manual') throw Error('Expected a saved landing')
  const gear = session(ship, surface)
  try {
    await gear.enter(body, time, signal)
    signal.throwIfAborted()
    if (gear.phase !== 'supported') throw Error(gear.message || 'Unverified landing')
    return gear
  } catch (error) {
    gear.dispose()
    throw error
  }
}

function session(ship: Ship, surface: Surface) {
  const stage = { ...ship }
  const motor = createLocalForce(stage)
  const anchor = vec()
  let phase: GearPhase = 'free'
  let message = ''
  let disposed = false
  let warmed = false
  let body: Body
  let runtime: Awaited<ReturnType<typeof landingRuntime>>
  let rig: Contact | undefined
  let cancel: (() => void) | undefined
  let expected = 0
  let settling = false
  let streak = 0
  let bearing = 0
  let impulse = 0
  let weight = 0
  let ticks = 0
  let spent = 0
  let peakImpact = 0
  let releaseGap = 0
  const metrics = {
    phase: '',
    ticks,
    spent,
    peakImpact,
    streak,
    bearing,
    releaseGap,
    padClearance: 0,
    loadedMask: 0,
    nearPads: 0,
    upNs: 0,
    weightNs: 0,
    settling,
  }

  function retire() {
    cancel?.()
    rig?.dispose()
    rig = undefined
  }
  function fault(reason: string) {
    retire()
    phase = 'fault'
    message = reason
    return false
  }
  function warm() {
    if (disposed || warmed) return
    if (phase === 'offline') {
      phase = 'free'
      message = ''
    }
    warmed = true
    // Share the in-flight import. A transient prefetch failure gets
    // one fresh attempt at entry, never a new fetch on every tick.
    void landingRuntime().catch(() => {})
  }
  async function enter(primary: Body, time: number, signal?: AbortSignal) {
    if (disposed || phase !== 'free') return
    body = primary
    if (!(
      ship.frameId === body.id &&
      ship.integrity > 0 &&
      ship.dryMass > 0 &&
      ship.fuel >= 0 &&
      Number.isFinite(ship.dryMass + ship.fuel) &&
      body.mu > 0 &&
      Number.isFinite(time) &&
      ['rocky', 'desert', 'ice', 'volcanic', 'ocean'].includes(body.kind)
    )) {
      fault('Landing gear unavailable here')
      return
    }
    expected = time
    ticks = spent = peakImpact = streak = bearing = releaseGap = 0
    settling = false
    phase = 'preparing'
    message = 'Preparing landing gear'
    let stop!: () => void
    const stopped = new Promise<null>((resolve) => {
      stop = () => resolve(null)
    })
    cancel = stop
    const timeout = setTimeout(cancel, 10000)
    signal?.addEventListener('abort', cancel, { once: true })
    try {
      const R = await Promise.race([landingRuntime().catch(() => null), stopped])
      if (disposed || signal?.aborted) return
      if (!R) {
        if (ship.landed) fault('Cannot verify landing gear · retry loading')
        else {
          // No rig has ever owned this pose. The orbital integrator can
          // still fly it, including through a powered climb to safety.
          phase = 'offline'
          warmed = false
          message = 'Gear offline · climb or retry'
        }
        return
      }
      runtime = R
      rig = landingContact(R, body, ship, surface, time)
      const a = rig.reading
      if (!(a.gravity > 0 && a.padClearance >= -0.01 && !a.hull)) {
        fault('Landing gear obstructed')
      } else if (ship.landed) {
        if (ship.hold !== 'manual' || !quietSupport(rig)) {
          fault('Saved gear position does not match the ground')
          return
        }
        rig.rest()
        phase = 'supported'
        message = 'Landed · select Launch to lift off'
      } else {
        phase = 'contact'
        message = 'Gear down · fly to touchdown'
      }
    } catch {
      if (!disposed) fault('Landing gear unavailable · retry the approach')
    } finally {
      clearTimeout(timeout)
      signal?.removeEventListener('abort', cancel)
      cancel = undefined
    }
  }

  // Count real reactions across the whole tick. On uneven terrain one
  // foot may be unloaded. A diagonal and a third nearby foot span the
  // centre. Neither proximity alone nor an instantaneous load suffices.
  function supported(active: Contact) {
    const a = active.reading
    const p = active.pose.position
    if (!quietSupport(active)) {
      streak = 0
      return false
    }
    if (!streak) {
      Object.assign(anchor, p)
      bearing = impulse = weight = 0
    }
    if (Math.hypot(p.x - anchor.x, p.y - anchor.y, p.z - anchor.z) > earthStand.drift) {
      streak = 0
      return false
    }
    const mask = a.loadedMask
    if (a.upNs > 0 && ((mask & 9) === 9 || (mask & 6) === 6)) bearing++
    impulse += a.upNs
    weight += a.weightNs
    if (++streak < earthStand.ticks) return false
    if (bearing >= streak / 2 && Math.abs(impulse / weight - 1) <= 0.1) return true
    streak = 0
    return false
  }

  function parked(active: Contact, reason: string) {
    active.bridge.toInertial(active.pose, ship)
    ship.hold = 'manual'
    message = reason
  }
  function integrate(
    active: Contact,
    seconds: number,
    level: number,
    controls: Readonly<Controls>,
    aim: Readonly<Vec3>,
    launch: boolean,
  ) {
    const { bridge, pose, reading: a } = active
    const opening = phase === 'supported'
    if (opening && (!launch || !ship.fuel || controls.throttle === 0)) {
      parked(
        active,
        !ship.fuel
          ? 'Landed · tank empty'
          : launch
            ? 'Raise throttle to launch'
            : 'Landed · select Launch to lift off',
      )
      return
    }
    Object.assign(stage, ship)
    if (settling) stage.hold = 'manual'
    const id = motor.plan(settling ? idle : controls, aim, level)
    if (opening) {
      const load = motor.sample(id, 0, seconds, pose.attitude)
      if (load.force.z <= a.gravity * load.kg) {
        motor.abort(id)
        parked(active, 'Thrust below weight · raise throttle')
        return
      }
    }
    active.advance(seconds, motor, id)
    motor.commit(id, seconds)
    const launchReaction =
      (opening || phase === 'lifting') && pose.velocity.z > 0 && a.closingMps < 0.05
    const touched = Boolean(a.loadedMask) && !launchReaction
    const failed =
      a.hull ||
      a.padClearance < -0.05 ||
      (touched &&
        (a.tilt > 12 || a.closingMps > (settling ? 6 : 2) || a.slipMps > (settling ? 4 : 1.5)))
    if (touched) peakImpact = Math.max(peakImpact, a.closingMps)
    if (!failed && touched && !settling) {
      settling = true
      phase = 'contact'
      streak = 0
      message =
        a.gravity < 0.15 ? 'Low gravity · gear settling slowly' : 'Gear loaded · engines cut'
    }
    if (!failed && settling && motor.stats().lastFuelKg === 0 && supported(active)) {
      active.rest()
      settling = false
      phase = 'supported'
      message = 'Landed · select Launch to lift off'
    } else if (!failed && !settling && (opening || phase === 'lifting')) {
      phase = 'lifting'
      message = 'Lifting off'
    }

    bridge.toInertial(pose, ship)
    spent += ship.fuel - stage.fuel
    ship.fuel = stage.fuel
    ship.deltaV = stage.deltaV
    ship.landed = phase === 'supported'
    if (settling || ship.landed || failed) ship.hold = 'manual'
    if (failed) {
      ship.integrity = 0
      ship.landed = false
      phase = 'crashed'
      message = a.hull ? 'Hull strike · flight ended' : 'Hard landing · flight ended'
      retire()
    } else if (!a.loadedMask && a.padClearance > 4 && pose.velocity.z > 0) {
      releaseGap = a.padClearance
      phase = 'free'
      message = 'Gear clear · free flight'
      retire()
    }
  }

  function step(
    time: number,
    seconds: number,
    level: number,
    controls: Readonly<Controls>,
    aim: Readonly<Vec3>,
    launch: boolean,
  ) {
    if (!rig || disposed) return false
    if (!(seconds === tick && Math.abs(time - expected) < 1e-5 && ship.frameId === body.id))
      return fault('Landing gear lost flight timing')
    try {
      const p = rig.pose.position
      if (Math.max(Math.abs(p.x), Math.abs(p.y)) > 8) {
        // Rebuild from the last committed inertial pose before approaching
        // a mesh edge. No change to the ship, clock or fuel in this operation.
        const next = landingContact(runtime, body, ship, surface, time)
        rig.dispose()
        rig = next
      }
      rig.bridge.sample(time + seconds)
      integrate(rig, seconds, level, controls, aim, launch)
      expected = time + seconds
      ticks++
      return true
    } catch {
      return fault('Landing gear unavailable · check flight controls')
    }
  }

  return {
    get phase() {
      return phase
    },
    get message() {
      return message
    },
    warm,
    enter,
    step,
    dispose() {
      disposed = true
      retire()
      phase = 'free'
    },
    stats() {
      metrics.phase = phase
      metrics.ticks = ticks
      metrics.spent = spent
      metrics.peakImpact = peakImpact
      metrics.streak = streak
      metrics.bearing = bearing
      metrics.releaseGap = releaseGap
      metrics.padClearance = rig?.reading.padClearance ?? releaseGap
      metrics.loadedMask = rig?.reading.loadedMask ?? 0
      metrics.nearPads = rig?.reading.nearPads ?? 0
      metrics.upNs = rig?.reading.upNs ?? 0
      metrics.weightNs = rig?.reading.weightNs ?? 0
      metrics.settling = settling
      return metrics
    },
  }
}
