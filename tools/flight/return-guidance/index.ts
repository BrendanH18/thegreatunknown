import type { Live } from '../flying-return'
import { bodyRotation, relativeState } from '../../../src/core'
import { arrive } from '../../../src/flight/arrival'
import { createTicks } from '../../../src/flight/ticks'
import { createForecast, createOrbitStepper } from '../../../src/physics'
import { empty, length, dot } from '../../../src/physics/integration'
import { surface } from '../../../src/planet'
import { earthGround, earthRadius, maskBytes, maskHash } from '../../../src/planet/ground/earth'
import { createPilot } from '../../../src/ship'
import { rotate } from '../../../src/ship/attitude'
import { solarSystem } from '../../../src/universe/sol'
import { createAssist, fixed, guard, motion, vector } from './assist'
import { separation } from './separation'
import { certify, demand, holding } from '../earth-final/envelope'
import { approach, crossing, certifyGate } from '../earth-gate/approach'

type Phase =
  | 'checkpoint'
  | 'lowering'
  | 'gate'
  | 'offer'
  | 'deferred'
  | 'descending'
  | 'hover'
  | 'climbing'
  | 'away'
  | 'ready'
  | 'clearing'
  | 'planning'
  | 'deorbit'
  | 'coast'
  | 'entry'
  | 'aim'
  | 'braking'
  | 'fall'
  | 'armed'
  | 'tracking'
  | 'airborne'
  | 'aborted'
  | 'refused'
type Decision = 'brake' | 'approach'
const expiry = { brake: 108000, approach: 6500 }
const advice: Record<Phase, string> = {
  checkpoint: '54 m hover complete · Lower to 16 m or climb 100 m',
  lowering: 'Lowering toward 16 m · Climb available immediately',
  gate: 'Paused at 16 m · Choose landing or climb 100 m',
  offer:
    '600 intervals complete · Frozen airborne. Descend to 54 m, hold 10 s and climb, or defer under power to 830 m clearance.',
  deferred: 'Descending at 1.5 m/s · Choose descent and automatic climb before 830 m clearance.',
  descending: 'Target 54 m clearance · Climb available immediately',
  hover: 'Holding under power · Automatic climb after ten steady seconds',
  climbing: 'Climbing away under power',
  away: 'Climb complete · Flight paused above the landing site',
  ready: 'Earth return · Burn −300 m/s, then coast at 1000× to the atmosphere',
  clearing: 'Thrusting sideways to clear the station behind before the burn',
  planning: 'Computing burn from orbit',
  deorbit: 'Executing the deorbit burn',
  coast: 'Coasting to the air boundary',
  entry: 'Choose brake before descending to 108 km. Ignition at 110 km or on late acquisition.',
  aim: 'Acquiring retrograde for the main brake',
  braking: 'Retrograde burn to 9000 kg fuel',
  fall: 'Choose approach before 6.5 km. Steering begins at 8 km or on late selection.',
  armed: 'Approach armed · Engaging descent guidance',
  tracking: 'Powered descent · Stabilizing the approach',
  airborne: 'Flight paused after 10 s of stable descent',
  aborted: 'Flight stopped by pilot · No contact',
  refused: 'Outside the tested envelope',
}
const lowerAdvice: Partial<Record<Phase, string>> = {
  offer: 'Paused · Descend to a 54 m hover, defer to 830 m or climb 100 m',
  deferred: 'Choose the 54 m hold before 830 m clearance. Climb 100 m on request.',
  hover: 'Holding under power · Decision after ten seconds. Climb available now.',
}
function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw Error(message)
}

// Accept an uncompressed verified C905 land mask. Each start constructs
// a new stock flight. A reserve only constrains spending, never tank mass.
async function verifiedGround(input: Uint8Array) {
  check(input.length === maskBytes, 'mask length')
  const bits = new Uint8Array(input)
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bits))
  check(
    Array.from(digest, (x) => x.toString(16).padStart(2, '0')).join('') === maskHash,
    'mask digest',
  )
  return earthGround(bits, 596)
}

// Separate opt-in. No state import, snapshot restore or second solver.
export async function earthFinal(input: Uint8Array) {
  return extendedFactory(input, false)
}

