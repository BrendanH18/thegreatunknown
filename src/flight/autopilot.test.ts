import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { prefix, watch } from '../../tools/flight/return-forecast/prefix'
import { createFlightPlan } from '../autopilot/flightPlan'
import { defaultSettings, relativeState } from '../core'
import type {
  AutopilotDisplay,
  AutopilotLeg,
  AutopilotProgram,
  AutopilotQuote,
  AutopilotRequest,
  Burn,
  BurnTrial,
  Controls,
  QuoteResult,
  Situation,
  Steering,
} from '../core/contracts'
import { createProgression } from '../game'
import { createForecast, createOrbitStepper } from '../physics'
import { kepler } from '../physics/kepler'
import { times } from '../physics/vectors'
import { createPilot } from '../ship'
import { solarSystem } from '../universe'
import { createActions } from './actions'
import { arrive } from './arrival'
import { autopilotFirst } from './autopilot'
import type { Passage } from './journey'
import { flightSurface } from './journeyOrbit'
import { trackFlight } from './journeyRecord'
import { pacedSteps } from './pace'
import { translation, zeroControls } from './telemetry'
import { createTicks } from './ticks'

const programs = vi.hoisted(() => ({
  create: null as unknown as (request: AutopilotRequest) => AutopilotProgram,
}))
vi.mock('../autopilot', () => ({
  createProgram: (request: AutopilotRequest) => programs.create(request),
}))

const system = solarSystem()
const surface = flightSurface(1)
const earth = system.bodies.find((b) => b.id === 'earth')!
const dt = 1 / 60
const request: AutopilotRequest = { program: 'circularize', at: 'apoapsis' }
const other: AutopilotRequest = { program: 'transfer', targetId: 'moon' }

type Answer = AutopilotLeg | ((s: Situation) => AutopilotLeg)
const estimate: AutopilotQuote = { deltaV: 12, arrival: 3e7, legs: [], summary: 'Round.' }

/** Answers one leg after another, each after a few yields. */
function script(answers: Answer[], { steps = 2, result = { ok: true, quote: estimate } } = {}) {
  const asked: Situation[] = []
  const quoted: Situation[] = []
  const program: AutopilotProgram = {
    title: 'Test flight',
    *quote(situation) {
      quoted.push(situation)
      for (let i = 0; i < steps; i++) yield
      return result as QuoteResult
    },
    *next(situation) {
      const answer = answers[asked.push(situation) - 1]
      for (let i = 0; i < steps; i++) yield
      if (!answer) return { kind: 'done', message: 'Test complete' }
      return typeof answer === 'function' ? answer(situation) : answer
    },
  }
  programs.create = vi.fn(() => program)
  return { asked, quoted, program }
}

const coast =
  (seconds: number): Answer =>
  (s) => ({ kind: 'coast', label: 'Waiting', until: s.time + seconds })

/** Turn and burn a fixed lead after being asked. */
const burn =
  (prograde: number, lead = 60, limit = 1): Answer =>
  ({ time, ship }) => ({
    kind: 'burn',
    label: 'Test burn',
    node: { time: time + lead, prograde, normal: 0, radial: 0 },
    before: kepler(ship, earth.mu, lead),
    limit,
  })

function steering(ticks: number, outcome: 'done' | 'failed' = 'done', trial = {}) {
  const status = { phase: 'braking', clearance: 900, vertical: -3, lateral: 1 }
  let state: Steering['outcome'] = 'flying'
  const controls = { ...zeroControls(), throttle: 0.5 }
  const plan = vi.fn<Steering['plan']>((_ship, _time, seconds): BurnTrial | null => {
    if (ticks-- > 0) return { controls, target: { x: 0, y: 0, z: 1 }, seconds, ...trial }
    state = outcome
    return null
  })
  const leg: AutopilotLeg = {
    kind: 'steer',
    label: 'Descent',
    steering: {
      get outcome() {
        return state
      },
      message: outcome === 'done' ? '' : 'Out of reach',
      plan,
      status: () => status,
    },
  }
  return { leg, plan, status }
}

function rig({ isolated = false, computer = true } = {}) {
  const { dynamics, beginPrediction } = createForecast(system, surface)
  const { ship, time } = arrive(earth, false)
  const game = createProgression(isolated ? 'sandbox' : 'sol', 1)
  const t = createTicks(
    ship,
    time,
    dynamics,
    createOrbitStepper(system, surface),
    createPilot(),
    0,
    beginPrediction,
    undefined,
    surface,
    computer ? system : undefined,
  )
  const keys = zeroControls()
  const cue = vi.fn()
  const play = createActions(t, {
    input: {
      read: (c: Controls) => Object.assign(c, keys),
      rebind: () => Object.assign(keys, zeroControls()),
      dispose: vi.fn(),
      stats: () => ({}),
    },
    audio: { update: vi.fn(), unlock: vi.fn(), cue, stats: () => ({}), dispose: vi.fn() },
    store: () => true,
    game,
    settings: defaultSettings(),
    isolated,
    focus: vi.fn(),
    diagnostics: () => ({}),
  })
  const { dispatch } = play
  const display = () => play.read().autopilot!
  const now = () => t.current().time
  function run(n = 1) {
    for (let i = 0; i < n; i++) play.step(dt)
    return play.present(1, n * dt)
  }
  /** Tick until a condition holds, and return the notes shown on the way. */
  function until(done: () => boolean, limit = 20_000) {
    const notes: string[] = []
    for (let i = 0; i < limit; i++) {
      if (done()) return notes
      play.step(dt)
      const { message } = play.present(1, dt)
      if (message && message !== notes.at(-1)) notes.push(message)
    }
    throw Error('Nothing happened · ' + display().phase + ' · ' + play.read().message)
  }
  const message = () => play.read().message
  const engage = (r = request) => dispatch({ type: 'engage', request: r })
  return {
    t,
    dynamics,
    ship,
    play,
    dispatch,
    keys,
    cue,
    game,
    run,
    until,
    now,
    message,
    engage,
    display,
  }
}

function drain(r: ReturnType<typeof rig>, limit = 5000) {
  for (let i = 0; r.t.planning.display.state === 'computing'; i++) {
    r.play.present(1, dt)
    if (i > limit) throw Error('Stuck')
  }
}

let clock = 0
beforeEach(() => {
  // A slow machine: half a millisecond between any two readings.
  vi.spyOn(performance, 'now').mockImplementation(() => (clock += 0.5))
})
afterEach(() => vi.restoreAllMocks())

it('resolves a long local burn forecast in one frame when the clock allows, and yields otherwise', () => {
  const { dispatch, play, t, now } = rig()
  const node = { time: now() + 20_000, prograde: 20, normal: 0, radial: 0 }
  dispatch({ type: 'panel', panel: 'orbit' })
  dispatch({ type: 'burn', nodes: [node] })
  expect(play.present(1, dt).planner?.state).toBe('computing')
  expect(t.planning.stats.slices).toBe(1)
  vi.mocked(performance.now).mockReturnValue(clock)
  dispatch({ type: 'burn', nodes: [{ ...node, prograde: 21 }] })
  expect(play.present(1, dt).planner).toMatchObject({ state: 'ready', impulses: 1 })
  expect(t.planning.stats.slices).toBe(2)
})

