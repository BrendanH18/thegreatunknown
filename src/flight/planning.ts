import type {
  Borrowed,
  Burn,
  BurnGuidance,
  BurnStatus,
  Forecast,
  OrbitStepper,
  PlanningDisplay,
  PredictionRequest,
  Propulsion,
  Ship,
  State,
} from '../core/contracts'
import {
  armingReserve,
  burnKeys,
  keepsReserve,
  lunarDeparture,
  missedBurn,
  pilotPlan,
  planCost,
  steeringReserve,
} from '../core/burns'
import { createBurnGuidance, createPilot } from '../ship'
import { copyAttitude, integrate } from '../ship/attitude'
import type { Navigation } from './telemetry'

export const overBudget = 'Plan exceeds remaining Δv'
const alignment = 40
const turnProblem = {
  late: 'Not enough time to turn · increase T+ for Burn 1 and choose Update burn',
  fuel: 'Not enough fuel to turn and burn',
  spin: 'Spinning too fast · return to flight and use Stop rotation',
}
// Flown later, this burn spends most of the tank and misses the Moon.
const leaveCourse = ' · Clear all burns, then check Moon course'

// Keep short countdowns (including the first lesson) in real time. Give
// the pilot at least two seconds at the offered rate to slow or abort.
function coastRate(untilIgnition: number, rates: readonly number[]) {
  if (untilIgnition <= 90) return 1
  const left = untilIgnition - alignment
  return rates.findLast((rate) => left >= 2 * rate) ?? 1
}

// Only on Execute. Fly the attitude on a copy until guidance would wait
// or fire. Its target is inertial, so there's no orbit to integrate here.
function checkTurn(
  ship: Ship,
  node: Burn,
  initial: State,
  level: number,
  now: number,
  start: number,
) {
  const attitude = { x: 0, y: 0, z: 0, w: 1 }
  copyAttitude(attitude, ship.attitude)
  const { x, y, z } = ship.angularVelocity
  const trial: Ship = { ...ship, attitude, angularVelocity: { x, y, z }, hold: 'target' }
  // A warped coast leaves the ship spinning freely until the slowdown.
  if (start > now) integrate(attitude, trial.angularVelocity, { x: 0, y: 0, z: 0 }, start - now)
  const pilot = createPilot()
  const guide = createBurnGuidance(trial, node, initial, level)
  let time = start
  let rounding = 0
  // A coast leaves 40 s to steer. Bound even an unwarped rehearsal
  // far beyond the ~400 s to brake the fastest restorable spin.
  for (let i = 0; i < 30_000; i++) {
    const command = guide.plan(time, 1 / 60, level)
    const phase = guide.stats().phase
    if (!command) {
      if (phase === 'fuel') return 'fuel'
      // A coast always leaves the same time to turn, so a later burn
      // doesn't help a ship that can't settle within it.
      return guide.stats().ignition - now >= alignment ? 'spin' : 'late'
    }
    if (phase !== 'aligning') return ''
    const { controls, target, seconds } = command
    const profile = pilot.plan(trial, controls, target, level, node)
    guide.accept(profile, seconds)
    pilot.commit(trial, seconds)
    // Match the flight clock, including the shortened tick at ignition.
    const corrected = seconds - rounding
    const end = time + corrected
    rounding = end - time - corrected
    time = end
  }
  return 'spin'
}

export function planProblem(input: readonly Burn[], now: number, budget: number, reserve = 0) {
  if (!Array.isArray(input) || input.length > 1024) return 'Maximum 1,024 burns'
  let previous = now
  let cost = 0
  for (const node of input) {
    if (!node || !Number.isFinite(node.time) || !(node.time > previous))
      return 'Choose increasing times in the future'
    if (![node.prograde, node.normal, node.radial].every(Number.isFinite))
      return 'Enter finite burn components'
    const speed = Math.hypot(node.prograde, node.normal, node.radial)
    if (!(speed > 1e-8)) return 'Enter a nonzero burn'
    cost += speed
    previous = node.time
  }
  if (cost > budget) return overBudget
  return cost > budget - reserve ? overBudget + keepsReserve(reserve) : ''
}