// Keep one live owner per stock attempt. sample() returns a detached
// copy, so neither inspection nor a stale callback can rewrite the ship.
let generation = 0
export async function earthGate(input: Uint8Array) {
  const start = await extendedFactory(input, true)
  return (reserveKg = 1000) => {
    const flight = start(reserveKg)
    const owner = Object.freeze({ generation: ++generation, sample: flight.sample })
    return Object.freeze(Object.assign(flight, { owner }))
  }
}
async function extendedFactory(input: Uint8Array, split: boolean) {
  const ground = await verifiedGround(input)
  return (reserveKg = 1000) => {
    const flight = createReturn(ground, reserveKg, true, split)
    let hidden = false
    return {
      ...flight,
      get done() {
        return flight.done
      },
      setHidden(value: boolean) {
        hidden = value
        if (hidden && flight.read().actions.includes('pause')) flight.send('pause')
      },
      send(action: string) {
        return (!hidden || action === 'abort') && flight.send(action)
      },
    }
  }
}

export async function returnGuidance(input: Uint8Array) {
  const ground = await verifiedGround(input)
  return (reserveKg = 1000) => createReturn(ground, reserveKg)
}

function createReturn(
  ground: ReturnType<typeof earthGround>,
  reserve: number,
  extended = false,
  split = false,
) {
  check(Number.isFinite(reserve) && reserve >= 1000 && reserve <= 18000, 'Invalid fuel reserve')
  const system = solarSystem()
  const earth = system.bodies.find((b) => b.id === 'earth')!
  check(Math.abs(earth.radius - earthRadius) < 1e-8, 'Earth radius')
  const { ship, time: epoch } = arrive(earth, false)
  const { dynamics, beginPrediction } = createForecast(system, surface)
  const pilot = createPilot()
  const t = createTicks(
    ship,
    epoch,
    dynamics,
    createOrbitStepper(system, surface),
    pilot,
    0,
    beginPrediction,
  )
  const { nav, planning } = t
  const m = motion(earth, ship)
  const steer = createAssist(earth, ship, m)
  const offset = empty(),
    sunFrame = dynamics.frame('sun')
  const fixedUp = vector(),
    rotation = { x: 0, y: 0, z: 0, w: 1 }
  const axis = vector(),
    forward = { x: 0, y: 0, z: -1 }
  // Keep candidate forces and commands private through cancellation,
  // boundary replay and bisection. Publish only the last accepted trial.
  const controls = { ...nav.controls },
    requested = { ...nav.controls }
  const acceleration = vector(),
    trialForce = vector()
  let midMass = ship.dryMass + ship.fuel,
    trialMass = midMass
  const solve = dynamics.advance
  dynamics.advance = (state, id, force, time, dt, allow, result, air) => {
    solve(state, id, force, time, dt, allow, result, air)
    trialMass = force.massAt!(result.seconds / 2)
    force.accelerationAt(result.seconds / 2, trialForce)
  }
  const plan = pilot.plan
  // The node can prepare its own controls. Observe what C206 actually receives.
  pilot.plan = (state, c, ...rest) => {
    Object.assign(requested, c)
    return plan(state, c, ...rest)
  }
  let phase: Phase = 'ready',
    paused = false,
    disposed = false,
    busy = false,
    notice = ''
  let belowHold = false
  let finalLeg = false,
    hoverTicks = 0,
    climbTo = 0
  let settled = false
  let stable = 0,
    clearance = 0,
    minimum = Infinity,
    slices = 0,
    worstMs = 0
  function measure() {
    const f = t.current()
    m.measure()
    bodyRotation(earth, f.time, rotation)
    rotate(rotation, m.normal, fixedUp, -1)
    const terrain = ground.height(fixedUp)
    clearance = f.altitude - terrain
    minimum = Math.min(minimum, clearance)
    check(
      ship.frameId === 'earth' &&
        !ship.landed &&
        !t.contact &&
        terrain >= 0 &&
        terrain < 360 &&
        clearance > 0,
      'Outside safe approach clearance',
    )
  }
  measure()
  function done() {
    return phase === 'away' || phase === 'airborne' || phase === 'refused' || phase === 'aborted'
  }
  function finish(status: 'away' | 'airborne' | 'refused' | 'aborted', why = '') {
    phase = status
    notice = why
    paused = false
    t.pause(true)
  }
  function decision(): Decision | null {
    return phase === 'entry' ? 'brake' : phase === 'fall' ? 'approach' : null
  }
  // The first accepted sample at or below the expiry altitude is already
  // outside the window. Pause freezes that decision clock.
  function timing() {
    const f = t.current()
    const choice = decision()
    return {
      bodyId: ship.frameId,
      time: f.time,
      tick: t.stats().ticks,
      accepted: t.stats().accepted,
      paused,
      window: choice ? { action: choice, expiresAtOrBelow: expiry[choice] } : null,
    }
  }
  function actions() {
    if (disposed) return []
    if (done()) return ['restart']
    if (phase === 'ready') return ['begin', 'abort']
    if (paused) return ['resume', 'abort']
    if (phase === 'checkpoint') return ['lower', 'climb', 'pause', 'abort']
    if (phase === 'lowering' || phase === 'gate') return ['climb', 'pause', 'abort']
    if (phase === 'offer') return ['descend', 'defer', 'climb', 'pause', 'abort']
    if (phase === 'deferred') return ['descend', 'climb', 'pause', 'abort']
    if (phase === 'descending' || phase === 'hover') return ['climb', 'pause', 'abort']
    const choice = decision()
    return choice ? [choice, 'pause', 'abort'] : ['pause', 'abort']
  }
  function instruction() {
    return (split && lowerAdvice[phase]) || advice[phase]
  }
  function read() {
    const f = t.current()
    const state = t.entry.read()
    return {
      phase: paused ? 'paused' : phase,
      actions: actions(),
      elapsed: f.time - epoch,
      altitude: f.altitude,
      clearance,
      up: m.up,
      drift: m.drift,
      fuel: ship.fuel,
      temperature: state.temperatureK,
      integrity: state.integrity,
      ablator: state.shieldKg,
      throttle: controls.throttle,
      notice: notice || (paused ? 'Paused · ' : '') + instruction(),
    }
  }
  function sample() {
    const f = t.current()
    relativeState(sunFrame, f.primary.frame, offset)
    const p = ship.position,
      a = offset.position
    const x = a.x - p.x,
      y = a.y - p.y,
      z = a.z - p.z,
      d = Math.hypot(x, y, z)
    return {
      ...read(),
      ...timing(),
      event: t.stats().reason,
      ship: {
        ...ship,
        position: { ...p },
        velocity: { ...ship.velocity },
        attitude: { ...ship.attitude },
        angularVelocity: { ...ship.angularVelocity },
      },
      sun: { x: x / d, y: y / d, z: z / d },
      bodyRotation: { ...rotation },
      bodyFixedUp: { ...fixedUp },
      relativeVelocity: { ...m.relative },
      acceleration: { ...acceleration },
      midMass,
      relativeSpeed: length(m.relative),
      controls: { ...controls },
      warp: nav.warp,
      air: { ...t.entry.sample() },
      shield: { ...t.entry.read() },
      stable,
    }
  }
  function climb() {
    climbTo = clearance + 100
    phase = 'climbing'
  }
  function safe() {
    const validate = belowHold ? certifyGate : certify
    validate(
      ground,
      fixedUp,
      t.current().altitude,
      clearance,
      length(m.relative),
      nav.warp,
      ship.fuel,
      reserve,
    )
    if (belowHold) check(ship.dryMass >= 5976, 'Invalid mass')
    check(
      ship.integrity === 1 && !t.destroyed && t.entry.sample().bodyId === 'earth',
      'Unsafe air or hull',
    )
  }
  function send(action: string) {
    if (disposed || done()) return false
    const frozen = phase === 'gate' || phase === 'checkpoint'
    // A decision must follow the accepted callback and end its whole slice.
    if (frozen && busy && (action === 'lower' || action === 'climb')) return false
    if (!actions().includes(action)) {
      if (!frozen) notice = 'Unavailable command · ' + instruction()
      return false
    }
    notice = ''
    if (action === 'abort') finish('aborted')
    else if (action === 'pause' || action === 'resume') {
      paused = action === 'pause'
      t.pause(paused || phase === 'planning' || awaitingChoice())
    } else if (action === 'begin') {
      t.pause(true)
      const issue = planning.edit(
        [{ time: epoch + 62, prograde: -300, normal: 0, radial: 0 }],
        epoch,
      )
      if (issue) {
        finish('refused', issue)
        return false
      }
      phase = 'planning'
    } else if (action === 'brake') phase = 'aim'
    else if (action === 'approach') phase = 'armed'
    else if (action === 'lower') {
      // Budget a minute at 60 kg/s including the escape. A reserve
      // changes spending authority only. Never modify tank mass.
      if (ship.fuel - reserve < 3600) {
        finish('refused', 'Insufficient reserve for lower flight and climb')
        return false
      }
      belowHold = true
      phase = 'lowering'
      t.pause(false)
    } else if (action === 'descend' || action === 'climb' || action === 'defer') {
      if (ship.fuel - reserve < (action === 'climb' ? 1500 : 5000)) {
        finish('refused', 'Insufficient fuel reserve for this maneuver')
        return false
      }
      if (action === 'climb') climb()
      else phase = action === 'defer' ? 'deferred' : 'descending'
      t.pause(false)
    }
    return true
  }
  function advance() {
    const { ticks } = t.stats()
    const { altitude, time } = t.current()
    if (finalLeg) safe()
    else guard(altitude, clearance, length(ship.velocity), nav.warp, ship.fuel, reserve)
    if (phase === 'planning') {
      planning.slice(0)
      if (planning.display.state === 'computing') return false
      const issue = planning.arm(time, 0)
      check(!issue, issue)
      phase = 'deorbit'
      t.pause(false)
    }
    // C2206 and I129 receive burn completion and interface in batches of eight.
    if (phase === 'deorbit' && !planning.display.guidance) {
      check(planning.outcome === 'complete', 'Burn interrupted')
      if (ticks % 8 === 0) {
        check(t.warp(1000), 'Coast refused')
        phase = 'coast'
      }
    }
    const c = nav.controls
    if (phase === 'aim') {
      if (ship.hold !== 'retrograde' && ticks % 8 === 0)
        check(t.hold('retrograde'), 'Cannot acquire retrograde')
      rotate(ship.attitude, forward, axis)
      if (
        ship.hold === 'retrograde' &&
        altitude <= 110000 &&
        -dot(axis, ship.velocity) > 0.99995 * length(ship.velocity)
      )
        phase = 'braking'
      check(altitude > 103000, 'Brake alignment missed')
    }
    if (phase === 'braking' && ship.fuel <= 9000) {
      check(t.hold('damp'), 'Cannot release brake')
      phase = 'fall'
    }
    if (phase === 'armed' && altitude <= 8000) phase = 'tracking'
    if (phase !== 'deorbit') c.throttle = phase === 'braking' ? 1 : 0
    if (phase === 'tracking' || phase === 'deferred') steer(altitude, c)
    else if (phase === 'lowering') steer(altitude, c, approach(clearance, m.up))
    else if (finalLeg) steer(altitude, c, demand(clearance, m.up, phase === 'climbing'))
    t.tick(fixed, 0, 0)
    check(t.stats().ticks === ticks + 1, 'Clock stalled')
    Object.assign(controls, requested)
    Object.assign(acceleration, trialForce)
    midMass = trialMass
    measure()
    const f = t.current()
    const { accepted, reason } = t.stats()
    if (t.destroyed) finish('refused', 'Hull lost to heating')
    else if (phase === 'coast' && reason === 'atmosphere') phase = 'entry'
    else if (ticks >= 40000) finish('refused', 'Flight limit reached')
    else if (finalLeg) {
      check(accepted === fixed, 'Unexpected final interval')
      safe()
      if (phase === 'lowering') {
        if (crossing(clearance, m.up, m.drift)) {
          phase = 'gate'
          t.pause(true)
        }
      } else if (phase === 'deferred' && clearance <= 830)
        finish('refused', 'Final decision expired at 830 m clearance')
      else if (phase === 'climbing') {
        if (clearance >= climbTo && m.up > 5) finish('away')
      } else if (phase === 'descending' || phase === 'hover') {
        if (holding(clearance, m.up, m.drift, controls.throttle)) {
          // First qualifying endpoint starts the interval count.
          if (phase === 'hover') hoverTicks++
          phase = 'hover'
          if (hoverTicks === 600) {
            if (split) {
              phase = 'checkpoint'
              t.pause(true)
            } else climb()
          }
        } else {
          phase = 'descending'
          hoverTicks = 0
        }
      }
    } else if (f.altitude <= 650 || clearance <= 300)
      finish('refused', 'Too low to continue the approach safely')
    else {
      const choice = decision()
      if (choice && f.altitude <= expiry[choice])
        finish('refused', 'Missed ' + choice + ' window · Flight stopped')
      else if (phase === 'tracking') {
        const steady =
          controls.throttle > 0 &&
          Math.abs(m.up + 1.5) <= 0.05 &&
          m.drift <= 0.12 &&
          clearance >= 600
        // Count only intervals with two qualifying endpoints.
        stable = steady && settled ? stable + accepted : 0
        settled = steady
        if (stable >= 10) {
          if (!extended) finish('airborne')
          else {
            safe()
            finalLeg = true
            phase = 'offer'
            t.pause(true)
          }
        }
      }
    }
    return true
  }
  const awaitingChoice = () => phase === 'offer' || phase === 'checkpoint' || phase === 'gate'
  function step(limit = 8, ms = 2, onAccepted?: (s: ReturnSample) => void) {
    if (busy) throw Error('Reentrant step')
    if (!(Number.isInteger(limit) && limit > 0 && limit <= 64 && ms > 0 && ms <= 8))
      throw RangeError('slice')
    if (disposed || done() || paused || phase === 'ready' || awaitingChoice()) return 0
    const start = performance.now()
    let n = 0
    busy = true
    try {
      while (n < limit && !paused && !done() && !disposed) {
        const tick = t.stats().ticks
        const before = decision(),
          previous: Phase = phase
        try {
          if (!advance()) break
        } catch (e) {
          finish('refused', e instanceof Error ? e.message : 'Flight refused')
          // A failed preflight costs nothing. If an accepted endpoint
          // refuses further motion, still account for that last tick.
          if (!extended || t.stats().ticks === tick) break
        }
        n++
        if (previous !== phase && !done()) notice = ''
        const gate = awaitingChoice()
        if (onAccepted) onAccepted(sample())
        if (gate || (!before && decision()) || performance.now() - start >= ms) break
      }
    } finally {
      worstMs = Math.max(worstMs, performance.now() - start)
      slices++
      busy = false
    }
    return n
  }
  return {
    send,
    read,
    sample,
    timing,
    step,
    get done() {
      return done() || disposed
    },
    stats: () => ({ slices, worstMs, minimum, ticks: t.stats().ticks, stable, phase }),
    dispose() {
      if (disposed) return
      if (!done()) finish('aborted')
      disposed = true
      t.dispose()
    },
  }
}
export type ReturnSession = ReturnType<typeof createReturn>
export type ReturnSample = ReturnType<ReturnSession['sample']>