it('uses only spare time between paused frames and cancels that work on close or disposal', () => {
  const r = rig()
  script([], { steps: 1e6 })
  const callbacks: IdleRequestCallback[] = []
  const cancel = vi.fn()
  vi.stubGlobal('requestIdleCallback', (callback: IdleRequestCallback) => callbacks.push(callback))
  vi.stubGlobal('cancelIdleCallback', cancel)
  try {
    const open = () => {
      r.dispatch({ type: 'panel', panel: 'autopilot' })
      r.dispatch({ type: 'quote', request: other })
    }
    const idle = (ms: number) => callbacks.at(-1)!({ timeRemaining: () => ms, didTimeout: false })
    open()
    const stats = r.t.autopilot!.stats
    idle(1)
    expect(stats.slices).toBe(0)
    r.run()
    r.run()
    expect(callbacks).toHaveLength(2)
    expect(stats.slices).toBe(2)
    idle(4)
    expect(stats.slices).toBe(3)
    expect(stats.lastMs).toBeLessThanOrEqual(4)
    r.run()
    r.dispatch({ type: 'panel', panel: 'flight' })
    expect(cancel).toHaveBeenCalledWith(3)
    expect(r.display().draft).toBeNull()
    open()
    r.play.dispose()
    expect(cancel).toHaveBeenCalledWith(4)
    expect(r.display().draft).toBeNull()
    idle(60)
    expect(stats.slices).toBe(4)
  } finally {
    vi.unstubAllGlobals()
  }
})

it('estimates in slices while the dialog is open and engages the same search', () => {
  const r = rig()
  const { quoted } = script([coast(1e5)], { steps: 80 })
  r.dispatch({ type: 'quote', request })
  expect(r.display().draft).toBeNull()
  r.run(3)
  r.dispatch({ type: 'panel', panel: 'autopilot' })
  expect(r.play.read().panel).toBe('autopilot')
  r.dispatch({ type: 'quote', request })
  expect(r.display().draft).toMatchObject({ request, state: 'computing', quote: null })
  const before = structuredClone(r.ship)
  let frames = 0
  while (r.display().draft!.state === 'computing') {
    // The dialog may repeat itself every frame without starting over.
    r.dispatch({ type: 'quote', request: { ...request } })
    r.play.present(1, dt)
    if (++frames > 50) throw Error('Stuck')
  }
  expect(frames).toBeGreaterThan(3)
  expect(r.t.autopilot!.stats.slices).toBe(frames)
  expect(r.t.autopilot!.stats.lastMs).toBeLessThan(9)
  expect(quoted).toHaveLength(1)
  expect(quoted[0]).toMatchObject({ time: r.now(), level: 0, nodes: [], terrain: surface })
  expect(quoted[0]!.ship).toEqual(before)
  expect(quoted[0]!.ship).not.toBe(r.ship)
  expect(r.display().draft).toMatchObject({ state: 'ready', quote: estimate, reason: '' })
  expect(r.ship).toEqual(before)
  r.dispatch({ type: 'pause' })
  expect(r.t.nav.paused).toBe(true)
  r.engage({ at: 'apoapsis', program: 'circularize' })
  expect(programs.create).toHaveBeenCalledOnce()
  expect(r.play.read().panel).toBe('flight')
  expect(r.t.nav.paused).toBe(false)
  expect(r.display()).toMatchObject({ engaged: true, title: 'Test flight', draft: null })
  expect(r.message()).toBe('Autopilot engaged · steer to take over')
  r.until(() => r.display().phase === 'coasting')
  expect(r.display().until).toBeGreaterThan(r.now() + 9e4)
})

it('replaces, clears and refuses estimates without touching the flight', () => {
  const r = rig()
  script([], { steps: 1e9 })
  r.dispatch({ type: 'panel', panel: 'autopilot' })
  r.dispatch({ type: 'quote', request: other })
  r.run(5)
  r.dispatch({ type: 'target', id: 'moon' })
  expect(r.display().draft?.state).toBe('computing')
  r.dispatch({ type: 'target', id: 'mars' })
  expect(r.t.nav.target).toBe('mars')
  expect(r.display().draft).toBeNull()
  const { quoted } = script([], { result: { ok: false, reason: 'No window' } as never })
  r.dispatch({ type: 'quote', request })
  r.dispatch({ type: 'target', id: 'moon' })
  r.run(2)
  expect(quoted).toHaveLength(1)
  expect(r.display().draft).toMatchObject({ state: 'refused', reason: 'No window', quote: null })
  r.engage()
  expect(r.message()).toBe('No window')
  expect(r.play.read().panel).toBe('autopilot')
  expect(r.display().engaged).toBe(false)
  // A different request is not bound by that answer.
  r.dispatch({ type: 'quote', request: null })
  expect(r.display().draft).toBeNull()
  programs.create = () => {
    throw Error('Unknown body')
  }
  r.dispatch({ type: 'quote', request })
  expect(r.display().draft).toMatchObject({ state: 'refused' })
  for (const quote of [{ ...estimate, deltaV: NaN }, null]) {
    r.dispatch({ type: 'quote', request: null })
    script([], { result: { ok: true, quote } as never })
    r.dispatch({ type: 'quote', request })
    r.run(3)
    expect(r.display().draft?.state).toBe('refused')
    expect(r.display().draft?.reason).toContain('Autopilot fault')
  }
  r.dispatch({ type: 'panel', panel: 'flight' })
  expect(r.display().draft).toBeNull()
  expect(r.t.nav.paused).toBe(false)
  expect(r.t.stats().ticks).toBe(0)
})

it('reuses completed transfers only within one paused, unchanged flight', () => {
  const r = rig()
  const moon = script([coast(5000)])
  r.dispatch({ type: 'panel', panel: 'autopilot' })
  const choose = (targetId: string) =>
    r.dispatch({ type: 'quote', request: { program: 'transfer', targetId } })
  choose('moon')
  r.run()
  const quoted = r.display().draft
  expect(quoted?.state).toBe('ready')
  const venus = script([], { steps: 200 })
  choose('venus')
  r.run()
  expect(r.display().draft?.state).toBe('computing')
  choose('moon')
  expect(r.display().draft).toBe(quoted)
  expect(r.t.autopilot!.stats.reusedTransfers).toBe(1)
  choose('venus')
  r.run()
  expect(venus.quoted).toHaveLength(2)
  choose('moon')
  expect(moon.quoted).toHaveLength(1)
  r.engage(other)
  r.until(() => r.display().phase === 'coasting')
  expect(moon.asked).toHaveLength(1)
  expect(venus.asked).toHaveLength(0)
  r.play.dispose()
})

