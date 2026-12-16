import type { Borrowed, Controls, Ship, StepResult, Vec3 } from '../core/contracts'
import { createLocalPose, type LocalPose } from '../core/localPose'
import { preparePatch } from '../planet/ground/contact'
import { createPilot, createShip } from '../ship'
import { createLocalForce } from '../ship/localForce'
import { solarSystem } from '../universe/sol'
import { createBoundary } from './boundary'
import { createContact } from './contact'
import { handoverArc } from './handoverArc'
import { handoverSurface } from './handoverSurface'
import { length } from './integration'
import { createOrbitStepper } from './stepper'

const zero = { x: 0, y: 0, z: 0 }
export const neutral = { throttle: 0, pitch: 0, yaw: 0, roll: 0, strafe: 0, lift: 0, surge: 0 }
export const tick = 1 / 60
export const epoch = 21074220
type Contact = Awaited<ReturnType<typeof createContact>>
type PilotView = Borrowed<Omit<Ship, 'hold' | 'landed'>> & Pick<Ship, 'hold' | 'landed'>

// Single-generation C1106 site. No caller-provided terrain or cached
// collision world can cross a disposal or a change of terrain revision.
export function lunarSite() {
  const system = solarSystem()
  const moon = system.bodies.find((b) => b.id === 'moon')!
  if (moon.atmosphere) throw RangeError('Vacuum required')
  // Match C1106's Vector3.normalize rounding before C805 normalizes again.
  const scale = 1 / Math.sqrt(1 + 0.42 ** 2 + 0.2 ** 2)
  const job = preparePatch(moon.kind, moon.radius, 1106, {
    x: scale,
    y: 0.42 * scale,
    z: 0.2 * scale,
  })
  let patch
  do patch = job.advance(128)
  while (!patch)
  return { moon, system, patch }
}

function distance(a: Vec3, b: Vec3) {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
}

/** Private, 1x, Moon-relative flight. The pilot selects hold and landed
 * from evidence. This owner alone publishes motion, clock and propellant. */
