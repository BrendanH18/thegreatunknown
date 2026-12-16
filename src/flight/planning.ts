import type {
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
import { createBurnGuidance } from '../ship'
import type { Navigation } from './telemetry'

function problem(input: readonly Burn[], now: number, budget: number) {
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
  return cost > budget ? 'Plan exceeds remaining Δv' : ''
}

// Forecasts belong to a single paused chart session. The stepper owns a
// separate tree. The only path from a projection to thrust is arm().
export function createPlanning(
  ship: Ship,
  nav: Navigation,
  source: OrbitStepper,
  begin?: Forecast['beginPrediction'],
) {
  const display = {
    state: 'idle' as PlanningDisplay['state'],
    reason: '',
    impulses: 0,
    guidance: null as BurnStatus | null,
  }
  const stats = { projections: 0, slices: 0, lastMs: 0, worstMs: 0, cancellations: 0 }
  let request: PredictionRequest | null = null
  let epoch = NaN
  let frame = ''
  let id: string | null = null
  let planned = nav.nodes
  let active: BurnGuidance | null = null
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
    display.state = 'idle'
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

  function slice(level: number) {
    if (!request) return
    const started = performance.now()
    stats.slices++
    try {
      for (let i = 0; i < 16; i++) {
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
          if (reached) display.reason += ' · ballistic, no drag'
          const initial = before()
          if (initial && planned[0]) {
            const probe = createBurnGuidance(ship, planned[0], initial, level)
            brakeAt = probe.stats().ignition - 40
            probe.cancel()
          }
          break
        }
        if (performance.now() - started >= 0.7) break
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
    if (spent || result.phase === 'complete') remaining(nav.nodes.slice(1))
    notice = 'Burn ' + (reason || result.phase) + ' · ' + result.error.toFixed(3) + ' m/s remaining'
    ship.hold = 'manual'
    active = null
    display.guidance = null
    spent = false
    nav.controls.throttle = 0
  }

  function cancel(reason = 'aborted') {
    active?.cancel()
    finish(reason)
  }

  function edit(nodes: readonly Burn[], now: number) {
    const invalid = problem(nodes, now, ship.deltaV)
    if (invalid) return invalid
    const delivered = spent
    cancel('aborted by edit')
    // An editor opened during thrust still contains the original impulse.
    // Discard it before allowing the pilot to enter a replacement.
    if (!delivered || !nodes.length)
      remaining(
        nodes.map(({ time, prograde, normal, radial }) => ({ time, prograde, normal, radial })),
      )
    project(now)
    return delivered && nodes.length ? 'Partial burn removed · replan from here' : ''
  }

  function arm(now: number, level: number) {
    if (active) return 'Burn already armed'
    if (
      !nav.paused ||
      ship.landed ||
      display.state !== 'ready' ||
      now !== epoch ||
      nav.target !== id ||
      ship.frameId !== frame ||
      nav.nodes !== planned
    )
      return 'Wait for a complete, current projection'
    const node = planned[0]
    if (!node) return 'Add a burn first'
    const invalid = problem(planned, now, ship.deltaV)
    if (invalid) return invalid
    const initial = before()
    if (!initial) return 'Replan after entering the burn reference frame'
    try {
      const next = createBurnGuidance(ship, node, initial, level)
      if (!(next.stats().ignition > now)) {
        next.cancel()
        return 'Ignition time passed · move the node later'
      }
      active = next
      display.guidance = active.stats()
      spent = false
      ship.hold = 'target'
      nav.warp = 1
      nav.rails = false
      close()
      return ''
    } catch {
      return 'No valid burn direction'
    }
  }

  function prepare(time: number, seconds: number, level: number) {
    if (!active) return null
    const trial = active.plan(time, seconds, level)
    if (!trial) finish()
    return trial
  }

  function accept(profile: Propulsion, seconds: number) {
    if (!active) return
    if (active.stats().phase === 'burning' && seconds > 0) spent = true
    active.accept(profile, seconds)
    const phase = active.stats().phase
    if (phase !== 'aligning' && phase !== 'waiting' && phase !== 'burning') finish()
  }

  function advance(time: number, changed: boolean, contact: boolean) {
    if (changed || contact) cancel(contact ? 'stopped on contact' : 'stopped at frame change')
    if (active) return
    let expired = 0
    while (nav.nodes[expired] && nav.nodes[expired]!.time <= time) expired++
    if (expired) {
      remaining(nav.nodes.slice(expired))
      if (!notice) notice = 'Burn time passed · replan'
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
    validate: (now: number) => problem(nav.nodes, now, ship.deltaV),
    arm,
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