it('retires transfer estimates on edits to the ship, retargeting, closure and eviction', () => {
  const r = rig()
  const { quoted } = script([])
  r.dispatch({ type: 'panel', panel: 'autopilot' })
  const choose = (targetId: string) => {
    r.dispatch({ type: 'quote', request: { program: 'transfer', targetId } })
    r.run()
    expect(r.display().draft?.state).toBe('ready')
  }
  choose('moon')
  choose('venus')
  r.ship.fuel--
  choose('moon')
  expect(quoted.at(-1)?.ship.fuel).toBe(r.ship.fuel)
  r.dispatch({ type: 'target', id: 'mars' })
  choose('moon')
  r.dispatch({ type: 'panel', panel: 'flight' })
  r.dispatch({ type: 'panel', panel: 'autopilot' })
  choose('moon')
  expect(quoted).toHaveLength(5)
  for (const id of ['mars', 'venus', 'jupiter', 'moon']) choose(id)
  expect(quoted).toHaveLength(9)
  r.play.dispose()
})

it('never asks a pilot to disengage a landing or a climb', () => {
  const says = (request: AutopilotRequest, label = '', phase = '') =>
    autopilotFirst(
      { request, label, steering: phase ? { phase } : null } as AutopilotDisplay,
      'before upgrading',
    )
  const down = { program: 'descend', clearance: 250 } as const
  const descending = 'Autopilot is descending · Wait for the hover'
  expect(says(down, 'Lower periapsis')).toBe(descending)
  expect(says(down, 'Descent', 'Braking')).toBe(descending)
  // Waiting would not end the hover for minutes.
  expect(says(down, 'Descent', 'Hover 250 m')).toBe(
    'Autopilot is hovering · Land or climb to orbit first',
  )
  for (const label of ['Climb to orbit', 'Circularize', 'Raise periapsis', 'Trim orbit'])
    expect(says(down, label, 'Rise')).toBe('Autopilot is climbing · Wait for orbit')
  expect(says({ program: 'ascend', altitude: 1e5 })).toBe('Autopilot is climbing · Wait for orbit')
  expect(says({ program: 'transfer', targetId: 'moon' })).toBe(
    'Disengage the autopilot before upgrading',
  )
})

it('refuses a ship that is not in free flight', () => {
  const r = rig()
  script([coast(1e5)])
  const check = (text: string) => {
    r.engage()
    expect(r.message()).toContain(text)
    expect(r.display().engaged).toBe(false)
  }
  r.dispatch({ type: 'panel', panel: 'system' })
  check('free flight')
  r.dispatch({ type: 'panel', panel: 'flight' })
  r.dispatch({ type: 'engage', request: { program: 'plan' } })
  expect(r.message()).toBe('Add a burn first')
  r.ship.hold = 'pilot'
  check('Another pilot')
  r.ship.hold = 'manual'
  r.ship.landed = true
  check('ended')
  r.ship.landed = false
  const up = { ...r.ship.position }
  Object.assign(r.ship.position, { x: earth.radius + 50_000, y: 0, z: 0 })
  check('atmosphere')
  r.dispatch({ type: 'panel', panel: 'autopilot' })
  r.dispatch({ type: 'quote', request })
  expect(r.display().draft).toMatchObject({ state: 'refused' })
  r.dispatch({ type: 'panel', panel: 'flight' })
  Object.assign(r.ship.position, up)
  vi.spyOn(r.t.entry, 'read').mockReturnValue({ ...r.t.entry.read(), temperatureK: 1600 })
  check('cool')
  expect(programs.create).not.toHaveBeenCalled()
})

it('is absent without a star system and allowed in an isolated test', () => {
  const r = rig({ computer: false })
  expect(r.t.autopilot).toBeNull()
  expect(r.play.read()).not.toHaveProperty('autopilot')
  for (const action of [
    { type: 'panel', panel: 'autopilot' },
    { type: 'quote', request },
    { type: 'engage', request },
    { type: 'disengage' },
  ] as const)
    r.dispatch(action)
  expect(r.run(2).panel).toBe('flight')
  expect(r.ship.hold).toBe('manual')
  const lab = rig({ isolated: true })
  script([coast(100)])
  lab.dispatch({ type: 'panel', panel: 'autopilot' })
  expect(lab.play.read().panel).toBe('autopilot')
  lab.engage()
  expect(lab.display().engaged).toBe(true)
})

it('coasts under its own warp, never past the event, and flies a burn by the real guidance', () => {
  const r = rig()
  r.ship.angularVelocity.x = 0.2
  const { asked } = script([coast(200_000), burn(40)])
  r.dispatch({ type: 'target', id: null })
  r.engage()
  const start = r.now()
  expect(r.ship.hold).toBe('damp')
  r.until(() => r.display().phase === 'coasting')
  const end = r.display().until!
  const rates: number[] = []
  while (r.display().phase === 'coasting') {
    const before = r.now()
    const spinning = r.ship.angularVelocity.x !== 0
    r.play.step(dt)
    const { warp, rails } = r.play.present(1, dt).flight
    if (spinning) expect(warp).toBe(1)
    else if (r.now() < end) expect(r.ship.hold).toBe('manual')
    if (r.now() - before > 10) expect(rails || r.t.stats().accepted < 17).toBe(true)
    const used = Math.round((r.now() - before) * 60)
    if (r.now() < end && rates.at(-1) !== used) rates.push(used)
    expect(r.now()).toBeLessThanOrEqual(end + dt)
    expect(r.message()).not.toContain('Back to')
  }
  // One pass down the ladder, and no detour over the numerical rates.
  expect(rates.slice(0, 2)).toEqual([1, 100_000])
  expect(rates.slice(1)).toEqual([...rates.slice(1)].sort((a, b) => b - a))
  expect(asked).toHaveLength(2)
  expect(asked[1]!.time).toBeGreaterThanOrEqual(end)
  expect(asked[1]!.time).toBeLessThan(end + 2 * dt)
  r.until(() => r.display().phase === 'burning')
  const { fuel } = r.ship
  const { energy } = r.t.current().orbit
  const node = r.t.nav.nodes[0]!
  expect(r.t.nav.nodes).toHaveLength(1)
  expect(r.ship.hold).toBe('target')
  expect(r.play.read().planner?.guidance?.phase).toBe('aligning')
  expect(r.display().until).toBeLessThan(node.time)
  expect(r.display().label).toBe('Test burn')
  const notes = r.until(() => !r.display().engaged)
  expect(notes).toEqual(['Test complete'])
  expect(r.cue.mock.lastCall).toEqual(['select'])
  expect(r.t.nav).toMatchObject({ nodes: [], warp: 1, controls: zeroControls() })
  expect(r.ship.hold).toBe('manual')
  // Tsiolkovsky and vis-viva, independent of the guidance: 40 m/s prograde.
  const mass = (6000 + fuel) * Math.exp(-40 / (450 * 9.80665))
  expect(6000 + r.ship.fuel).toBeGreaterThan(mass - 8)
  expect(6000 + r.ship.fuel).toBeLessThan(mass)
  expect((r.t.current().orbit.energy - energy) / (40 * 7668.6)).toBeCloseTo(1, 2)
  expect(r.display()).toMatchObject({
    engaged: false,
    request: null,
    title: '',
    phase: 'idle',
    label: '',
    until: null,
  })
  expect(r.t.autopilot!.stats).toMatchObject({ programs: 1, legs: 2, burns: 1, disengagements: 1 })
  expect(r.now() - start).toBeGreaterThan(200_000)
})

