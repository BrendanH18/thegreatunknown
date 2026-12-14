import type {
  Forecast,
  Hold,
  OrbitStepper,
  Pilot,
  Propulsion,
  Ship,
  StepResult,
} from '../core/contracts'
import { createPlanning } from './planning'
import { createPresentation } from './presentation'
import { copyTranslation, type Navigation, telemetry, translation, zeroControls } from './telemetry'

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
  const planning = createPlanning(ship, nav, dynamics, begin)
  const sim = telemetry(dynamics, nav, ship)
  const visual = telemetry(dynamics.presentation, nav, ship)
  let time = epoch
  let rounding = 0
  let previousZero = false
  let contact = false
  const next = translation()
  const step = result()
  const part = result()
  const stats = { ticks: 0, accepted: 0, reason: 'normal', warpDrops: 0 }
  pilot.refresh(ship, engine)
  dynamics.sample(time)
  const snapshots = createPresentation(
    dynamics.presentation,
    ship,
    time,
    (start, at, seconds, out) => {
      copyTranslation(out, start)
      preview.sample(at)
      preview.advance(out, start.frameId, coast, at, seconds, step.rails, part)
      if (Math.abs(part.seconds - seconds) > 1e-7)
        throw new Error('Unexpected boundary inside a committed interval')
      return part.frameId
    },
  )

  function synchronize() {
    snapshots.reset(ship, time)
  }
  function pause(value: boolean) {
    nav.paused = value || contact
    synchronize()
  }
  function select(id: string | null) {
    if (id !== null) sim.source(id)
    if (nav.target !== id) planning.cancel('cancelled by target change')
    nav.target = id
    if (id === null && ship.hold === 'target') ship.hold = 'manual'
  }
  function hold(value: Hold) {
    if (value === 'pilot' || (value === 'target' && nav.target === null)) return false
    planning.cancel('cancelled by manual hold')
    ship.hold = value
    if (pointing()) nav.warp = 1
    return true
  }
  function pointing() {
    return ship.hold === 'target' || ship.hold === 'prograde' || ship.hold === 'retrograde'
  }
  function warp(value: number) {
    if (value > 1 && (pointing() || planning.coastLeft(time) <= 0)) return false
    if (!warpRates.some((x) => x === value) || contact) return false
    nav.warp = value
    return true
  }

  /** The W1 scheduler supplies wall time. Only advance an accepted sim interval.
   * Stage translations away from the ship until every boundary check succeeds. */
  function tick(seconds: number, level: number) {
    if (nav.paused) return
    if (!(seconds > 0 && Number.isFinite(seconds))) throw new RangeError('Invalid fixed step')
    const trial = planning.prepare(time, seconds, level)
    if (trial) Object.assign(nav.controls, trial.controls)
    const profile = pilot.plan(
      ship,
      nav.controls,
      trial?.target ?? sim.aim(ship),
      level,
      nav.nodes[0] ?? null,
    )
    // W6 reuses this profile. Its active flag is cleared at commit.
    const powered = profile.active
    const margin = planning.coastLeft(time)
    const rate = powered || trial || margin <= 0 || pointing() ? 1 : nav.warp
    const canUseRails = !powered && rate >= 1000
    const braking = nav.warp > 1 && margin <= seconds * rate
    const requested = trial?.seconds ?? (rate > 1 ? Math.min(margin, seconds * rate) : seconds)
    copyTranslation(next, ship)
    let nextTime: number
    let nextRounding: number
    try {
      dynamics.advance(next, ship.frameId, profile, time, requested, canUseRails, step)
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
      const corrected = dt - rounding
      nextTime = time + corrected
      nextRounding = nextTime - time - corrected
      dynamics.sample(nextTime)
    } catch (error) {
      planning.cancel('cancelled after invalid step')
      dynamics.sample(time)
      throw error
    }
    const changedFrame = ship.frameId !== step.frameId
    planning.accept(profile, step.seconds)
    pilot.commit(ship, step.seconds)
    copyTranslation(ship, next)
    ship.frameId = step.frameId
    previousZero = step.seconds === 0
    time = nextTime
    rounding = nextRounding
    stats.ticks++
    stats.accepted = step.seconds
    stats.reason = step.reason
    if (braking && step.reason === 'normal') stats.reason = 'approaching burn'
    if (powered || braking || changedFrame || step.reason !== 'normal') {
      if (nav.warp > 1) stats.warpDrops++
      nav.warp = 1
    }
    nav.rails = step.rails && nav.warp >= 1000
    contact = step.reason === 'surface'
    planning.advance(time, changedFrame, contact)
    if (contact) pause(true)
    else snapshots.push(ship, time, !powered)
  }
  function present(alpha: number) {
    const pose = snapshots.sample(alpha)
    return visual.read(pose.ship, pose.time)
  }
  return {
    ship,
    nav,
    planning,
    tick,
    pause,
    select,
    hold,
    warp,
    present,
    synchronize,
    current: () => sim.read(ship, time),
    refresh: (level: number) => pilot.refresh(ship, level),
    stats: () => stats,
    get contact() {
      return contact
    },
    dispose() {
      nav.paused = true
      planning.close()
      planning.cancel()
      pilot.dispose()
      preview.dispose()
      dynamics.dispose()
    },
  }
}
export type Ticks = ReturnType<typeof createTicks>