export async function prepareHeld(input: Uint8Array) {
  const ground = await verifiedGround(input)
  return (live: Live) => {
    const flight = connect(ground, live)
    const owner = Object.freeze({ generation: ++generation, sample: flight.sample })
    return Object.freeze(Object.assign(flight, { owner }))
  }
}
function connect(ground: ReturnType<typeof earthGround>, live: Live) {
  const flight = continueReturn(ground, 1000, live, true, true)
  let hidden = false
  return {
    ...flight,
    get done() {
      return flight.done
    },
    setHidden(value: boolean) {
      hidden = value
      if (hidden && flight.read().actions.includes('pause')) flight.send('pause')
    },
    send(action: string) {
      return (!hidden || action === 'abort') && flight.send(action)
    },
  }
}

function continueReturn(
  ground: ReturnType<typeof earthGround>,
  reserve: number,
  live: Live,
  extended = false,
  split = false,
) {
  check(Number.isFinite(reserve) && reserve >= 1000 && reserve <= 18000, 'Invalid fuel reserve')
  const { earth, ship, epoch, pilot, dynamics, t } = live
  check(Math.abs(earth.radius - earthRadius) < 1e-8, 'Earth radius')
  const { nav, planning } = t
  const m = motion(earth, ship)
  const steer = createAssist(earth, ship, m)
  const separate = separation(ship)
  const offset = empty(),
    sunFrame = dynamics.frame('sun')
  const fixedUp = vector(),
    rotation = { x: 0, y: 0, z: 0, w: 1 }
  const axis = vector(),
    forward = { x: 0, y: 0, z: -1 }
  // Keep candidate forces and commands private through cancellation,
  // boundary replay and bisection. Publish only the last accepted trial.
  const controls = { ...nav.controls },
    requested = { ...nav.controls }
  const acceleration = vector(),
    trialForce = vector()
  let midMass = ship.dryMass + ship.fuel,
    trialMass = midMass
  const solve = dynamics.advance
  dynamics.advance = (state, id, force, time, dt, allow, result, air) => {
    solve(state, id, force, time, dt, allow, result, air)
    trialMass = force.massAt!(result.seconds / 2)
    force.accelerationAt(result.seconds / 2, trialForce)
  }
  const plan = pilot.plan
  // The node can prepare its own controls. Observe what C206 actually receives.
  pilot.plan = (state, c, ...rest) => {
    Object.assign(requested, c)
    return plan(state, c, ...rest)
  }
  let phase: Phase = 'ready',
    paused = false,
    disposed = false,
    busy = false,
    notice = ''
  let belowHold = false
  let finalLeg = false,
    hoverTicks = 0,
    climbTo = 0
  let settled = false
  let stable = 0,
    clearance = 0,
    node = 0,
    minimum = Infinity,
    slices = 0,
    worstMs = 0
  function measure() {
    const f = t.current()
    m.measure()
    bodyRotation(earth, f.time, rotation)
    rotate(rotation, m.normal, fixedUp, -1)
    const terrain = ground.height(fixedUp)
    clearance = f.altitude - terrain
    minimum = Math.min(minimum, clearance)
    check(
      ship.frameId === 'earth' &&
        !ship.landed &&
        !t.contact &&
        terrain >= 0 &&
        terrain < 360 &&
        clearance > 0,
      'Outside safe approach clearance',
    )
  }
  measure()
  function done() {
    return phase === 'away' || phase === 'airborne' || phase === 'refused' || phase === 'aborted'
  }
  function finish(status: 'away' | 'airborne' | 'refused' | 'aborted', why = '') {
    phase = status
    notice = why
    paused = false
    t.pause(true)
  }
  function decision(): Decision | null {
    return phase === 'entry' ? 'brake' : phase === 'fall' ? 'approach' : null
  }
  // The first accepted sample at or below the expiry altitude is already
  // outside the window. Pause freezes that decision clock.
  function timing() {
    const f = t.current()
    const choice = decision()
    return {
      bodyId: ship.frameId,
      time: f.time,
      tick: t.stats().ticks,
      accepted: t.stats().accepted,
      paused,
      window: choice ? { action: choice, expiresAtOrBelow: expiry[choice] } : null,
    }
  }
  function actions() {
    if (disposed) return []
    if (done()) return ['restart']
    if (phase === 'ready') return ['begin', 'abort']
    if (paused) return ['resume', 'abort']
    if (phase === 'checkpoint') return ['lower', 'climb', 'pause', 'abort']
    if (phase === 'lowering' || phase === 'gate') return ['climb', 'pause', 'abort']
    if (phase === 'offer') return ['descend', 'defer', 'climb', 'pause', 'abort']
    if (phase === 'deferred') return ['descend', 'climb', 'pause', 'abort']
    if (phase === 'descending' || phase === 'hover') return ['climb', 'pause', 'abort']
    const choice = decision()
    return choice ? [choice, 'pause', 'abort'] : ['pause', 'abort']
  }
  function instruction() {
    return (split && lowerAdvice[phase]) || advice[phase]
  }
  function read() {
    const f = t.current()
    const state = t.entry.read()
    return {
      phase: paused ? 'paused' : phase,
      actions: actions(),
      elapsed: f.time - epoch,
      altitude: f.altitude,
      clearance,
      up: m.up,
      drift: m.drift,
      fuel: ship.fuel,
      temperature: state.temperatureK,
      integrity: state.integrity,
      ablator: state.shieldKg,
      throttle: controls.throttle,
      notice: notice || (paused ? 'Paused · ' : '') + instruction(),
    }
  }
  function sample() {
    const f = t.current()
    relativeState(sunFrame, f.primary.frame, offset)
    const p = ship.position,
      a = offset.position
    const x = a.x - p.x,
      y = a.y - p.y,
      z = a.z - p.z,
      d = Math.hypot(x, y, z)
    return {
      ...read(),
      ...timing(),
      event: t.stats().reason,
      ship: {
        ...ship,
        position: { ...p },
        velocity: { ...ship.velocity },
        attitude: { ...ship.attitude },
        angularVelocity: { ...ship.angularVelocity },
      },
      sun: { x: x / d, y: y / d, z: z / d },
      bodyRotation: { ...rotation },
      bodyFixedUp: { ...fixedUp },
      relativeVelocity: { ...m.relative },
      acceleration: { ...acceleration },
      midMass,
      relativeSpeed: length(m.relative),
      controls: { ...controls },
      warp: nav.warp,
      air: { ...t.entry.sample() },
      shield: { ...t.entry.read() },
      stable,
    }
  }
  function climb() {
    climbTo = clearance + 100
    phase = 'climbing'
  }
  function safe() {
    const validate = belowHold ? certifyGate : certify
    validate(
      ground,
      fixedUp,
      t.current().altitude,
      clearance,
      length(m.relative),
      nav.warp,
      ship.fuel,
      reserve,
    )
    if (belowHold) check(ship.dryMass >= 5976, 'Invalid mass')
    check(
      ship.integrity === 1 && !t.destroyed && t.entry.sample().bodyId === 'earth',
      'Unsafe air or hull',
    )
  }
  function send(action: string) {
    if (disposed || done()) return false
    const frozen = phase === 'gate' || phase === 'checkpoint'
    // A decision must follow the accepted callback and end its whole slice.
    if (frozen && busy && (action === 'lower' || action === 'climb')) return false
    if (!actions().includes(action)) {
      if (!frozen) notice = 'Unavailable command · ' + instruction()
      return false
    }
    notice = ''
    if (action === 'abort') finish('aborted')
    else if (action === 'pause' || action === 'resume') {
      paused = action === 'pause'
      t.pause(paused || phase === 'planning' || awaitingChoice())
    } else if (action === 'begin') {
      node = t.current().time + 62
      phase = 'clearing'
      t.pause(false)
    } else if (action === 'brake') phase = 'aim'
    else if (action === 'approach') phase = 'armed'
    else if (action === 'lower') {
      // Budget a minute at 60 kg/s including the escape. A reserve
      // changes spending authority only. Never modify tank mass.
      if (ship.fuel - reserve < 3600) {
        finish('refused', 'Insufficient reserve for lower flight and climb')
        return false
      }
      belowHold = true
      phase = 'lowering'
      t.pause(false)
    } else if (action === 'descend' || action === 'climb' || action === 'defer') {
      if (ship.fuel - reserve < (action === 'climb' ? 1500 : 5000)) {
        finish('refused', 'Insufficient fuel reserve for this maneuver')
        return false
      }
      if (action === 'climb') climb()
      else phase = action === 'defer' ? 'deferred' : 'descending'
      t.pause(false)
    }
    return true
  }
  function advance() {
    const { ticks } = t.stats()
    const { altitude, time } = t.current()
    if (finalLeg) safe()
    else guard(altitude, clearance, length(ship.velocity), nav.warp, ship.fuel, reserve)
    // Meridian trails the insertion by 160 m, inside the braking path.
    // Leave its protected cylinder first. Without a station plan at once.
    if (phase === 'clearing' && !separate(t.current().station, node - time, nav.controls)) {
      t.pause(true)
      const issue = planning.edit(
        [{ time: Math.max(node, time + 40), prograde: -300, normal: 0, radial: 0 }],
        time,
      )
      check(!issue, issue)
      phase = 'planning'
    }
    if (phase === 'planning') {
      planning.slice(0)
      if (planning.display.state === 'computing') return false
      const issue = planning.arm(time, 0)
      check(!issue, issue)
      phase = 'deorbit'
      t.pause(false)
    }
    // C2206 and I129 receive burn completion and interface in batches of eight.
    if (phase === 'deorbit' && !planning.display.guidance) {
      check(planning.outcome === 'complete', 'Burn interrupted')
      if (ticks % 8 === 0) {
        check(t.warp(1000), 'Coast refused')
        phase = 'coast'
      }
    }
    const c = nav.controls
    if (phase === 'aim') {
      if (ship.hold !== 'retrograde' && ticks % 8 === 0)
        check(t.hold('retrograde'), 'Cannot acquire retrograde')
      rotate(ship.attitude, forward, axis)
      if (
        ship.hold === 'retrograde' &&
        altitude <= 110000 &&
        -dot(axis, ship.velocity) > 0.99995 * length(ship.velocity)
      )
        phase = 'braking'
      check(altitude > 103000, 'Brake alignment missed')
    }
    if (phase === 'braking' && ship.fuel <= 9000) {
      check(t.hold('damp'), 'Cannot release brake')
      phase = 'fall'
    }
    if (phase === 'armed' && altitude <= 8000) phase = 'tracking'
    if (phase !== 'deorbit') c.throttle = phase === 'braking' ? 1 : 0
    if (phase === 'tracking' || phase === 'deferred') steer(altitude, c)
    else if (phase === 'lowering') steer(altitude, c, approach(clearance, m.up))
    else if (finalLeg) steer(altitude, c, demand(clearance, m.up, phase === 'climbing'))
    t.tick(fixed, 0, 0)
    check(t.stats().ticks === ticks + 1, 'Clock stalled')
    Object.assign(controls, requested)
    Object.assign(acceleration, trialForce)
    midMass = trialMass
    measure()
    const f = t.current()
    const { accepted, reason } = t.stats()
    if (t.destroyed) finish('refused', 'Hull lost to heating')
    else if (phase === 'coast' && reason === 'atmosphere') phase = 'entry'
    else if (ticks >= 40000) finish('refused', 'Flight limit reached')
    else if (finalLeg) {
      check(accepted === fixed, 'Unexpected final interval')
      safe()
      if (phase === 'lowering') {
        if (crossing(clearance, m.up, m.drift)) {
          phase = 'gate'
          t.pause(true)
        }
      } else if (phase === 'deferred' && clearance <= 830)
        finish('refused', 'Final decision expired at 830 m clearance')
      else if (phase === 'climbing') {
        if (clearance >= climbTo && m.up > 5) finish('away')
      } else if (phase === 'descending' || phase === 'hover') {
        if (holding(clearance, m.up, m.drift, controls.throttle)) {
          // First qualifying endpoint starts the interval count.
          if (phase === 'hover') hoverTicks++
          phase = 'hover'
          if (hoverTicks === 600) {
            if (split) {
              phase = 'checkpoint'
              t.pause(true)
            } else climb()
          }
        } else {
          phase = 'descending'
          hoverTicks = 0
        }
      }
    } else if (f.altitude <= 650 || clearance <= 300)
      finish('refused', 'Too low to continue the approach safely')
    else {
      const choice = decision()
      if (choice && f.altitude <= expiry[choice])
        finish('refused', 'Missed ' + choice + ' window · Flight stopped')
      else if (phase === 'tracking') {
        const steady =
          controls.throttle > 0 &&
          Math.abs(m.up + 1.5) <= 0.05 &&
          m.drift <= 0.12 &&
          clearance >= 600
        // Count only intervals with two qualifying endpoints.
        stable = steady && settled ? stable + accepted : 0
        settled = steady
        if (stable >= 10) {
          if (!extended) finish('airborne')
          else {
            safe()
            finalLeg = true
            phase = 'offer'
            t.pause(true)
          }
        }
      }
    }
    return true
  }
  const awaitingChoice = () => phase === 'offer' || phase === 'checkpoint' || phase === 'gate'
  function step(limit = 8, ms = 2, onAccepted?: (s: ReturnSample) => void) {
    if (busy) throw Error('Reentrant step')
    if (!(Number.isInteger(limit) && limit > 0 && limit <= 64 && ms > 0 && ms <= 8))
      throw RangeError('slice')
    if (disposed || done() || paused || phase === 'ready' || awaitingChoice()) return 0
    const start = performance.now()
    let n = 0
    busy = true
    try {
      while (n < limit && !paused && !done() && !disposed) {
        const tick = t.stats().ticks
        const before = decision(),
          previous: Phase = phase
        try {
          if (!advance()) break
        } catch (e) {
          finish('refused', e instanceof Error ? e.message : 'Flight refused')
          // A failed preflight costs nothing. If an accepted endpoint
          // refuses further motion, still account for that last tick.
          if (!extended || t.stats().ticks === tick) break
        }
        n++
        if (previous !== phase && !done()) notice = ''
        const gate = awaitingChoice()
        if (onAccepted) onAccepted(sample())
        if (gate || (!before && decision()) || performance.now() - start >= ms) break
      }
    } finally {
      worstMs = Math.max(worstMs, performance.now() - start)
      slices++
      busy = false
    }
    return n
  }
  return {
    send,
    read,
    sample,
    timing,
    step,
    get done() {
      return done() || disposed
    },
    stats: () => ({ slices, worstMs, minimum, ticks: t.stats().ticks, stable, phase }),
    dispose() {
      if (disposed) return
      if (!done()) finish('aborted')
      disposed = true
      t.dispose()
    },
  }
}