it('ends a coast at a change of primary, keeps quiet about it and goes on', () => {
  const r = rig()
  const tree = createForecast(system, surface).dynamics
  tree.sample(r.now())
  const moon = tree.sources.find((s) => s.body.id === 'moon')!
  const offset = translation()
  relativeState(moon.frame, tree.frame('earth'), offset)
  // Inbound from just outside the 1.25 SOI warning.
  Object.assign(r.ship.position, offset.position)
  Object.assign(r.ship.velocity, offset.velocity)
  r.ship.position.x += 1.4 * moon.soi
  r.ship.velocity.x -= 1500
  r.t.synchronize()
  const { asked } = script([coast(1e7), { kind: 'stop', reason: 'Far enough' }])
  r.engage()
  const warps = new Set<number>()
  let met = false
  let approaches = 0
  const notes = r.until(() => {
    if (met) {
      expect(r.t.stats().accepted).toBeLessThanOrEqual(dt)
      approaches++
    }
    met = r.t.stats().reason === 'approach'
    warps.add(r.t.nav.warp)
    return !r.display().engaged
  })
  expect(approaches).toBeGreaterThan(0)
  expect(asked).toHaveLength(2)
  expect(asked[1]!.ship.frameId).toBe('moon')
  expect(asked[1]!.time - asked[0]!.time).toBeGreaterThan(5000)
  expect(asked[1]!.time - asked[0]!.time).toBeLessThan(40_000)
  expect(Math.max(...warps)).toBeGreaterThanOrEqual(10_000)
  expect(r.t.stats().warpDrops).toBeGreaterThanOrEqual(2)
  expect(notes).toEqual([
    'Autopilot engaged · steer to take over',
    'Autopilot off · Far enough · the path meets Moon',
  ])
  expect(r.cue.mock.lastCall).toEqual(['alert'])
  expect(r.t.nav.warp).toBe(1)
})

it('lets a steering leg drive attitude and throttle at 1× and reports its end', () => {
  const r = rig()
  const { leg, plan, status } = steering(90)
  const { asked } = script([leg])
  const { fuel } = r.ship
  r.engage()
  r.until(() => r.display().phase === 'steering')
  r.run(60)
  expect(r.ship.hold).toBe('target')
  expect(r.t.nav.warp).toBe(1)
  expect(r.t.nav.controls.throttle).toBe(0.5)
  expect(r.display()).toMatchObject({ label: 'Descent', steering: status, until: null })
  expect(plan.mock.calls[0]!.slice(2)).toEqual([dt, 0])
  const { x, y, z } = r.ship.angularVelocity
  expect(Math.hypot(x, y, z)).toBeGreaterThan(0.1)
  r.until(() => !r.display().engaged)
  expect(asked).toHaveLength(2)
  const spent = fuel - r.ship.fuel
  expect(spent).toBeGreaterThan((90 * dt * 120_000) / (450 * 9.80665))
  expect(spent).toBeLessThan((90 * dt * 120_000) / (450 * 9.80665) + 5)
  expect(r.t.nav.controls).toEqual(zeroControls())

  const failing = steering(5, 'failed')
  script([failing.leg])
  r.engage()
  r.until(() => !r.display().engaged)
  expect(r.message()).toBe('Autopilot off · Out of reach')
  expect(r.ship.hold).toBe('damp')
  expect(r.t.nav.controls.throttle).toBe(0)

  // Below orbit the same takeover drops the ship.
  Object.assign(r.ship.velocity, times(r.ship.velocity, 0.9))
  r.t.synchronize()
  script([steering(1e6).leg])
  r.engage()
  r.until(() => r.display().phase === 'steering')
  r.dispatch({ type: 'disengage' })
  expect(r.message()).toBe('Autopilot off · you have control · falling from 900 m')
  // A goal reached on the way down is no reason to cheer.
  script([])
  r.engage()
  r.until(() => !r.display().engaged)
  expect(r.message()).toBe('Test complete · the path meets Earth')
  expect(r.cue.mock.lastCall).toEqual(['alert'])
})

const phases: [string, () => Answer[]][] = [
  ['coasting', () => [coast(1e6)]],
  ['burning', () => [burn(40)]],
  ['steering', () => [steering(1e6).leg]],
]

it.each(phases)('gives way at once to the pilot while %s', (phase, legs) => {
  const r = rig()
  function start() {
    script(legs())
    r.engage()
    r.until(() => r.display().phase === phase)
    r.run(5)
  }
  const off = (text = 'Autopilot off') => {
    expect(r.display().engaged).toBe(false)
    expect(r.t.planning.display.guidance).toBeNull()
    expect(r.t.nav.nodes).toEqual([])
    expect(r.t.nav.warp).toBe(1)
    expect(r.message()).toContain(text)
  }
  for (const axis of ['pitch', 'strafe', 'throttle'] as const) {
    start()
    const { fuel } = r.ship
    r.keys[axis] = 0.25
    r.run()
    off('you have control')
    expect(r.t.nav.controls).toEqual({ ...zeroControls(), [axis]: 0.25 })
    expect(r.ship.fuel).toBeLessThan(fuel)
    r.keys[axis] = 0
    r.run(100)
    expect(r.ship.hold === 'damp' || axis !== 'pitch' || phase !== 'steering').toBe(true)
  }
  // A touch control pressed and let go again between two ticks.
  start()
  for (const value of [1, 0]) r.dispatch({ type: 'control', axis: 'pitch', value })
  expect(r.display().engaged).toBe(true)
  r.run()
  off('you have control')
  expect(r.t.nav.controls).toEqual(zeroControls())
  start()
  r.dispatch({ type: 'hold', hold: 'retrograde' })
  off()
  expect(r.cue.mock.lastCall).toEqual(['alert'])
  expect(r.ship.hold).toBe('retrograde')
  for (const type of ['abortBurn', 'disengage'] as const) {
    start()
    r.dispatch({ type })
    off('you have control')
    r.run(120)
    expect(r.ship.angularVelocity).toEqual({ x: 0, y: 0, z: 0 })
    expect(r.t.nav.controls).toEqual(zeroControls())
  }
  start()
  r.dispatch({ type: 'panel', panel: 'orbit' })
  expect(r.display().phase).toBe(phase)
  const node = { time: r.now() + 900, prograde: 5, normal: 0, radial: 0 }
  r.dispatch({ type: 'burn', nodes: [{ ...node, prograde: NaN }] })
  expect(r.display().engaged).toBe(true)
  r.dispatch({ type: 'burn', nodes: [node] })
  expect(r.display().engaged).toBe(false)
  expect(r.t.nav.nodes).toEqual([node])
  drain(r)
  r.dispatch({ type: 'execute' })
  expect(r.t.planning.display).toMatchObject({ coasting: true, guidance: { phase: 'waiting' } })
  expect(r.t.nav.warp).toBe(100)
  // And the other way round: a manual burn gives way to the computer.
  r.run(30)
  start()
  expect(r.t.planning.display.coasting).toBe(false)
  expect(r.t.nav.nodes).toHaveLength(phase === 'burning' ? 1 : 0)
  r.dispatch({ type: 'panel', panel: 'orbit' })
  r.dispatch({ type: 'burn', nodes: [] })
  off()
})

