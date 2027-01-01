import { collect } from '../../tools/flight/return-forecast/prefix'
import type {
  Forecast,
  Hold,
  MissionTracker,
  OrbitStepper,
  Pilot,
  PortCommand,
  ShipLog,
  Propulsion,
  ShieldState,
  Ship,
  StarSystem,
  StepResult,
} from '../core/contracts'
import { createAutopilot } from './autopilot'
import { createEntry } from './entry'
import { createGroundGuard } from './groundGuard'
import { airSample, evaluateAir, publishAir } from '../physics/air'
import type { createLanding, LandingOptions } from './landing'
import { createPortControl, type PortTools } from './portControl'
import { createPlanning } from './planning'
import { createPresentation } from './presentation'
import {
  copyTranslation,
  type Navigation,
  type Terrain,
  telemetry,
  translation,
  vector,
  zeroControls,
} from './telemetry'

export const groundReason = 'ground ahead'
export const warpRates = [1, 2, 5, 10, 100, 1000, 10000, 100000] as const

const coast: Propulsion = {
  active: false,
  accelerationAt(_, out) {
    out.x = out.y = out.z = 0
  },
}

function result(): StepResult {
  return { seconds: 0, frameId: '', rails: false, reason: 'normal' }
}

export function createTicks(
  ship: Ship,
  epoch: number,
  dynamics: OrbitStepper,
  preview: OrbitStepper,
  pilot: Pilot,
  engine: number,
  begin?: Forecast['beginPrediction'],
  thermal?: ShieldState,
  surface?: Terrain,
  /** Without it there is no autopilot. */
  system?: StarSystem,
  /** With a system this opens its stations. A flight that never touches
   * down, like the Earth Return forecast, passes no landing or its Rapier. */
  surfaceFlight?: LandingOptions & {
    createLanding: typeof createLanding | null
    shipLog?: ShipLog
    missions?: MissionTracker
  },
) {
  if (
    dynamics === preview ||
    dynamics.presentation === dynamics ||
    dynamics.presentation === preview
  )
    throw new Error('Flight, presentation and partial coasts require distinct samplers')
  const nav: Navigation = {
    controls: zeroControls(),
    target: ship.frameId,
    warp: 1,
    paused: false,
    rails: false,
    nodes: [],
    trajectory: null,
  }
  const missions = surfaceFlight?.missions
  const ports =
    system && surfaceFlight
      ? createPortControl(system, ship, nav, epoch, surfaceFlight.shipLog, surfaceFlight.journal)
      : null
  const simPort = ports?.sampler()
  const visualPort = ports?.sampler()
  const planning = createPlanning(ship, nav, dynamics, warpRates, canCoast, begin)
  const sim = telemetry(dynamics, nav, ship, surface)
  const entry = createEntry(ship, thermal)
  const ground = surface && createGroundGuard(surface, dynamics)
  const visual = telemetry(dynamics.presentation, nav, ship, surface)
  let time = epoch
  let rounding = 0
  let previousZero = false
  let replayRails = false
  let contact = false
  let destroyed = ship.integrity <= 0
  nav.paused = destroyed
  const next = translation()
  const push = vector()
  const step = result()
  const part = result()
  const stats = { ticks: 0, accepted: 0, reason: 'normal', warpDrops: 0 }
  const autopilot = system
    ? createAutopilot({
        ship,
        nav,
        planning,
        system,
        terrain: surface ?? null,
        rates: warpRates,
        refusal,
      })
    : null
  pilot.refresh(ship, engine)
  dynamics.sample(time)
  const landing =
    surfaceFlight?.createLanding && surface
      ? surfaceFlight.createLanding(
          ship,
          nav,
          surface,
          dynamics.sources,
          sim.source,
          epoch,
          surfaceFlight,
          planning,
          autopilot,
        )
      : null
  const gas = airSample()
  const snapshots = createPresentation(
    dynamics.presentation,
    ship,
    time,
    (start, at, seconds, out) => {
      copyTranslation(out, start)
      preview.sample(at)
      preview.advance(out, start.frameId, coast, at, seconds, replayRails, part)
      if (Math.abs(part.seconds - seconds) > 1e-7)
        throw new Error('Unexpected boundary inside a committed interval')
      return part.frameId
    },
  )

  function synchronize() {
    snapshots.reset(ship, time)
  }
  function pause(value: boolean) {
    if (value) {
      landing?.pause()
      ports?.release()
    }
    nav.paused = value || contact || destroyed
    synchronize()
  }
  /** Why a computer may not take the ship now. */
  function refusal() {
    if (ports?.active)
      return ports.attached ? 'Depart the station first' : 'Close station controls first'
    if (destroyed) return 'Hull destroyed · flight ended'
    if (contact || (ship.landed && !landing)) return 'Free flight has ended'
    if (ship.landed || landing?.local) return 'Take off before using the autopilot'
    if (ship.hold === 'pilot') return 'Another pilot has control'
    if (inGas()) return 'Leave the atmosphere first'
    return requiresRealTime() ? 'Let the hull cool first' : ''
  }
  function select(id: string | null) {
    if (id !== null) sim.source(id)
    // The autopilot flies its own directions, whatever the pilot looks at.
    if (!autopilot?.engaged) {
      if (nav.target !== id) planning.cancel('cancelled by target change')
      if (id === null && ship.hold === 'target') ship.hold = 'manual'
    }
    autopilot?.retarget(id)
    nav.target = id
  }
  function hold(value: Hold) {
    if (ship.landed || ports?.active) return false
    if (value === 'pilot' || (value === 'target' && nav.target === null)) return false
    landing?.override()
    autopilot?.disengage()
    planning.cancel('cancelled by manual hold')
    ship.hold = value
    if (pointing()) nav.warp = 1
    return true
  }
  function pointing() {
    return ship.hold === 'target' || ship.hold === 'prograde' || ship.hold === 'retrograde'
  }
  function inGas() {
    if (entry.sample().bodyId !== null) return true
    const body = sim.source(ship.frameId).body
    if (!body.atmosphere) return false
    const top = body.radius + body.atmosphere.top
    const { x, y, z } = ship.position
    return x * x + y * y + z * z <= top * top
  }
  function requiresRealTime() {
    // C406 integrates damage strictly above 1500 K. Vacuum can only
    // cool toward 300 K here. Use the committed temperature (also on
    // restore), not last tick's dose or the saturated heat gauge.
    return inGas() || entry.read().temperatureK > 1500
  }
  function canCoast(): boolean {
    return !ports?.active && !landing?.assisted && !landing?.local && !requiresRealTime()
  }
  function warp(value: number, releaseHold = false) {
    if (ports?.active) return false
    if (value > 1 && (!canCoast() || planning.coastLeft(time) <= 0)) return false
    if (value > 1 && planning.display.guidance && !planning.display.coasting) return false
    if (!warpRates.some((x) => x === value) || contact || destroyed) return false
    // Only a pilot's accepted warp request can relinquish pointing. A refused
    // rate or a clock probe must leave the ship's attitude control untouched.
    if (value > 1 && pointing()) {
      if (!releaseHold || planning.display.guidance || autopilot?.engaged) return false
      ship.hold = 'manual'
    }
    nav.warp = value
    return true
  }

  /** Only an armed burn will change the path. The pilot may never execute
   * the others, so they must not hide the ground behind them. */
  function groundLeft(span: number, rails = false) {
    const burn = planning.display.guidance?.ignition
    return ground ? ground.left(ship, sim.source(ship.frameId), time, span, rails, burn) : Infinity
  }

  /** A coast that needs braking for solid ground now. The first request to
   * warp is refused, or an automatic slowdown comes first. Then the pilot
   * may go on, as after the warning before leaving a moon. */
  function groundAhead() {
    if (!ground || autopilot?.engaged) return ''
    ground.reset()
    // Just after a slowdown, rounding can put its time slightly ahead.
    const left = groundLeft(1)
    if (left === Infinity) ground.accepted = false
    if (ground.accepted) return 'accepted'
    if (left > 1) return ''
    ground.accepted = true
    return 'warn'
  }

  function openPort(tools: PortTools) {
    if (!ports) return 'Stations unavailable'
    if (!ports.active) {
      if (ship.landed || landing?.local || landing?.assisted)
        return 'Finish the landing or climb to orbit first'
      const issue = refusal()
      if (issue) return issue
      // Even a coasting computer still sets the warp rate.
      if (autopilot?.engaged || planning.display.guidance || nav.nodes.length)
        return 'Finish guidance and clear the burn plan first'
      if (landing?.active) landing.command({ type: 'close' })
    }
    ports.select(tools, time)
    return ''
  }
  function portCommand(c: PortCommand, level: number, shieldLevel = 0) {
    const before = time
    const frozen = ports?.frozen
    ports?.command(c, level, (arrival, service) => {
      // A committed station manoeuvre or fuel change invalidates the
      // previous descent estimate. Merely inspecting a quote does not.
      if (c.type !== 'capture' || ports?.attached) landing?.resetNotices()
      if (arrival !== undefined) {
        // Quotes can span several days at an outer planet. Thermal
        // integration supports at most one day in a vacuum trial.
        for (let rest = arrival - time; rest > 0; rest -= 86400) {
          entry.prepare(Math.min(rest, 86400), shieldLevel)
          entry.commit()
        }
        time = arrival
        rounding = 0
        dynamics.sample(time)
        planning.advance(time, false, false)
        landing?.updateClock(time)
      }
      if (service) entry.service()
      previousZero = replayRails = false
      pilot.refresh(ship, level)
      synchronize()
    })
    if (!frozen && ports?.frozen) synchronize()
    return time - before
  }
  function berthed(seconds: number, shieldLevel: number) {
    const dt = Math.min(1 / 60, seconds)
    entry.prepare(dt, shieldLevel)
    entry.commit()
    const before = time
    const corrected = dt - rounding
    time += corrected
    rounding = time - before - corrected
    ports!.carry(time)
    ground?.forget()
    dynamics.sample(time)
    landing?.updateClock(time)
    stats.ticks++
    stats.accepted = dt
    stats.reason = 'docked'
    snapshots.push(ship, time, false)
  }

  function attempt(
    profile: Propulsion,
    requested: number,
    canUseRails: boolean,
    shieldLevel: number,
  ) {
    copyTranslation(next, ship)
    dynamics.advance(next, ship.frameId, profile, time, requested, canUseRails, step, entry.trial)
    const dt = step.seconds
    const boundary =
      step.reason === 'approach' || step.reason === 'atmosphere' || step.reason === 'surface'
    if (
      !(dt >= 0 && dt <= requested) ||
      (dt === 0 && (!boundary || previousZero)) ||
      (dt < requested && !boundary) ||
      (step.rails && !canUseRails)
    )
      throw new RangeError('Invalid accepted flight interval')
    sim.source(step.frameId)
    const r = next.position
    const v = next.velocity
    if (
      !Number.isFinite(r.x + r.y + r.z + v.x + v.y + v.z) ||
      (r.x === 0 && r.y === 0 && r.z === 0)
    )
      throw new RangeError('Invalid integrated state')
    return entry.prepare(dt, shieldLevel).integrity === 0
  }

  function impact() {
    contact = !!landing?.failure
    if (landing?.crashed) entry.impact()
    destroyed = ship.integrity <= 0
    stats.reason = landing?.failure || 'hull destroyed'
    nav.warp = 1
    nav.rails = false
    autopilot?.disengage('')
    planning.cancel()
    pause(true)
  }

  // Near the pads, Rapier owns one short accepted interval. The orbital
  // solver and its propulsion profile must never repeat that interval.
  function localStep(seconds: number, level: number, shield: number) {
    if (!landing) return
    const dt = Math.min(seconds, 1 / 60)
    ground?.forget()
    nav.warp = 1
    nav.rails = false
    const body = landing.body
    evaluateAir(body, ship, ship.dryMass + ship.fuel, gas)
    publishAir(entry.trial, gas.density ? body.id : null, gas)
    if (!landing.step(dt, level, sim.aim(ship))) {
      stats.accepted = 0
      stats.reason = landing.failure || 'preparing landing gear'
      if (landing.failure) impact()
      else synchronize()
      return
    }
    const failed = ship.integrity <= 0
    entry.prepare(dt, shield)
    entry.commit()
    if (failed) ship.integrity = 0
    pilot.refresh(ship, level)
    const corrected = dt - rounding
    const before = time
    time += corrected
    rounding = time - before - corrected
    previousZero = replayRails = false
    dynamics.sample(time)
    landing.updateClock(time)
    stats.ticks++
    stats.accepted = dt
    stats.reason = ship.landed ? 'supported' : 'landing gear'
    destroyed = ship.integrity <= 0
    if (landing.failure || destroyed) impact()
    else snapshots.push(ship, time, false)
  }
  /** The W1 scheduler supplies wall time. Only advance an accepted sim interval.
   * Stage translations away from the ship until every boundary check succeeds. */
  function tick(seconds: number, level: number, shieldLevel = 0) {
    if (nav.paused) return
    if (!(seconds > 0 && Number.isFinite(seconds))) throw new RangeError('Invalid fixed step')
    if (ports?.frozen) {
      stats.accepted = 0
      stats.reason = 'transfer quote'
      return
    }
    if (ports?.attached) return berthed(seconds, shieldLevel)
    landing?.prepare(time, level)
    if (ports?.active && (landing?.local || landing?.active || inGas())) ports.close()
    if (landing?.failure) return impact()
    if (landing?.local) return localStep(seconds, level, shieldLevel)
    let nextTime: number
    let nextRounding: number
    let powered: boolean
    let braking: boolean
    let falling = false
    let realTime: boolean
    const computer = autopilot?.engaged ? autopilot : null
    // Pass an encounter at 1× before the computer warps on, as a pilot would.
    computer?.update(time, level, requiresRealTime() || step.reason === 'approach')
    try {
      const trial =
        planning.prepare(time, seconds, level) ?? computer?.prepare(time, seconds, level) ?? null
      if (trial) Object.assign(nav.controls, trial.controls)
      const dockAim = ports?.prepare(time)
      const profile = pilot.plan(
        ship,
        nav.controls,
        trial?.target ?? dockAim ?? landing?.aim ?? sim.aim(ship),
        level,
        nav.nodes[0] ?? null,
      )
      // W6 reuses this profile. Its active flag is cleared at commit.
      powered = profile.active
      if (powered) {
        // Turning alone leaves the ship on the same fall.
        profile.accelerationAt(0, push)
        if (push.x || push.y || push.z) ground?.forget()
      }
      let margin = computer?.engaged ? computer.coastLeft(time) : planning.coastLeft(time)
      // A selected rate must be safe before the first solver request.
      realTime = requiresRealTime()
      let rate = powered || trial || margin <= 0 || pointing() || realTime ? 1 : nav.warp
      let rails = rate >= 1000
      if (rate === 1) ground?.reset()
      else if (ground && !computer) {
        const span = seconds * rate
        let left = groundLeft(span + 1, rails)
        // The other bodies can lift a ship clear of the ground that its
        // Kepler orbit meets. Fly this stretch with their pull and see.
        if (rails && left <= span) {
          rails = false
          left = groundLeft(span + 1)
        }
        if (left === Infinity) ground.accepted = false
        else if (left <= Math.min(span, margin) && !ground.accepted) {
          falling = ground.accepted = true
          margin = left
          if (left <= 0) rate = 1
        }
      }
      if (rate === 1) ports?.guard(time)
      const canUseRails = rails && rate >= 1000
      braking = nav.warp > 1 && margin <= seconds * rate
      const interval = trial?.seconds ?? (rate > 1 ? Math.min(margin, seconds * rate) : seconds)
      const requested = realTime ? Math.min(interval, 1 / 60) : interval
      if (attempt(profile, requested, canUseRails, shieldLevel)) {
        // A hot hull can fail within a single step, even in vacuum.
        // Re-evaluate from the committed state. Only the first failing
        // interval may charge the engine, clock and thermal state.
        let lo = 0
        let hi = step.seconds
        for (let i = 0; i < 40 && hi - lo > 1e-8; i++) {
          const mid = (lo + hi) / 2
          if (attempt(profile, mid, canUseRails, shieldLevel)) hi = step.seconds
          else lo = mid
        }
        if (!attempt(profile, hi, canUseRails, shieldLevel))
          throw new RangeError('Unresolved hull failure')
      }
      const dt = step.seconds
      const corrected = dt - rounding
      nextTime = time + corrected
      nextRounding = nextTime - time - corrected
      dynamics.sample(nextTime)
      planning.accept(profile, dt)
    } catch (error) {
      entry.cancel()
      planning.cancel('cancelled after invalid step')
      computer?.fault('invalid step')
      dynamics.sample(time)
      throw error
    }
    const changedFrame = ship.frameId !== step.frameId
    pilot.commit(ship, step.seconds)
    if (entry.commit()) pilot.refresh(ship, level)
    copyTranslation(ship, next)
    ship.frameId = step.frameId
    previousZero = step.seconds === 0
    replayRails = step.rails
    time = nextTime
    rounding = nextRounding
    landing?.updateClock(time)
    const deflected = ports?.after(time)
    if (
      ports?.active &&
      (changedFrame ||
        entry.sample().bodyId !== null ||
        step.reason === 'surface' ||
        ship.integrity <= 0)
    )
      ports.close()
    collect(
      ship,
      nav.controls,
      stats.ticks,
      !computer &&
        !deflected &&
        !ports?.active &&
        level === 0 &&
        shieldLevel === 0 &&
        nav.warp === 1 &&
        step.seconds === 1 / 60 &&
        !step.rails &&
        !nav.nodes.length &&
        !nav.trajectory &&
        (step.reason === 'normal' || step.reason === 'thrust'),
    )
    stats.ticks++
    stats.accepted = step.seconds
    stats.reason = step.reason
    if (braking && step.reason === 'normal' && !computer)
      stats.reason = falling ? groundReason : 'approaching burn'
    // Something else stopped the ship first, so the pilot hasn't seen it.
    if (ground && falling && stats.reason !== groundReason) ground.accepted = false
    destroyed = ship.integrity <= 0
    if (destroyed) stats.reason = 'hull destroyed'
    if (
      powered ||
      realTime ||
      braking ||
      changedFrame ||
      destroyed ||
      entry.sample().bodyId !== null ||
      step.reason !== 'normal'
    ) {
      if (nav.warp > 1) stats.warpDrops++
      nav.warp = 1
    }
    nav.rails = step.rails && nav.warp >= 1000
    contact = step.reason === 'surface'
    if (contact && landing && !destroyed) {
      entry.impact()
      destroyed = true
    }
    if (destroyed) planning.cancel('hull destroyed')
    if (deflected && !contact && !destroyed && !ports?.active) {
      // A station impact invalidates both the burn plan and the flight
      // computer's correction target. Do not spend fuel pushing against
      // the fender. Leave the pilot on the deflected path with control.
      stats.reason = 'station contact'
      ground?.forget()
      computer?.disengage('')
      planning.cancel('stopped at station')
      if (landing?.assisted) landing.command({ type: 'cut' })
      nav.controls.throttle = 0
    }
    // A forecast assumes a ballistic coast in the burn's original frame.
    // Leave an interrupted node unarmed for a fresh look in Orbit.
    if (planning.display.coasting && !changedFrame && !contact) {
      if (step.reason === 'approach') planning.cancel('stopped on approach')
      else if (step.reason === 'atmosphere' || realTime || entry.sample().bodyId !== null)
        planning.cancel('stopped · check heat and atmosphere')
    }
    planning.advance(time, changedFrame, contact)
    if (contact || destroyed) {
      computer?.disengage('')
      pause(true)
    } else if (deflected) synchronize()
    else snapshots.push(ship, time, !powered)
    computer?.pace(time)
  }
  function present(alpha: number) {
    const pose = snapshots.sample(alpha)
    return visual.read(
      pose.ship,
      pose.time,
      landing?.field.display,
      visualPort?.(pose.ship.frameId, pose.ship.position, pose.time),
      ports?.log.outfit,
      missions?.merit,
      landing?.nightRings,
    )
  }
  return {
    ship,
    nav,
    planning,
    autopilot,
    landing,
    ports,
    missions,
    openPort,
    portCommand,
    groundAhead,
    /** The survey has its own limits near the ground. */
    acceptGround() {
      if (ground) ground.accepted = true
    },
    entry,
    inGas,
    tick,
    pause,
    select,
    hold,
    warp,
    present,
    synchronize,
    current: () =>
      sim.read(
        ship,
        time,
        landing?.field.display,
        simPort?.(ship.frameId, ship.position, time),
        ports?.log.outfit,
        missions?.merit,
        landing?.nightRings,
      ),
    refresh: (level: number) => pilot.refresh(ship, level),
    stats: () => stats,
    get contact() {
      return contact
    },
    get destroyed() {
      return destroyed
    },
    get endCause() {
      if (landing?.failure) return landing.failure
      if (contact) return landing ? 'Surface impact' : 'Surface contact · free flight ended'
      return destroyed ? 'Hull destroyed by heating' : ''
    },
    dispose() {
      nav.paused = true
      missions?.dispose()
      ports?.dispose()
      landing?.dispose()
      autopilot?.dispose()
      planning.close()
      planning.cancel()
      pilot.dispose()
      entry.dispose()
      preview.dispose()
      dynamics.dispose()
    },
  }
}
export type Ticks = ReturnType<typeof createTicks>
