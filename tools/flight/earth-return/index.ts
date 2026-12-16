import { bodyRotation, relativeState } from '../../../src/core'
import type { Vec3 } from '../../../src/core/contracts'
import { arrive } from '../../../src/flight/arrival'
import { createTicks } from '../../../src/flight/ticks'
import { createProgression } from '../../../src/game'
import { createForecast, createOrbitStepper } from '../../../src/physics'
import { length, empty } from '../../../src/physics/integration'
import { surface } from '../../../src/planet'
import { earthGround, earthRadius, maskBytes, maskHash } from '../../../src/planet/ground/earth'
import { createPilot } from '../../../src/ship'
import { rotate } from '../../../src/ship/attitude'
import { thrust } from '../../../src/ship/burn'
import { solarSystem } from '../../../src/universe/sol'

const plans = {
  clear: { retro: 80 },
  skip: { retro: 86 },
  loss: { retro: 300 },
  brake: { retro: 300, on: 110000, off: 9000 },
  flare: { retro: 300, on: 110000, off: 9000, turn: 0 },
  earlyKeys: { retro: 300, on: 110000, off: 9000, turn: -6 },
  longKeys: { retro: 300, on: 110000, off: 9000, turn: 6 },
  late: { retro: 300, on: 100000, off: 9000 },
  short: { retro: 120, on: 110000, off: 12000, survey: true },
  shield: { retro: 120, on: 110000, off: 12000, survey: true, buy: 'shield' },
  engine: { retro: 120, on: 110000, off: 12000, survey: true, buy: 'engine' },
} as const
export const routes = Object.freeze(Object.keys(plans) as Route[])
export type Route = keyof typeof plans
type Plan = {
  turn?: number
  retro: number
  on?: number
  off?: number
  survey?: boolean
  buy?: 'shield' | 'engine'
}
type Outcome =
  'running' | 'clear orbit' | 'exit' | 'hull lost' | 'low pass' | 'cancelled' | 'refused'
function check(value: unknown, message: string): asserts value {
  if (!value) throw Error(message)
}
const fixed = 1 / 60
const vector = (): Vec3 => ({ x: 0, y: 0, z: 0 })

// The C905 land envelope is below 360 m. A single 1x tick covers
// <201 m even at 12 km/s. Warp must be guarded by the outer air stop.
export function checkApproach(altitude: number, speed: number, warp: number) {
  check(
    (warp === 1 || (warp === 1000 && altitude >= 120000)) &&
      Number.isFinite(altitude) &&
      altitude > 600 &&
      speed >= 0 &&
      speed < 12000,
    'safety margin',
  )
}

// Supply W5's uncompressed C905 mask only. No implicit spherical fallback.
export async function earthReturns(input: Uint8Array) {
  check(input.length === maskBytes, 'mask length')
  const bits = new Uint8Array(input)
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bits))
  check(
    Array.from(digest, (x) => x.toString(16).padStart(2, '0')).join('') === maskHash,
    'mask digest',
  )
  const ground = earthGround(bits, 596)
  return (route: Route) => createReturn(route, ground)
}