it('removes a partly flown burn when the pilot reschedules it', () => {
  const r = rig()
  script([burn(40)])
  r.engage()
  r.until(() => r.t.nav.controls.throttle === 1)
  r.run(10)
  r.dispatch({ type: 'panel', panel: 'orbit' })
  const stale = [...r.t.nav.nodes]
  expect(stale).toHaveLength(1)
  r.dispatch({ type: 'burn', nodes: [{ ...stale[0]!, time: stale[0]!.time + 600 }] })
  expect(r.message()).toBe('Partial burn removed · replan from here')
  expect(r.t.nav.nodes).toEqual([])
  expect(r.display().engaged).toBe(false)
})

it('keeps a burn that the pilot adds while the autopilot is thrusting', () => {
  const r = rig()
  script([burn(40)])
  r.engage()
  r.until(() => r.t.nav.controls.throttle === 1)
  r.run(10)
  r.dispatch({ type: 'panel', panel: 'orbit' })
  const firing = r.t.nav.nodes[0]!
  const extra = { time: firing.time + 900, prograde: 10, normal: 0, radial: 0 }
  r.dispatch({ type: 'burn', nodes: [{ ...firing }, extra] })
  expect(r.display().engaged).toBe(false)
  expect(r.t.nav.nodes).toEqual([extra])
})

it("leaves the computer's burn out of the pilot's plan unless the pilot changes it", () => {
  const flying = (nodes: Burn[] = [], fired = false) => {
    const r = rig()
    if (nodes.length) programs.create = createFlightPlan
    else script([burn(40)])
    r.dispatch({ type: 'panel', panel: 'orbit' })
    r.dispatch({ type: 'burn', nodes })
    r.dispatch({ type: 'panel', panel: 'flight' })
    r.engage(nodes.length ? { program: 'plan' } : request)
    r.until(() => (fired ? !!r.t.nav.controls.throttle : r.display().phase === 'burning'))
    if (fired) r.run(10)
    r.dispatch({ type: 'panel', panel: 'orbit' })
    const theirs = r.t.nav.nodes[0]!
    const extra = { time: theirs.time + 900, prograde: 10, normal: 0, radial: 0 }
    return { r, theirs, extra }
  }
  const added = flying()
  added.r.dispatch({ type: 'burn', nodes: [{ ...added.theirs }, added.extra] })
  expect(added.r.display().engaged).toBe(false)
  expect(added.r.t.nav.nodes).toEqual([added.extra])
  const changed = flying()
  const adopted = [{ ...changed.theirs, prograde: 30 }, changed.extra]
  changed.r.dispatch({ type: 'burn', nodes: adopted })
  expect(changed.r.t.nav.nodes).toEqual(adopted)
  // The pilot's own plan comes back as it was drawn.
  const plan = [{ time: rig().now() + 3000, prograde: 20, normal: 0, radial: 0 }]
  const drawn = flying(plan)
  drawn.r.dispatch({ type: 'burn', nodes: [{ ...drawn.theirs }, drawn.extra] })
  expect(drawn.r.t.nav.nodes).toEqual([...plan, drawn.extra])
  // Once it has fired, only the burns after it come back.
  const spent = flying(plan, true)
  spent.r.dispatch({ type: 'burn', nodes: [{ ...spent.theirs }, spent.extra] })
  expect(spent.r.t.nav.nodes).toEqual([spent.extra])
})

it.each(phases)('goes on while the pilot looks around, scans and pauses (%s)', (phase, legs) => {
  const r = rig()
  script(legs())
  r.engage()
  r.until(() => r.display().phase === phase)
  const { label } = r.display()
  for (const id of ['moon', 'mars', null, 'earth']) r.dispatch({ type: 'target', id })
  r.dispatch({ type: 'cycleView' })
  r.dispatch({ type: 'scan' })
  expect(r.run(5).scanProgress).toBeGreaterThan(0)
  for (const panel of ['system', 'orbit', 'settings', 'autopilot'] as const) {
    r.dispatch({ type: 'panel', panel })
    const time = r.now()
    if (panel !== 'settings') r.dispatch({ type: 'target', id: 'moon' })
    r.run(20)
    expect(r.now()).toBe(time)
    r.dispatch({ type: 'panel', panel: 'flight' })
    r.run(5)
    expect(r.now()).toBeGreaterThan(time)
  }
  r.dispatch({ type: 'pause' })
  const time = r.now()
  r.run(20)
  expect(r.now()).toBe(time)
  r.dispatch({ type: 'pause' })
  r.run(20)
  expect(r.now()).toBeGreaterThan(time)
  expect(r.display()).toMatchObject({ engaged: true, phase, label })
  expect(r.t.autopilot!.stats.legs).toBe(1)
  expect(r.ship.hold).toBe(phase === 'coasting' ? 'manual' : 'target')
})

it.each([true, false])(
  'holds a reviewed coast at 1× until the pilot raises the cap (paused %s)',
  (paused) => {
    const r = rig()
    script([coast(1e6)])
    r.engage(other)
    r.until(() => r.t.nav.warp === 100_000)
    if (paused) r.dispatch({ type: 'pause' })
    const { fuel } = r.ship
    const { until } = r.display()

    // Browsing alone keeps the pilot's clock and the program's original limit.
    r.play.prepareJump()
    r.dispatch({ type: 'panel', panel: 'galaxy' })
    r.dispatch({ type: 'panel', panel: 'flight' })
    expect(r.run().flight).toMatchObject({ paused, warp: 100_000, rails: true })
    expect(r.display().cap).toBe(100_000)

    r.dispatch({ type: 'panel', panel: 'galaxy' })
    const time = r.now()
    r.play.prepareJump()
    expect(r.run(60).flight).toMatchObject({ paused: true, time, warp: 1, rails: false })
    expect(r.play.preview()).toMatchObject({ paused: false, time, warp: 1, rails: false })
    r.dispatch({ type: 'panel', panel: 'flight' })
    expect(r.run().flight).toMatchObject({ paused: false, warp: 1, rails: false })
    expect(r.now() - time).toBeCloseTo(dt, 6)
    r.run(119)
    expect(r.now() - time).toBeCloseTo(2, 6)
    expect(r.display()).toMatchObject({
      engaged: true,
      phase: 'coasting',
      request: other,
      until,
      cap: 1,
    })
    expect(r.ship.fuel).toBe(fuel)
    expect(r.game.journal.cooldown).toBe(0)

    r.dispatch({ type: 'faster' })
    expect(r.run(60).flight.warp).toBe(2)
    expect(r.now() - time).toBeCloseTo(4, 6)
    r.play.dispose()
  },
)

function longFlight() {
  const r = rig()
  script([coast(4e6), burn(15)])
  r.engage(other)
  r.until(() => r.display().fastCoast === 'available')
  return r
}