export function createHandover(initial: LocalPose) {
  const { moon, system, patch } = lunarSite()
  const surface = handoverSurface(moon, patch)
  const boundary = createBoundary(system, moon.id, surface, surface.rise)
  const orbit = createOrbitStepper(system, {
    // C304 requests every source. Only distant non-targets use their
    // catalogue spheres. Never fall back to a sphere on the Moon.
    height: (body, ray) => (body.id === moon.id ? surface.height(body, ray) : 0),
  })
  const bridge = createLocalPose(moon, orbit.frame(moon.id), 0, patch.up, patch.height, epoch)
  const ship = createShip(moon.id, initial)
  const axes = createShip(moon.id, initial)
  const identity = {
    position: { ...zero },
    velocity: { ...zero },
    attitude: { ...zero, w: 1 },
    angularVelocity: { ...zero },
  }
  const localPose = structuredClone(identity)
  bridge.toInertial(initial, ship)
  const pilot = createPilot()
  const force = createLocalForce(ship)
  const clock = { ticks: 0, debits: 0, orbitalSeconds: 0, localSeconds: 0, partial: 0 }
  const elapsed = () => clock.ticks * tick + clock.partial
  const time = () => epoch + elapsed()
  let rig: Contact | undefined
  let disposed = false,
    pending = false

  function ready(local: boolean, seconds: number) {
    if (disposed || pending || Boolean(rig) !== local) throw Error('Inactive flight owner')
    if (!(seconds > 0 && seconds <= tick - clock.partial)) throw RangeError('Tick overrun')
  }
  function charge(seconds: number, fuel: number, local: boolean) {
    if (local) clock.localSeconds += seconds
    else clock.orbitalSeconds += seconds
    if (ship.fuel < fuel) clock.debits++
    if (seconds === tick - clock.partial) {
      clock.ticks++
      clock.partial = 0
    } else clock.partial += seconds
  }
  function coverage(state: Ship, seconds: number) {
    bridge.sample(time())
    bridge.toLocal(state, localPose)
    const { position: p, velocity: v, angularVelocity: w } = localPose
    // Centre travel from the proven rotating acceleration bound. C904
    // keeps the same 4 m limit on every substep. Every proxy is within
    // 11 m, leaving >0.99 m for radial projection and roundoff.
    const reach = length(v) * seconds + 10 * seconds ** 2 + 1e-5
    if (!(length(v) <= 12 && length(w) <= 0.2)) throw RangeError('Fast approach')
    if (!(
      Math.max(Math.abs(p.x), Math.abs(p.y)) + reach < 4 &&
      p.z - reach > 25 &&
      p.z + reach < 60
    ))
      throw RangeError('Uncovered sweep')
  }

  function numerical(seconds: number, throttle: number) {
    const next = structuredClone(ship)
    const profile = pilot.plan(next, { ...neutral, throttle }, zero, 0, null)
    if (!((profile.cutoffSeconds ?? Infinity) > seconds)) throw RangeError('Cutoff inside arc')
    const result: StepResult = { seconds: 0, frameId: '', rails: false, reason: 'normal' }
    orbit.advance(next, moon.id, profile, time(), seconds, false, result)
    if (
      result.seconds !== seconds ||
      result.rails ||
      result.frameId !== moon.id ||
      result.reason !== (throttle ? 'thrust' : 'normal')
    )
      throw RangeError('Interrupted orbit')
    pilot.commit(next, seconds)
    return next
  }

  function preview(seconds: number, throttle: number, budget = 256) {
    ready(false, seconds)
    if (ship.hold !== 'manual' || ship.landed) throw RangeError('Expected free manual flight')
    coverage(ship, seconds)
    let next = numerical(seconds, throttle)
    const arc = handoverArc(moon, ship, next, seconds)
    const hit = { ...boundary.sweep(arc, time(), seconds, budget) }
    if (hit.outcome !== 'clear' && hit.outcome !== 'enter')
      throw RangeError('Refused sweep ' + hit.outcome + ' ' + hit.reason)
    let replayM = 0,
      replayMps = 0,
      probes = hit.probes
    if (hit.outcome === 'enter') {
      // Discard the full step. Reprice fuel and integrate only through
      // the outside endpoint. Certify the actual accepted prefix too.
      next = numerical(hit.seconds, throttle)
      const dense = arc.sample(hit.seconds)
      replayM = distance(next.position, dense.position)
      replayMps = distance(next.velocity, dense.velocity)
      const prefix = handoverArc(moon, ship, next, hit.seconds)
      const safe = boundary.sweep(prefix, time(), hit.seconds, budget)
      probes += safe.probes
      if (!(
        replayM < 1e-7 &&
        replayMps < 1e-6 &&
        safe.outcome === 'clear' &&
        safe.padClearance <= 30.0001
      ))
        throw RangeError('Unresolved entry')
    }
    return { ...hit, probes, next, replayM, replayMps, padAcceleration: arc.padAcceleration }
  }

  function publishLocal() {
    const { position, velocity, attitude, spin } = rig!.state
    bridge.sample(time())
    bridge.toInertial({ position, velocity, attitude, angularVelocity: spin }, ship)
  }

  async function advance(seconds: number, throttle: number, budget = 256) {
    const trial = preview(seconds, throttle, budget)
    const fuel = ship.fuel
    if (trial.outcome === 'enter') {
      const local = structuredClone(identity)
      const nextTime =
        trial.seconds === tick - clock.partial
          ? (clock.ticks + 1) * tick
          : clock.ticks * tick + (clock.partial + trial.seconds)
      bridge.sample(epoch + nextTime)
      bridge.toLocal(trial.next, local)
      pending = true
      try {
        const candidate = await createContact(
          {
            ...local,
            spin: local.angularVelocity,
            radius: moon.radius,
            gravity: moon.mu / (moon.radius + patch.height) ** 2,
            kg: ship.dryMass + trial.next.fuel,
          },
          patch,
          moon.spinRate,
        )
        if (
          disposed ||
          ship.hold !== 'manual' ||
          ship.landed ||
          ship.fuel !== fuel ||
          !(candidate.stats().padClearance > 0) ||
          candidate.stats().loadedPads
        ) {
          candidate.dispose()
          throw Error('Stale or obstructed entry')
        }
        rig = candidate
      } finally {
        pending = false
      }
    }
    Object.assign(ship, structuredClone(trial.next))
    charge(trial.seconds, fuel, false)
    if (rig) publishLocal()
    return trial
  }

  function local(seconds: number, controls: Controls, target: Vec3, deny = false) {
    ready(true, seconds)
    const fuel = ship.fuel
    const id = force.plan(controls, target, 0)
    let end = 0,
      poweredDv = 0
    try {
      rig!.advance(
        seconds,
        (a, b, q) => {
          if (a !== end) throw Error('Discontinuous load')
          const part = force.sample(id, a, b, q)
          end = part.end
          poweredDv += (part.force.z * part.seconds) / part.kg
          return part
        },
        (duration) => {
          if (deny) throw Error('Denied debit')
          if (end !== seconds || duration !== seconds || rig!.stats().hull)
            throw Error('Rejected solve')
          force.commit(id, duration)
        },
      )
    } catch (error) {
      force.abort(id)
      throw error
    }
    charge(seconds, fuel, true)
    publishLocal()
    return { poweredDv, flow: force.stats().kgPerSecond }
  }

  function readings() {
    if (!rig || disposed) throw Error('No local world')
    const active = rig
    return {
      state: active.state,
      stats() {
        if (active !== rig) throw Error('Expired contact evidence')
        return active.stats()
      },
    }
  }
  function ground() {
    const { state, stats } = readings()
    bridge.toInertial(identity, axes)
    return {
      clearance: stats().padClearance,
      velocity: state.velocity,
      enu: axes.attitude,
      gravity: moon.mu / length(ship.position) ** 2,
    }
  }
  function release() {
    const { stats } = readings()
    const a = stats()
    const decision = { ...boundary.departure(ship, time()) }
    if (
      decision.outcome !== 'release' ||
      ship.hold !== 'manual' ||
      ship.landed ||
      a.hull ||
      a.loadedPads ||
      a.firstLoad >= 0 ||
      a.contactSeconds ||
      !(a.separationSeconds > 1 && a.padClearance > 40)
    )
      throw RangeError('Unsafe release')
    coverage(ship, tick - clock.partial)
    rig!.dispose()
    rig = undefined
    return decision
  }
  return {
    ship: ship as PilotView,
    preview,
    advance,
    local,
    readings,
    ground,
    release,
    elapsed,
    time,
    clock: clock as Readonly<typeof clock>,
    terrain: {
      grade: surface.grade,
      rise: surface.rise,
      height: patch.height,
      up: { ...patch.up },
    },
    stats: () => ({ disposed, pending, local: Boolean(rig), ...clock }),
    dispose() {
      disposed = true
      rig?.dispose()
      rig = undefined
      orbit.dispose()
      pilot.dispose()
    },
  }
}