function createReturn(route: Route, ground: ReturnType<typeof earthGround>) {
  check(Object.hasOwn(plans, route), 'unknown return')
  const plan: Plan = { ...plans[route] }
  const system = solarSystem(),
    earth = system.bodies.find((b) => b.id === 'earth')!
  check(Math.abs(earth.radius - earthRadius) < 1e-8, 'Earth radius')
  const { ship, time: epoch } = arrive(earth, false)
  const game = createProgression('sol', 0)
  const { dynamics, beginPrediction } = createForecast(system, surface)
  const advance = dynamics.advance
  let rails = false,
    active = false,
    midMass = 0
  const acceleration = vector()
  // Observe the same trial the clock will commit. A failure bisection
  // overwrites the scratch and only the last accepted interval is exposed.
  dynamics.advance = (s, id, force, time, dt, allow, result, air) => {
    advance(s, id, force, time, dt, allow, result, air)
    rails = result.rails
    active = force.active
    midMass = force.massAt!(result.seconds / 2)
    force.accelerationAt(result.seconds / 2, acceleration)
  }
  const pilot = createPilot()
  const t = createTicks(
    ship,
    epoch,
    dynamics,
    createOrbitStepper(system, surface),
    pilot,
    game.journal.upgrades.engine,
    beginPrediction,
  )
  const { planning, nav } = t
  const journal = game.journal
  const controls = { ...nav.controls }
  let hold = ship.hold,
    warp = nav.warp
  const aim = vector()
  const pilotPlan = pilot.plan
  pilot.plan = (state, c, ...rest) => {
    Object.assign(controls, c)
    Object.assign(aim, rest[0])
    hold = state.hold
    warp = nav.warp
    return pilotPlan(state, c, ...rest)
  }
  const node = { time: epoch + 62, prograde: -plan.retro, normal: 0, radial: 0 }
  const offset = empty(),
    sunFrame = dynamics.frame('sun')
  const up = vector(),
    rot = { x: 0, y: 0, z: 0, w: 1 }
  let height = 0,
    clearance = 0,
    minimum = Infinity,
    peakK = 0,
    peakPa = 0,
    gasTicks = 0,
    railTicks = 0,
    minimumHeight = Infinity
  let outcome: Outcome = 'running',
    reason = '',
    disposed = false,
    busy = false
  let phase:
    | 'setup'
    | 'survey'
    | 'planning'
    | 'guide'
    | 'drift'
    | 'coast'
    | 'entry'
    | 'thrust'
    | 'fall'
    | 'arrest' = 'setup'
  const commands: { tick: number; time: number; action: string }[] = []
  const marks: Record<string, Sample> = {}
  let slices = 0,
    worstMs = 0
  function command(action: string) {
    commands.push({ tick: t.stats().ticks, time: t.current().time, action })
  }
  function geometry() {
    const { time, altitude } = t.current()
    bodyRotation(earth, time, rot)
    rotate(rot, ship.position, up, -1)
    const r = length(up)
    up.x /= r
    up.y /= r
    up.z /= r
    height = ground.height(up)
    clearance = altitude - height
    check(
      height >= 0 &&
        height < 360 &&
        clearance > 0 &&
        !ship.landed &&
        !t.contact &&
        ship.frameId === 'earth',
      'unsupported contact',
    )
    minimum = Math.min(minimum, clearance)
    minimumHeight = Math.min(minimumHeight, altitude)
  }
  function sample() {
    const f = t.current()
    relativeState(sunFrame, f.primary.frame, offset)
    const p = ship.position,
      v = ship.velocity,
      a = offset.position
    const x = a.x - p.x,
      y = a.y - p.y,
      z = a.z - p.z,
      d = Math.hypot(x, y, z)
    const { pole, spinRate: spin } = earth
    const relativeVelocity = {
      x: v.x - spin * (pole.y * p.z - pole.z * p.y),
      y: v.y - spin * (pole.z * p.x - pole.x * p.z),
      z: v.z - spin * (pole.x * p.y - pole.y * p.x),
    }
    return {
      route,
      tick: t.stats().ticks,
      time: f.time,
      accepted: t.stats().accepted,
      event: t.stats().reason,
      phase,
      altitude: f.altitude,
      terrain: height,
      clearance,
      bodyFixedUp: { ...up },
      bodyRotation: { ...rot },
      sun: { x: x / d, y: y / d, z: z / d },
      vertical: vertical(),
      relativeVelocity,
      relativeSpeed: length(relativeVelocity),
      ship: {
        ...ship,
        position: { ...p },
        velocity: { ...v },
        attitude: { ...ship.attitude },
        angularVelocity: { ...ship.angularVelocity },
      },
      orbit: { ...f.orbit },
      air: { ...t.entry.sample() },
      shield: { ...t.entry.read() },
      controls: { ...controls },
      hold,
      aim: { ...aim },
      warp,
      levels: { ...journal.upgrades },
      integrator: !t.stats().ticks ? 'initial' : rails ? 'rails' : 'numeric',
      active,
      thrustN: ship.fuel > 0 && ship.integrity > 0 ? thrust : 0,
      midMass,
      acceleration: { ...acceleration },
    }
  }
  function mark(key: string) {
    if (!Object.hasOwn(marks, key)) marks[key] = sample()
  }
  function chart() {
    t.pause(true)
    if (plan.buy) {
      const buy = game.act({ type: 'upgrade', item: plan.buy }, t.current())
      check(buy.accepted, buy.message)
      t.refresh(journal.upgrades.engine)
      command(buy.message)
    }
    command('pause and chart ' + JSON.stringify(node))
    const issue = planning.edit([node], t.current().time)
    check(!issue, issue)
    phase = 'planning'
  }
  function collect() {
    const a = game.act({ type: 'collect' }, t.current())
    check(a.accepted, a.message)
    command(a.message)
    chart()
  }
  function finish(status: Outcome, message: string) {
    outcome = status
    reason = message
    t.pause(true)
    command('stop · ' + message)
  }
  function observe() {
    const state = t.entry.read(),
      air = t.entry.sample(),
      { accepted, reason: event, ticks } = t.stats()
    const { altitude, time } = t.current()
    geometry()
    if (rails) railTicks++
    if (air.bodyId) {
      gasTicks++
      check(
        air.bodyId === 'earth' && !rails && accepted > 0 && accepted <= fixed && nav.warp === 1,
        'gas step',
      )
      mark('gas')
    }
    peakK = Math.max(peakK, state.temperatureK)
    peakPa = Math.max(peakPa, air.dynamicPa)
    if (state.hullWarning) mark('hullWarning')
    if (state.shieldWarning === 'low') mark('shieldLow')
    if (state.shieldKg < 24) mark('ablation')
    if (state.shieldKg === 0) mark('depleted')
    if (state.integrity < 1) mark('damage')
    // I129's HUD also counts 120 paused display ticks.
    if (route === 'loss' && ticks === 14040) mark('I129')
    if (altitude <= 8000) mark('terminal')
    if (t.destroyed) {
      mark('loss')
      finish('hull lost', 'heating')
    } else if (
      altitude <= (plan.turn === undefined ? 1000 : 600) ||
      (phase === 'arrest' && vertical() > -1.5)
    ) {
      mark('low')
      finish('low pass', 'Earth contact unsupported')
    } else if (event === 'atmosphere') {
      if (phase === 'coast') {
        phase = 'entry'
        mark('interface')
      } else {
        check(phase === 'entry' && gasTicks > 0, 'unexpected atmosphere transition')
        mark('exit')
        finish('exit', 'first pass only')
      }
    } else if (phase === 'coast' && time - epoch >= 5800) {
      check(!gasTicks, 'missed boundary')
      finish('clear orbit', 'coast horizon')
    } else if (ticks >= 90000) finish('refused', 'tick cap')
  }
  function vertical() {
    const { position: p, velocity: v } = ship
    return (p.x * v.x + p.y * v.y + p.z * v.z) / length(p)
  }
  function terminal(ticks: number) {
    // Z damping brakes each released key. These are open-loop key
    // durations tuned only for this approach. No change to attitude directly.
    const u = marks.terminal
    if (!u || plan.turn === undefined) return
    const pulse = ticks - u.tick
    const c = nav.controls
    const yaw = Number(pulse < 142 + plan.turn)
    const pitch = Number(pulse >= 360 && pulse < 414 + plan.turn)
    if (yaw !== c.yaw || pitch !== c.pitch) command('yaw ' + yaw + ' pitch ' + pitch)
    c.yaw = yaw
    c.pitch = pitch
    if (phase === 'fall' && t.current().altitude <= 2100) {
      phase = 'arrest'
      mark('arrest')
      command('throttle 1')
    }
  }
  function one() {
    const { ticks } = t.stats()
    if (phase === 'setup') {
      if (plan.survey) {
        const a = game.act({ type: 'scan' }, t.current())
        check(a.accepted, a.message)
        command(a.message)
        phase = 'survey'
      } else chart()
    }
    if (phase === 'survey' && ticks === 240) collect()
    if (phase === 'planning') {
      planning.slice(journal.upgrades.engine)
      if (planning.display.state === 'computing') return false
      const issue = planning.arm(t.current().time, journal.upgrades.engine)
      check(!issue, issue)
      command('execute and resume')
      phase = 'guide'
      t.pause(false)
    }
    if (phase === 'guide' && !planning.display.guidance) {
      check(planning.outcome === 'complete', 'guidance interrupted')
      mark('cutoff')
      phase = 'drift'
    }
    // The I129 recording tests burn completion in batches of eight ticks.
    if (phase === 'drift' && ticks % 8 === 0) {
      check(t.warp(1000), 'warp refused')
      command('warp 1000')
      phase = 'coast'
    }
    if (phase === 'entry' && plan.on) {
      if (ship.hold !== 'retrograde' && ticks % 8 === 0) {
        check(t.hold('retrograde'), 'hold refused')
        command('retrograde')
      }
      if (t.current().altitude <= plan.on) {
        mark('ignition')
        command('throttle 1')
        phase = 'thrust'
      }
    }
    if (phase === 'thrust' && ship.fuel <= plan.off!) {
      mark('release')
      check(t.hold('damp'), 'damp refused')
      command('throttle 0 and damp')
      phase = 'fall'
    }
    terminal(ticks)
    if (phase !== 'guide') nav.controls.throttle = phase === 'thrust' || phase === 'arrest' ? 1 : 0
    checkApproach(t.current().altitude, length(ship.velocity), nav.warp)
    t.tick(fixed, journal.upgrades.engine, journal.upgrades.shield)
    check(t.stats().ticks === ticks + 1, 'clock stalled')
    game.advance(t.current(), fixed)
    observe()
    return true
  }
  geometry()
  mark('initial')
  // Soft wall budget (one pending owner operation can overrun), hard tick cap.
  function step(limit = 8, ms = 2, accept?: (value: Sample) => void) {
    if (busy) throw Error('reentrant return')
    if (!(Number.isInteger(limit) && limit > 0 && limit <= 64 && ms > 0 && ms <= 8))
      throw RangeError('slice')
    if (outcome !== 'running' || disposed) return 0
    busy = true
    const start = performance.now()
    let n = 0
    try {
      for (let i = 0; i < limit && outcome === 'running'; i++) {
        if (one()) {
          n++
          if (accept) accept(sample())
        } else break
        if (performance.now() - start >= ms) break
      }
    } catch (e) {
      finish('refused', e instanceof Error ? e.message : 'invalid flight')
      throw e
    } finally {
      worstMs = Math.max(worstMs, performance.now() - start)
      slices++
      busy = false
    }
    return n
  }
  return {
    step,
    sample,
    get done() {
      return outcome !== 'running'
    },
    stats: () => ({ slices, worstMs, gasTicks, railTicks, ticks: t.stats().ticks, phase, outcome }),
    report: () =>
      structuredClone({
        outcome,
        reason,
        commands,
        marks,
        minimum,
        minimumHeight,
        peakK,
        peakPa,
        gasTicks,
        railTicks,
        journal,
        final: sample(),
      }),
    cancel() {
      if (outcome === 'running') finish('cancelled', 'operator')
    },
    dispose() {
      if (disposed) return
      if (outcome === 'running') finish('cancelled', 'disposed')
      disposed = true
      game.dispose()
      t.dispose()
    },
  }
}
export type ReturnSession = ReturnType<typeof createReturn>
export type Sample = ReturnType<ReturnSession['sample']>