it('fast-forwards by repeating normal coast steps, including the visit log, only on request', () => {
  const r = longFlight()
  const plain = longFlight()
  const visits = vi.fn()
  const advance = () => pacedSteps(r.t, r.play.step, visits, dt)
  advance()
  expect(visits).toHaveBeenCalledTimes(1)
  expect(r.t.nav.warp).toBe(100_000)
  r.dispatch({ type: 'faster' })
  expect(r.display().fastCoast).toBe('active')
  advance()
  const bounded = visits.mock.calls.length - 1
  expect(bounded).toBeGreaterThan(1)
  expect(bounded).toBeLessThan(96)
  // Coarse clocks cannot leave a phone processing ticks indefinitely.
  vi.mocked(performance.now).mockReturnValue(clock)
  advance()
  expect(visits).toHaveBeenCalledTimes(1 + bounded + 96)
  expect(r.t.autopilot!.stats.fastCoastSteps).toBe(bounded + 94)
  plain.run(visits.mock.calls.length)
  expect(r.now()).toBe(plain.now())
  expect(r.ship).toEqual(plain.ship)
  r.dispatch({ type: 'slower' })
  visits.mockClear()
  advance()
  expect(visits).toHaveBeenCalledTimes(1)
  expect(r.t.nav.warp).toBe(100_000)
  expect(r.display().fastCoast).toBe('available')
  r.dispatch({ type: 'slower' })
  advance()
  expect(r.display().fastCoast).toBeUndefined()
  expect(r.t.nav.warp).toBe(10_000)
  r.play.dispose()
  plain.play.dispose()
})

it('stops batching before the next burn and flies the remaining coast and ignition normally', () => {
  const r = longFlight()
  const end = r.display().until!
  r.dispatch({ type: 'faster' })
  vi.mocked(performance.now).mockReturnValue(clock)
  for (let i = 0; i < 30 && r.display().fastCoast === 'active'; i++)
    pacedSteps(r.t, r.play.step, undefined, dt)
  expect(r.display().fastCoast).toBe('armed')
  const before = r.now()
  expect(end - before).toBeGreaterThan(198_000)
  expect(end - before).toBeLessThanOrEqual(200_000)
  pacedSteps(r.t, r.play.step, undefined, dt)
  expect(r.now() - before).toBeCloseTo(100_000 * dt, 5)
  r.until(() => r.display().phase === 'burning')
  expect(r.t.nav.warp).toBe(1)
  const alignment = r.now()
  pacedSteps(r.t, r.play.step, undefined, dt)
  expect(r.now() - alignment).toBeCloseTo(dt, 5)
  expect(r.display().fastCoast).toBe('armed')
  r.dispatch({ type: 'slower' })
  expect(r.display().fastCoast).toBeUndefined()
  expect(r.display().cap).toBe(100_000)
  expect(r.message()).toContain('Fast coasts off')
  r.until(() => !r.display().engaged)
  expect(r.t.autopilot!.stats.burns).toBe(1)
  expect(r.display().fastCoast).toBeUndefined()
  r.play.dispose()
})

it('responds to pause, review and pilot input before taking another fast step', () => {
  const r = longFlight()
  const advance = () => pacedSteps(r.t, r.play.step, undefined, dt)
  r.dispatch({ type: 'faster' })
  const before = r.now()
  r.dispatch({ type: 'pause' })
  advance()
  expect(r.now()).toBe(before)
  r.dispatch({ type: 'pause' })
  r.dispatch({ type: 'panel', panel: 'galaxy' })
  r.play.prepareJump()
  r.dispatch({ type: 'panel', panel: 'flight' })
  advance()
  expect(r.display().fastCoast).toBeUndefined()
  expect(r.now() - before).toBeCloseTo(dt, 5)
  r.dispatch({ type: 'warp', factor: 100_000 })
  advance()
  r.dispatch({ type: 'faster' })
  expect(r.display().fastCoast).toBe('active')
  const takeOver = r.now()
  r.keys.roll = 1
  advance()
  expect(r.now() - takeOver).toBeCloseTo(dt, 5)
  expect(r.display().engaged).toBe(false)
  expect(r.display().fastCoast).toBeUndefined()
  expect(r.t.nav.warp).toBe(1)
  r.play.dispose()
})

it('treats the warp keys as a ceiling', () => {
  const r = rig()
  script([coast(1e9)])
  r.engage()
  r.until(() => r.t.nav.warp === 100_000)
  const press = (action: Parameters<typeof r.dispatch>[0]) => {
    r.dispatch(action)
    r.run(2)
    expect(r.display().engaged).toBe(true)
    return r.t.nav.warp
  }
  expect(press({ type: 'slower' })).toBe(10_000)
  expect(r.message()).toBe('Autopilot · warp up to 10000×')
  expect(press({ type: 'warp', factor: 10 })).toBe(10)
  expect(press({ type: 'warp', factor: 27 })).toBe(10)
  expect([1, 2, 3, 4].map(() => press({ type: 'slower' }))).toEqual([5, 2, 1, 1])
  expect(r.message()).toBe('Autopilot · stays at 1×')
  const time = r.now()
  r.run(60)
  expect(r.now() - time).toBeCloseTo(1, 6)
  expect(press({ type: 'faster' })).toBe(2)
  expect(press({ type: 'warp', factor: 100_000 })).toBe(100_000)
  expect(press({ type: 'faster' })).toBe(100_000)
  r.dispatch({ type: 'pause' })
  r.dispatch({ type: 'slower' })
  expect(r.message()).toBe('Warp unavailable')
})

it('obeys the atmosphere and flies on once clear of it', () => {
  const r = rig()
  Object.assign(r.ship.position, { x: earth.radius + 130_000, y: 0, z: 0 })
  Object.assign(r.ship.velocity, { x: -200, y: 8200, z: 0 })
  r.t.synchronize()
  script([coast(5000)])
  r.engage()
  const seen = new Set<string>()
  const notes = r.until(() => {
    const air = r.t.inGas()
    if (air) expect(r.t.nav.warp).toBe(1)
    seen.add(air + ' ' + (r.t.nav.warp > 1))
    return seen.has('true false') && !air && r.t.nav.warp >= 1000
  }, 60_000)
  expect(r.display().engaged).toBe(true)
  expect(notes.filter((note) => note.startsWith('Back to'))).toEqual(['Back to 1× · atmosphere'])
}, 20_000)

it.each<[string, Answer[], string]>([
  ['invalid coast', [coast(NaN)], 'invalid coast'],
  ['endless coast', [coast(Infinity)], 'invalid coast'],
  ['coast into the past', [coast(-1)], 'invalid coast'],
  ['no progress', Array<Answer>(50).fill(coast(0.001)), 'no progress'],
  ['wrong limit', [burn(10, 60, 2)], 'invalid burn'],
  ['burn in the past', [burn(10, -5)], 'invalid burn'],
  [
    'wrong frame',
    [
      (s) => {
        const leg = (burn(10) as (s: Situation) => AutopilotLeg)(s)
        if (leg.kind === 'burn') leg.before.position.x += 3.8e8
        return leg
      },
    ],
    'different state',
  ],
  ['unknown leg', [{ kind: 'dance' } as never], 'unknown leg'],
  ['missing leg', [() => undefined as never], 'undefined'],
  [
    'program error',
    [
      () => {
        throw RangeError('Radial orbit')
      },
    ],
    'Radial orbit',
  ],
  [
    'bad throttle',
    [steering(9, 'done', { controls: { ...zeroControls(), throttle: 2 } }).leg],
    'invalid steering',
  ],
  ['bad target', [steering(9, 'done', { target: { x: NaN, y: 0, z: 0 } }).leg], 'steering'],
  ['long step', [steering(9, 'done', { seconds: 1 }).leg], 'invalid steering'],
  ['empty steering', [steering(0, 'flying' as never).leg], 'no steering'],
])('hands back control after a fault, never a crash: %s', (_, legs, text) => {
  const r = rig()
  script(legs)
  r.engage()
  r.until(() => !r.display().engaged, 2000)
  expect(r.message()).toMatch(/^Autopilot fault · /)
  expect(r.message()).toContain(text)
  expect(r.t.nav).toMatchObject({ nodes: [], warp: 1, controls: zeroControls() })
  const time = r.now()
  r.run(60)
  expect(r.now() - time).toBeCloseTo(1, 6)
})