// Forecasts belong to a single paused chart session. The stepper owns a
// separate tree. The only path from a projection to thrust is arm(). The
// flight computer predicts its own burns and hands them to fly().
export function createPlanning(
  ship: Ship,
  nav: Navigation,
  source: OrbitStepper,
  rates: readonly number[],
  canCoast: () => boolean,
  begin?: Forecast['beginPrediction'],
) {
  const display = {
    state: 'idle' as PlanningDisplay['state'],
    reason: '',
    impulses: 0,
    guidance: null as BurnStatus | null,
    coastRate: 1,
    coasting: false,
    turnTooLate: false,
    own: null as readonly Burn[] | null,
  }
  const stats = { projections: 0, slices: 0, lastMs: 0, worstMs: 0, cancellations: 0 }
  let request: PredictionRequest | null = null
  let epoch = NaN
  let frame = ''
  let id: string | null = null
  let planned = nav.nodes
  let active: BurnGuidance | null = null
  /** The forecast covers the first burn and stops only at its own limits. */
  let armable = false
  let spent = false
  let notice = ''
  let outcome: 'complete' | 'stopped' = 'stopped'
  // Until we have an exact schedule, allow more than the longest full
  // tank burn. Leave time for a manual decision and attitude acquisition.
  let brakeAt = Infinity

  function close() {
    if (request) {
      request.cancel()
      stats.cancellations++
      request = null
    }
    nav.trajectory = null
    armable = false
    display.state = 'idle'
    display.coastRate = 1
    display.turnTooLate = false
    display.impulses = 0
    display.reason = ''
  }

  function project(now: number) {
    close()
    epoch = now
    frame = ship.frameId
    id = nav.target
    planned = nav.nodes
    if (begin) {
      try {
        request = begin(ship, frame, epoch, id, planned)
        stats.projections++
        display.state = 'computing'
        return
      } catch {
        display.reason = 'Cannot start projection'
      }
    } else display.reason = 'Projection unavailable'
    display.state = 'error'
  }

  function before(): State | null {
    const points = nav.trajectory?.points
    const first = nav.nodes[0]
    if (!points || !first) return null
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1]!,
        b = points[i]!
      if (
        a.time === first.time &&
        b.time === first.time &&
        a.frameId === frame &&
        b.frameId === frame
      )
        return a
    }
    return null
  }

  function slice(level: number, budgetMs = 0.7) {
    if (!request) return
    const started = performance.now()
    stats.slices++
    try {
      // A local coast can now resolve thousands of samples within the
      // time budget. Keep checking the clock every 16 probes and retain
      // a finite ceiling even with a coarse or frozen browser timer.
      for (let i = 0; i < 128; i++) {
        const path = request.step(16)
        if (path) {
          request = null
          nav.trajectory = path
          const result = source.stats()
          display.reason = String(result.predictionEnd)
          display.impulses = Number(result.predictionBurns)
          const reached =
            display.impulses === planned.length &&
            (display.reason === 'horizon' || display.reason === 'surface')
          display.state = reached ? 'ready' : 'truncated'
          const limited = display.reason === 'pointLimit' || display.reason === 'timeLimit'
          armable = reached || (limited && display.impulses > 0)
          if (reached) display.reason += ' · ballistic, no drag'
          const initial = before()
          if (!active && initial && planned[0]) {
            const probe = createBurnGuidance(ship, planned[0], initial, level)
            const ignition = probe.stats().ignition
            brakeAt = ignition - alignment
            if (armable && canCoast()) display.coastRate = coastRate(ignition - epoch, rates)
            probe.cancel()
          }
          break
        }
        if (performance.now() - started >= budgetMs) break
      }
    } catch {
      close()
      display.state = 'error'
      display.reason = 'Cannot resolve this path · edit the plan'
    } finally {
      stats.lastMs = performance.now() - started
      stats.worstMs = Math.max(stats.worstMs, stats.lastMs)
    }
  }

  function remaining(nodes: readonly Burn[]) {
    nav.nodes = nodes
    brakeAt = nodes[0] ? nodes[0].time - 400 : Infinity
  }

  function finish(reason = '') {
    if (!active) return
    const result = active.stats()
    outcome = !reason && result.phase === 'complete' ? 'complete' : 'stopped'
    const delivered = spent || result.phase === 'complete'
    if (display.own) {
      // The computer reports its own burns. Its node leaves the map either
      // way, and a burn of the pilot's only once it has started.
      remaining(delivered ? display.own.slice(1) : display.own)
      display.own = null
    } else {
      if (delivered) remaining(nav.nodes.slice(1))
      const cause = result.phase === 'fuel' ? 'stopped · Not enough fuel' : result.phase
      notice = 'Burn ' + (reason || cause) + ' · ' + result.error.toFixed(3) + ' m/s remaining'
    }
    ship.hold = 'manual'
    if (display.coasting) {
      display.coasting = false
      nav.warp = 1
      nav.rails = false
    }
    active = null
    display.guidance = null
    spent = false
    nav.controls.throttle = 0
  }

  function cancel(reason = 'aborted') {
    active?.cancel()
    finish(reason)
  }

  function edit(list: readonly Burn[], now: number, reserve = steeringReserve(ship.deltaV)) {
    const delivered = spent
    // A burn that has started leaves the plan. What the pilot put behind it stays.
    const nodes = pilotPlan(list, nav.nodes, delivered ? [] : display.own, now)
    // Always let the pilot trim a plan that is over the limit.
    const trims = planCost(nodes) < planCost(display.own ?? nav.nodes)
    const invalid = planProblem(nodes, now, trims ? Infinity : ship.deltaV, trims ? 0 : reserve)
    if (invalid) return invalid
    // Without it the editor changed that burn, which still holds the original
    // impulse. Discard it before allowing the pilot to enter a replacement.
    const stale = delivered && nodes.length > 0 && nodes.length === list.length
    const countdown = !!active && !delivered && !display.own
    cancel('aborted by edit')
    if (countdown)
      notice = nodes.length
        ? 'Countdown cancelled · review the new plan'
        : 'Countdown cancelled · plan cleared'
    if (!stale)
      remaining(
        nodes.map(({ time, prograde, normal, radial }) => ({ time, prograde, normal, radial })),
      )
    project(now)
    return stale ? 'Partial burn removed · replan from here' : ''
  }

  function arm(now: number, level: number) {
    if (active) return 'Burn already armed'
    if (
      !nav.paused ||
      ship.landed ||
      !armable ||
      now !== epoch ||
      nav.target !== id ||
      ship.frameId !== frame ||
      nav.nodes !== planned
    )
      return 'Wait for a complete, current projection'
    const node = planned[0]
    if (!node) return 'Add a burn first'
    // Name the reserve that an edit has to restore.
    const { deltaV } = ship
    const invalid =
      planProblem(planned, now, deltaV, armingReserve) &&
      planProblem(planned, now, deltaV, steeringReserve(deltaV))
    if (invalid) return invalid
    const initial = before()
    if (!initial) return 'Replan after entering the burn reference frame'
    const fixed = burnKeys.every((key) => node[key] === lunarDeparture[key])
    try {
      const next = createBurnGuidance(ship, node, initial, level)
      if (!(next.stats().ignition > now)) {
        next.cancel()
        return 'Ignition time passed' + (fixed ? leaveCourse : ' · move the node later')
      }
      const issue = checkTurn(
        ship,
        node,
        initial,
        level,
        now,
        display.coastRate > 1 ? brakeAt : now,
      )
      if (issue) {
        next.cancel()
        display.turnTooLate = issue === 'late'
        return fixed && display.turnTooLate
          ? 'Not enough time to turn' + leaveCourse
          : turnProblem[issue]
      }
      active = next
      display.coasting = display.coastRate > 1
      display.guidance = display.coasting ? { ...next.stats(), phase: 'waiting' } : next.stats()
      spent = false
      ship.hold = display.coasting ? 'manual' : 'target'
      nav.warp = 1
      nav.rails = false
      close()
      return ''
    } catch {
      return 'No valid burn direction'
    }
  }

  /** Fly one burn for the flight computer, from its own prediction in the
   * current frame. No chart or pause. Later burns of the pilot stay behind it. */
  function fly(
    now: number,
    node: Readonly<Burn>,
    initial: Borrowed<State>,
    level: number,
    limit: number,
  ) {
    if (active) return 'Burn already armed'
    try {
      const next = createBurnGuidance(ship, node, initial, level, limit)
      if (!(next.stats().ignition > now)) {
        next.cancel()
        return 'Too late to align for the burn'
      }
      active = next
    } catch {
      return 'No valid burn direction'
    }
    display.guidance = active.stats()
    spent = false
    display.own = nav.nodes
    nav.nodes = [{ ...node }, ...display.own.slice(1)]
    ship.hold = 'target'
    nav.warp = 1
    nav.rails = false
    return ''
  }

  function clear() {
    if (nav.nodes.length) remaining([])
  }

  function prepare(time: number, seconds: number, level: number) {
    if (!active || display.coasting) return null
    const trial = active.plan(time, seconds, level)
    if (!trial) finish()
    return trial
  }

  function accept(profile: Propulsion, seconds: number) {
    if (!active || display.coasting) return
    if (active.stats().phase === 'burning' && seconds > 0) spent = true
    active.accept(profile, seconds)
    const phase = active.stats().phase
    if (phase !== 'aligning' && phase !== 'waiting' && phase !== 'burning') finish()
  }

  function advance(time: number, changed: boolean, contact: boolean) {
    if (changed || contact) cancel(contact ? 'stopped on contact' : 'stopped at frame change')
    // Start the guidance clock only once. Its first trial and every later
    // trial, including the ignition split, must be consecutive 1× ticks.
    if (active && display.coasting && time >= brakeAt) {
      nav.warp = 1
      nav.rails = false
      ship.hold = 'target'
      display.coasting = false
      display.guidance = active.stats()
    }
    if (active) return
    let expired = 0
    while (nav.nodes[expired] && nav.nodes[expired]!.time <= time) expired++
    if (expired) {
      remaining(nav.nodes.slice(expired))
      if (!notice) notice = missedBurn
    }
  }

  return {
    display,
    get outcome() {
      return outcome
    },
    stats,
    project,
    close,
    slice,
    edit,
    validate: (now: number) => planProblem(nav.nodes, now, ship.deltaV),
    arm,
    fly,
    clear,
    prepare,
    accept,
    cancel,
    advance,
    coastLeft: (time: number) => brakeAt - time,
    message() {
      const value = notice
      notice = ''
      return value
    },
  }
}