it('gives up on a search that never answers, flying on at 1× meanwhile', () => {
  const r = rig()
  script([], { steps: Infinity })
  r.engage()
  const time = r.now()
  r.run(600)
  expect(r.now() - time).toBeCloseTo(10, 6)
  expect(r.display().phase).toBe('planning')
  expect(r.t.autopilot!.stats.worstMs).toBeLessThan(3)
  r.until(() => !r.display().engaged, 40_000)
  expect(r.message()).toBe('Autopilot fault · no answer')
  // Ten simulated minutes of real 1× ticks take several seconds.
}, 60_000)

it('estimates again after handing back a burn in the open dialog', () => {
  const r = rig()
  const { quoted } = script([burn(40)])
  r.engage()
  r.until(() => r.display().phase === 'burning')
  r.dispatch({ type: 'panel', panel: 'autopilot' })
  r.dispatch({ type: 'quote', request })
  r.run()
  r.dispatch({ type: 'disengage' })
  expect(r.message()).toBe('Autopilot off · you have control')
  expect(r.play.read().panel).toBe('autopilot')
  expect(r.t.nav.paused).toBe(true)
  r.dispatch({ type: 'quote', request })
  r.run()
  // Asked again because the map changed. Its own burn was never the pilot's.
  expect(quoted.map((s) => s.nodes.length)).toEqual([0, 0])
  expect(r.display().draft?.state).toBe('ready')
})

it('replaces a running program, its burn and its ceiling', () => {
  const r = rig()
  script([burn(40)])
  r.engage()
  r.until(() => r.display().phase === 'burning')
  r.dispatch({ type: 'warp', factor: 1 })
  const { asked } = script([coast(1e6)])
  r.engage(other)
  expect(r.message()).toBe('Autopilot engaged · steer to take over')
  expect(r.display()).toMatchObject({ phase: 'planning', request: other })
  expect(r.t.planning.display.guidance).toBeNull()
  r.until(() => r.t.nav.warp === 100_000)
  expect(asked[0]!.nodes).toEqual([])
  expect(r.t.autopilot!.stats).toMatchObject({ programs: 2, burns: 0 })
})

it('clears a waiting manual plan and says so', () => {
  const r = rig()
  script([coast(1e6)])
  r.dispatch({ type: 'panel', panel: 'orbit' })
  r.dispatch({
    type: 'burn',
    nodes: [{ time: r.now() + 2000, prograde: 5, normal: 0, radial: 0 }],
  })
  r.dispatch({ type: 'panel', panel: 'flight' })
  r.engage()
  expect(r.message()).toBe('Autopilot engaged · burn plan cleared · steer to take over')
  expect(r.t.nav.nodes).toEqual([])
  const time = r.now()
  r.run(60)
  expect(r.now()).toBeGreaterThan(time + 2000)
  expect(r.display().phase).toBe('coasting')
})

it('targets the destination only once the program engages', () => {
  const r = rig()
  script([coast(1e6)])
  const nodes = [{ time: r.now() + 2000, prograde: 5, normal: 0, radial: 0 }]
  const before = r.t.nav.target
  r.dispatch({ type: 'panel', panel: 'orbit' })
  r.dispatch({ type: 'burn', nodes })
  // Refused here: neither the target nor the pilot's plan changes.
  r.dispatch({ type: 'engage', request, target: 'mars' })
  expect(r.t.nav.target).toBe(before)
  expect(r.t.nav.nodes).toEqual(nodes)
  r.dispatch({ type: 'panel', panel: 'flight' })
  r.dispatch({ type: 'engage', request, target: 'mars' })
  expect(r.display().engaged).toBe(true)
  expect(r.t.nav.target).toBe('mars')
  expect(r.message()).toBe('Autopilot engaged · burn plan cleared · steer to take over')
})

it('leaves a burn armed by the pilot in charge', () => {
  const r = rig()
  programs.create = createFlightPlan
  const nodes = [{ time: r.now() + 3000, prograde: 20, normal: 0, radial: 0 }]
  r.dispatch({ type: 'panel', panel: 'orbit' })
  r.dispatch({ type: 'burn', nodes })
  r.dispatch({ type: 'panel', panel: 'flight' })
  r.engage({ program: 'plan' })
  r.until(() => r.t.nav.warp > 1)
  r.dispatch({ type: 'panel', panel: 'orbit' })
  // Nothing to arm yet. A refusal changes nothing.
  r.dispatch({ type: 'execute' })
  expect(r.message()).toContain('current projection')
  expect(r.display().phase).toBe('coasting')
  drain(r)
  r.dispatch({ type: 'execute' })
  expect(r.message()).toBe('Burn armed · alignment and thrust at 1×')
  expect(r.display().engaged).toBe(false)
  expect(r.t.planning.display).toMatchObject({ coasting: true, guidance: { phase: 'waiting' } })
  expect(r.ship.hold).toBe('manual')
  r.until(() => !r.t.planning.display.coasting)
  expect(r.t.nav.warp).toBe(1)
  expect(r.t.planning.display.guidance?.phase).toBe('aligning')
  expect(r.ship.hold).toBe('target')
  r.run(300)
  expect(r.t.planning.display.guidance?.phase).toBe('aligning')
  expect(r.t.nav.nodes).toEqual(nodes)
})

it('lets go of a flight whose own physics failed', () => {
  const r = rig()
  script([burn(40)])
  r.engage()
  r.until(() => r.display().phase === 'burning')
  vi.spyOn(r.dynamics, 'advance').mockImplementationOnce(() => {
    throw RangeError('Orbital step budget exhausted')
  })
  expect(() => r.play.step(dt)).toThrow('budget')
  expect(r.display().engaged).toBe(false)
  expect(r.t.planning.display.guidance).toBeNull()
  expect(r.t.nav.nodes).toEqual([])
})

it('is honest about fuel and late burns', () => {
  const r = rig()
  script([burn(6200, 400)])
  r.engage()
  r.until(() => !r.display().engaged)
  expect(r.message()).toBe('Autopilot off · Not enough fuel for this burn')
  // Turning to it costs a little from the same tank.
  r.ship.fuel = 100
  r.t.refresh(0)
  script([burn(r.ship.deltaV - 1e-4)])
  r.engage()
  r.until(() => !r.display().engaged)
  expect(r.message()).toMatch(/^Autopilot off · (Out of|Not enough) fuel/)
  r.ship.fuel = 18000
  r.t.refresh(0)
  script([burn(-10, 12)])
  r.engage()
  r.until(() => !r.display().engaged)
  expect(r.message()).toBe('Autopilot off · Too late to align for the burn')
  expect(r.t.nav.nodes).toEqual([])
})

it('stops with the flight on contact', () => {
  const r = rig()
  script([steering(1e6).leg])
  r.engage()
  r.until(() => r.display().phase === 'steering')
  Object.assign(r.ship.position, { x: earth.radius + 0.03, y: 0, z: 0 })
  Object.assign(r.ship.velocity, { x: -20, y: 10, z: 0 })
  r.t.synchronize()
  r.run()
  expect(r.t.contact).toBe(true)
  expect(r.display().engaged).toBe(false)
  expect(r.message()).toContain('Surface contact')
  expect(r.t.nav.controls).toEqual(zeroControls())
})

it('saves a coasting flight without any autopilot node, and no burning one', () => {
  vi.stubGlobal('document', { hidden: false })
  const r = rig()
  const passage = {
    system,
    time: r.now(),
    ship: r.ship,
    voyage: { authority: { mode: 'sol', seed: 1, generatorVersion: 1, homeId: 'sun' } },
  } as Passage
  const log = trackFlight(passage, r.game, r.t, r.play)
  log.adopt()
  script([coast(3000), burn(40), steering(1e6).leg])
  r.engage()
  r.until(() => r.display().phase === 'coasting' && r.t.nav.warp > 1)
  r.dispatch({ type: 'pause' })
  log.observe()
  expect(log.problem()).toBe('')
  expect(log.snapshot().voyage.snapshot).toMatchObject({ nodes: [], ship: { hold: 'manual' } })
  r.dispatch({ type: 'pause' })
  for (const phase of ['burning', 'steering']) {
    r.until(() => r.display().phase === phase)
    expect(log.problem()).toBe('Disengage the autopilot first')
    expect(() => log.snapshot()).toThrow('Disengage')
  }
  r.dispatch({ type: 'disengage' })
  expect(log.problem()).toBe('')
  log.dispose()
  vi.unstubAllGlobals()
})

it('never counts as a manual approach for Earth Return', () => {
  const r = rig()
  const owner = { ship: r.ship, t: r.t } as Parameters<typeof prefix>[0]
  const source = () => ({ ticks: r.t.stats().ticks }) as Parameters<typeof prefix>[1]
  const lifetime = new AbortController()
  watch(owner, lifetime.signal)
  r.run(3)
  r.t.pause(true)
  expect(prefix(owner, source())).toHaveLength(21)
  r.t.pause(false)
  script([coast(1e6)])
  r.engage()
  r.dispatch({ type: 'warp', factor: 1 })
  r.run(3)
  expect(r.ship.hold).toBe('manual')
  r.dispatch({ type: 'disengage' })
  r.t.pause(true)
  expect(() => prefix(owner, source())).toThrow('No continuous manual approach')
  lifetime.abort()
})

it('flies the pilot plan in order and leaves what it did not fly', () => {
  const r = rig()
  programs.create = createFlightPlan
  const start = r.now()
  const nodes = [
    { time: start + 1500, prograde: 60, normal: 0, radial: 0 },
    { time: start + 4200, prograde: 20, normal: 30, radial: -10 },
    { time: start + 9000, prograde: -40, normal: 0, radial: 5 },
  ]
  r.dispatch({ type: 'panel', panel: 'orbit' })
  r.dispatch({ type: 'burn', nodes })
  drain(r, 50_000)
  // The chart's own patched-conic forecast is the independent reference.
  const path = r.play.read().flight.trajectory!.points
  const after = path.findLast((p) => p.time === nodes[1]!.time)!
  r.dispatch({ type: 'panel', panel: 'autopilot' })
  r.dispatch({ type: 'quote', request: { program: 'plan' } })
  r.run()
  expect(
    r
      .display()
      .draft?.quote?.legs.slice(0, -1)
      .map((leg) => leg.time),
  ).toEqual(nodes.map((n) => n.time))
  r.engage({ program: 'plan' })
  expect(r.message()).toBe('Autopilot engaged · steer to take over')
  r.run(2)
  expect(r.t.nav.nodes).toEqual(nodes)
  const notes = r.until(() => r.t.autopilot!.stats.burns === 2)
  expect(notes).toContain('Burn 1 of 3 · burn complete')
  expect(notes.filter((note) => note.includes('replan') || note.startsWith('Back'))).toEqual([])
  r.until(() => r.t.nav.warp > 1)
  expect(r.t.nav.nodes).toEqual(nodes.slice(2))
  const reached = kepler(r.ship, earth.mu, after.time - r.now())
  const miss = Math.hypot(
    reached.velocity.x - after.velocity.x,
    reached.velocity.y - after.velocity.y,
    reached.velocity.z - after.velocity.z,
  )
  expect(miss).toBeLessThan(3)
  r.dispatch({ type: 'disengage' })
  expect(r.t.nav.nodes).toEqual(nodes.slice(2))
  r.engage({ program: 'plan' })
  r.until(() => !r.display().engaged)
  expect(r.message()).toBe('Burn plan complete · 1 burn')
  expect(r.t.nav.nodes).toEqual([])
  expect(r.now()).toBeGreaterThan(nodes[2]!.time)
  expect(r.now()).toBeLessThan(nodes[2]!.time + 60)
})

it('never offers its own burn on the map as the pilot plan', () => {
  const r = rig()
  const { asked, quoted } = script([burn(40, 90)])
  r.engage()
  r.until(() => r.display().phase === 'burning')
  expect(r.t.nav.nodes).toHaveLength(1)
  expect(asked.every((s) => s.nodes.length === 0)).toBe(true)
  // An estimate of any program sees no burn of the pilot's.
  r.dispatch({ type: 'panel', panel: 'autopilot' })
  r.dispatch({ type: 'quote', request: { program: 'plan' } })
  r.run()
  expect(quoted.at(-1)!.nodes).toEqual([])
  r.dispatch({ type: 'panel', panel: 'flight' })
  // Nor can the plan take over with only that burn to fly.
  r.engage({ program: 'plan' })
  expect(r.message()).toBe('Add a burn first')
  expect(r.display()).toMatchObject({ engaged: true, request, phase: 'burning' })
  expect(r.t.planning.display.guidance?.phase).toBe('aligning')
  // The orbit chart shows that burn. Execute explains whose it is.
  r.dispatch({ type: 'panel', panel: 'orbit' })
  r.dispatch({ type: 'execute' })
  expect(r.message()).toBe('The autopilot is flying this burn · Disengage to plan your own')
  r.dispatch({ type: 'panel', panel: 'flight' })
  expect(r.display()).toMatchObject({ engaged: true, phase: 'burning' })
  r.until(() => !r.display().engaged)
  expect(r.t.autopilot!.stats.burns).toBe(1)
})
