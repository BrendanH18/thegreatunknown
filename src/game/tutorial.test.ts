import { expect, it, vi } from 'vitest'
import { defaultSettings } from '../core'
import type { Journal, Mode, Session } from '../core/contracts'
import { createActions } from '../flight/actions'
import { arrive } from '../flight/arrival'
import type { LessonCampaign } from '../flight/lesson'
import { createTicks } from '../flight/ticks'
import { createForecast, createOrbitStepper } from '../physics'
import { createPilot } from '../ship'
import { solarSystem } from '../universe'
import { firstOrbit } from './firstOrbit'
import { complete } from './guide'
import { createProgression } from './index'
import { createTutorial, type LessonSignals } from './tutorial'

function setup(mode: Mode = 'sol', saved?: Journal, fuel?: number, campaign?: LessonCampaign) {
  const system = solarSystem()
  const { ship, time } = arrive(
    system.bodies.find((b) => b.id === 'earth')!,
    false,
  )
  if (fuel !== undefined) ship.fuel = fuel
  const surface = { height: () => 0 }
  const { dynamics, beginPrediction } = createForecast(system, surface)
  const ticks = createTicks(
    ship,
    time,
    dynamics,
    createOrbitStepper(system, surface),
    createPilot(),
    0,
    beginPrediction,
    undefined,
    undefined,
    system,
    { createLanding: null },
  )
  const game = createProgression(mode, 1, saved)
  const inert = { stats: () => ({}), dispose() {} }
  const player = createActions(ticks, {
    input: { ...inert, read() {}, rebind() {} },
    audio: { ...inert, async unlock() {}, cue() {}, update() {} },
    settings: defaultSettings(),
    isolated: false,
    ...(campaign && { campaign }),
    game,
    store: () => false,
    focus() {},
    diagnostics: () => ({}),
  })
  const guide = createTutorial()
  const sample = () => player.present(1, 0)
  const signals: LessonSignals = { scanning: false, draft: null, canExecute: false }
  const read = (s = sample(), override: Partial<LessonSignals> = {}) =>
    guide.observe(s, { ...signals, ...override })?.stage
  const act = player.dispatch
  function advance(n: number) {
    for (let i = 0; i < n; i++) {
      player.step(1 / 60)
      player.present(1, 1 / 60)
    }
  }
  function ready() {
    for (let i = 0; i < 2000; i++) {
      const s = sample()
      if (s.planner?.state === 'ready') return s
    }
    throw Error('No forecast')
  }
  const dispose = () => {
    guide.dispose()
    player.dispose()
  }
  return { guide, read, sample, act, advance, ready, dispose, ticks, render: player.lesson }
}

function surveyed(): Journal {
  return {
    ...createProgression('sol', 1).journal,
    discoveries: [{ bodyId: 'earth', first: true, name: 'Terra', time: 0 }],
    data: 4,
    resources: 2,
    sampled: ['earth'],
    visited: ['earth'],
  }
}

it('uses committed progress, handles interrupted scans and never issues a flight command', () => {
  const { guide, read, act, advance, sample, dispose } = setup()
  expect(read()).toBeUndefined()
  guide.replay()
  expect(read()).toBe('scan')
  act({ type: 'scan' })
  expect(read(sample(), { scanning: true })).toBe('scanning')
  advance(60)
  expect(read()).toBe('scanning')
  act({ type: 'target', id: 'moon' })
  expect(read()).toBe('target')
  act({ type: 'target', id: 'earth' })
  act({ type: 'scan' })
  advance(30)
  act({ type: 'pause' })
  expect(read()).toBe('pause')
  act({ type: 'pause' })
  expect(read()).toBe('scan')
  act({ type: 'scan' })
  advance(240)
  expect(read()).toBe('collect')
  guide.dismiss()
  expect(read()).toBeUndefined()
  guide.replay()
  expect(read()).toBe('collect')
  act({ type: 'collect' })
  expect(read()).toBe('orbit')
  expect(sample().flight.nodes).toEqual([])
  dispose()
  guide.replay()
  expect(guide.stats().enabled).toBe(false)
})

it('resumes a renamed discovery, skips completed and non-Sol journeys and refuses risky conditions', () => {
  for (const mode of ['unknown', 'sandbox'] as const) {
    const run = setup(mode)
    run.guide.replay()
    expect(run.read()).toBeUndefined()
    run.dispose()
  }
  const run = setup('sol', { ...surveyed(), resources: 0, sampled: [] })
  run.guide.replay()
  expect(run.read()).toBe('collect')
  run.dispose()
  const { guide, read, sample, dispose } = setup('sol', surveyed())
  guide.replay()
  const s = sample()
  const f = s.flight
  const ship = f.ship
  expect(read()).toBe('orbit')
  expect(read({ ...s, flight: { ...f, ship: { ...ship, deltaV: 19 } } })).toBe('fuel')
  for (const change of [
    { density: 1 },
    { orbit: { ...f.orbit, periapsis: f.primary.body.radius } },
    { ship: { ...ship, integrity: 0 } },
  ])
    expect(read({ ...s, flight: { ...f, ...change } })).toBe('unsafe')
  expect(read({ ...s, flight: { ...f, warp: 10 } })).toBe('coast')
  expect(read({ ...s, journal: { ...s.journal, objective: complete } })).toBeUndefined()
  dispose()
})

it('leaves a dry pilot unarmed and refuses a stale add across chart epochs', () => {
  const dry = setup('sol', surveyed(), 0)
  expect(dry.guide.invitation(dry.sample())).toBeNull()
  dry.guide.replay()
  expect(dry.sample().flight.ship.deltaV).toBe(0)
  expect(dry.read()).toBe('fuel')
  dry.act({ type: 'panel', panel: 'orbit' })
  expect(dry.read(dry.ready())).toBe('fuel')
  dry.dispose()

  const run = setup('sol', surveyed())
  run.guide.replay()
  run.act({ type: 'panel', panel: 'orbit' })
  const s = run.ready()
  const draft = { time: s.flight.time + 60, prograde: 10, normal: 0, radial: 0 }
  expect(run.read({ ...s, flight: { ...s.flight, trajectory: null } }, { draft })).toBe('invalid')
  expect(run.read(s, { draft })).toBe('add')
  run.act({ type: 'panel', panel: 'flight' })
  run.advance(60)
  run.act({ type: 'panel', panel: 'orbit' })
  run.act({ type: 'burn', nodes: [{ ...draft, time: run.sample().flight.time + 60 }] })
  expect(run.read(run.ready(), { event: 'added', canExecute: true })).toBe('busy')
  run.dispose()
})

function plan() {
  const run = setup('sol', surveyed())
  const { guide, act, read, ready } = run
  guide.replay()
  act({ type: 'panel', panel: 'orbit' })
  const s = ready()
  const draft = { time: s.flight.time + 60, prograde: 10, normal: 0, radial: 0 }
  expect(read(s)).toBe('edit')
  expect(read(s, { draft: { ...draft, normal: 1 } })).toBe('correct')
  expect(read(s, { draft })).toBe('add')
  act({ type: 'burn', nodes: [draft] })
  expect(read(ready(), { event: 'added', canExecute: true })).toBe('compare')
  expect(read(run.sample(), { event: 'compared', canExecute: true })).toBe('consent')
  expect(run.sample().planner?.guidance).toBeNull()
  return run
}

it('never adopts a loaded, stale, dirty, conflicting or partial plan', () => {
  const run = plan()
  const s = run.sample()
  const f = s.flight
  const n = f.nodes[0]!
  // Editing a reviewed burn offers Update without arming or confirming it.
  expect(run.read(s, { canExecute: true, draft: n })).toBe('update')
  expect(run.guide.stats().armed).toBe(false)
  run.dispose()
  for (const kind of [
    'truncated',
    'stale',
    'wrong',
    'uncovered',
    'extra',
    'edited',
    'surface',
    'disabled',
  ] as const) {
    const candidate = plan()
    const current = candidate.sample()
    const forecast = current.planner!
    const flight = current.flight
    const node = flight.nodes[0]!
    const points = flight.trajectory!.points
    const override: Partial<Session> = {
      truncated: { planner: { ...forecast, state: 'truncated' as const } },
      stale: { flight: { ...flight, time: flight.time + 1 } },
      wrong: { flight: { ...flight, nodes: [{ ...node, radial: 1 }] } },
      uncovered: {
        flight: { ...flight, trajectory: { points: points.slice(0, 2), closest: null } },
      },
      extra: { flight: { ...flight, nodes: [node, node] } },
      edited: {
        flight: {
          ...flight,
          trajectory: {
            points: points.map((p, i) =>
              p.time === node.time && points[i - 1]?.time === node.time ? points[i - 1]! : p,
            ),
            closest: null,
          },
        },
      },
      surface: { planner: { ...forecast, reason: 'surface' } },
      disabled: {},
    }[kind]
    expect(candidate.read({ ...current, ...override }, { canExecute: kind !== 'disabled' })).toBe(
      ['stale', 'wrong', 'extra'].includes(kind) ? 'busy' : 'invalid',
    )
    candidate.guide.replay()
    expect(candidate.read(current, { canExecute: true })).toBe('busy')
    candidate.dispose()
  }
})

it('a partial firing, lost terminal edge or manual takeover never completes the lesson', () => {
  for (const end of ['abort', 'missing', 'manual']) {
    const { act, advance, sample, read, dispose } = plan()
    act({ type: 'execute' })
    expect(read(sample(), { event: 'armed' })).toBe('countdown')
    advance(3600)
    expect(read()).toBe('firing')
    if (end === 'abort') act({ type: 'abortBurn' })
    else if (end === 'manual') act({ type: 'control', axis: 'pitch', value: 1 })
    advance(60)
    expect(sample().flight.nodes).toHaveLength(0)
    expect(read()).toBe('stopped')
    expect(read(sample(), { event: 'complete' })).toBe('stopped')
    dispose()
  }
}, 15000)

it('dismissing during countdown leaves guidance and Abort under pilot control', () => {
  const { act, read, guide, sample, dispose } = plan()
  act({ type: 'execute' })
  expect(read(sample(), { event: 'armed' })).toBe('countdown')
  guide.dismiss()
  expect(read()).toBeUndefined()
  expect(sample().planner?.guidance).toBeTruthy()
  guide.replay()
  expect(read()).toBe('busy')
  act({ type: 'abortBurn' })
  expect(sample().planner?.guidance).toBeNull()
  expect(read()).toBe('busy')
  dispose()
})

// Use the same terminal edge as I121. A pending draft or a HUD message
// cannot stand in for a firing sample, the pilot result or committed fuel.
function fly(interrupt: boolean) {
  const run = plan()
  const { act, advance, read, sample, ticks } = run
  const initial = ticks.current().ship.fuel
  act({ type: 'execute' })
  expect(read(sample(), { event: 'armed' })).toBe('countdown')
  advance(3600)
  expect(read()).toBe('firing')
  if (interrupt) act({ type: 'abortBurn' })
  for (let i = 0; i < 120 && ticks.planning.display.guidance; i++) advance(1)
  expect(ticks.planning.display.guidance).toBeNull()
  expect(ticks.planning.outcome).toBe(interrupt ? 'stopped' : 'complete')
  const flight = ticks.current()
  expect(flight.ship.fuel).toBeLessThan(initial)
  expect(flight.nodes).toHaveLength(0)
  expect(read({ ...sample(), flight }, { event: ticks.planning.outcome })).toBe(
    interrupt ? 'stopped' : 'check',
  )
  return run
}

const idle: LessonSignals = { scanning: false, draft: null, canExecute: false }

it('updates the invitation from the current journal even without starting a lesson', () => {
  const { render, act, sample, advance, dispose } = setup('sol', undefined, undefined, {
    live: true,
  })
  expect(render!(idle)).toBe('offer')
  act({ type: 'scan' })
  advance(240)
  expect(render!(idle)).toBe('surveyed')
  act({ type: 'collect' })
  sample()
  expect(render!(idle)).toBe('sampled')
  expect(render!(idle, 'dismiss')).toBe('replay')
  expect(render!(idle, 'replay')).toMatchObject({ stage: 'orbit' })
  dispose()
})

it.each([
  [120, true, false],
  [1500, true, false],
  [1500, false, false],
  [1500, true, true],
  [1500, false, true],
] as const)(
  'credits a verified retry after aborting %i ticks in (via lesson button %s, backed out %s)',
  (elapsed, button, backOut) => {
    const { ticks, act, sample, advance, ready, render, dispose } = setup(
      'sol',
      surveyed(),
      undefined,
      { live: true },
    )
    const node = { time: ticks.current().time + 60, prograde: 10, normal: 0, radial: 0 }
    ticks.nav.nodes = [node]
    advance(180)
    expect(render!(idle)).toBe('saved')
    expect(ticks.planning.display.guidance).toBeNull()
    act({ type: 'panel', panel: 'orbit' })
    const editor = { ...idle, canExecute: true }
    expect(render!(idle, 'review')).toMatchObject({ stage: 'computing' })
    ready()
    expect(render!(editor)).toMatchObject({ stage: 'compare' })
    expect(ticks.nav.nodes).toEqual([node])
    expect(ticks.planning.display.guidance).toBeNull()
    act({ type: 'execute' })
    advance(elapsed)
    expect(render!(idle)).toMatchObject({ stage: 'countdown' })
    act({ type: 'abortBurn' })
    expect(render!(idle)).toMatchObject({ stage: 'stopped', plan: 'saved' })
    expect(ticks.nav.nodes).toEqual([node])
    act({ type: 'panel', panel: 'orbit' })
    ready()
    expect(render!(editor)).toMatchObject({ stage: 'review' })
    if (backOut) {
      expect(render!(editor, 'review')).toMatchObject({ stage: 'compare' })
      expect(render!(editor, 'compared')).toMatchObject({ stage: 'consent' })
      act({ type: 'panel', panel: 'flight' })
      advance(120)
      expect(render!(idle)).toMatchObject({ stage: 'stopped', plan: 'saved' })
      expect(ticks.nav.nodes).toEqual([node])
      act({ type: 'panel', panel: 'orbit' })
      ready()
      expect(render!(editor)).toMatchObject({ stage: 'review' })
    }
    if (button) {
      expect(render!(editor, 'review')).toMatchObject({ stage: 'compare' })
      expect(render!(editor, 'compared')).toMatchObject({ stage: 'consent' })
    }
    expect(ticks.planning.display.guidance).toBeNull()
    act({ type: 'execute' })
    advance(3520 - elapsed)
    const result = render!(idle)
    if (!result || typeof result === 'string') throw Error('Missing recovered burn result')
    expect(result.stage).toBe('check')
    expect(result.values.actual - result.values.before).toBeGreaterThan(35000)
    expect(Math.abs(result.values.actual - result.values.predicted)).toBeLessThan(1)
    expect(sample().flight.nodes).toEqual([])
    act({ type: 'panel', panel: 'orbit' })
    ready()
    expect(render!(idle)).toMatchObject({ stage: 'done' })
    dispose()
  },
)

it('does not resume custom, late, unsurveyed, dirty or unverified plans', () => {
  const { guide, read, sample, dispose } = plan()
  const current = sample()
  const flight = current.flight
  const node = flight.nodes[0]!
  const review = { ...idle, event: 'review' as const, canExecute: true }
  for (const nodes of [
    [{ ...node, prograde: 11 }],
    [{ ...node, normal: -1 }],
    [{ ...node, radial: 1 }],
    [{ ...node, time: flight.time + 61 }],
    [node, { ...node, time: node.time + 60 }],
  ]) {
    guide.replay()
    const custom = { ...current, flight: { ...flight, nodes } }
    expect(guide.invitation(custom)).toBe('custom')
    expect(read(custom, review)).toBe('busy')
    expect(custom.flight.nodes).toBe(nodes)
  }
  guide.replay()
  // Ignition precedes node time by about half a second. The node can
  // still be in the editor when the engine can no longer start on time.
  const missed = {
    ...current,
    flight: { ...flight, nodes: [{ ...node, time: flight.time + 0.1 }] },
  }
  expect(guide.invitation(missed)).toBe('custom')
  expect(guide.observe(missed, review)).toMatchObject({
    stage: 'late',
    adjustment: { field: 'time' },
  })
  expect(guide.stats().armed).toBe(false)
  guide.replay()
  const fresh = { ...current, journal: createProgression('sol', 1).journal }
  expect(guide.invitation(fresh)).toBe('custom')
  expect(read(fresh, review)).toBe('busy')
  expect(guide.invitation(current)).toBe('saved')
  expect(read(current, { ...review, draft: node })).toBe('busy')
  expect(read(current, { ...review, canExecute: false })).toBe('invalid')
  expect(read({ ...current, flight: { ...flight, trajectory: null } }, review)).toBe('invalid')
  expect(read({ ...current, flight: { ...flight, time: flight.time + 2 } }, review)).toBe('invalid')
  expect(read({ ...current, flight: { ...flight, density: 1 } }, review)).toBe('unsafe')
  expect(current.planner?.guidance).toBeNull()
  expect(flight.nodes).toEqual([node])
  dispose()
})

it.each([10, 20, 35])(
  'keeps the original node after a %i s reading break and credits only its verified execution',
  (delay) => {
    const { act, advance, ticks, sample, guide, read, ready, dispose } = plan()
    const [node] = ticks.nav.nodes
    const editor = { ...idle, canExecute: true }
    act({ type: 'panel', panel: 'flight' })
    advance(delay * 60)
    expect(guide.observe(sample(), idle)).toMatchObject({ stage: 'busy', plan: 'saved' })
    if (delay === 35) guide.replay()
    act({ type: 'panel', panel: 'orbit' })
    const chart = ready()
    expect(ticks.nav.nodes[0]).toBe(node)
    expect(read(chart, delay === 10 ? editor : { ...editor, event: 'review' })).toBe('compare')
    expect(ticks.planning.display.guidance).toBeNull()
    act({ type: 'execute' })
    expect(read(sample(), { event: 'armed' })).toBe('countdown')
    advance((60 - delay) * 60)
    expect(read()).toBe('firing')
    advance(60)
    expect(ticks.planning.outcome).toBe('complete')
    const result = guide.observe(sample(), { ...idle, event: ticks.planning.outcome })
    expect(result?.stage).toBe('check')
    expect(result!.values.actual - result!.values.before).toBeGreaterThan(35_000)
    expect(ticks.nav.nodes).toHaveLength(0)
    dispose()
  },
)

it('rechecks the paused forecast at 2× and credits a completed burn back at 1×', () => {
  const { act, advance, ticks, read, sample, ready, dispose } = plan()
  act({ type: 'panel', panel: 'flight' })
  advance(120)
  act({ type: 'faster' })
  advance(120)
  expect(sample().flight.warp).toBe(2)
  expect(read()).toBe('busy')
  act({ type: 'panel', panel: 'orbit' })
  expect(read(ready(), { canExecute: true })).toBe('compare')
  act({ type: 'execute' })
  expect(read(sample(), { event: 'armed' })).toBe('countdown')
  expect(ticks.nav.warp).toBe(1)
  advance(54 * 60)
  expect(read()).toBe('firing')
  advance(60)
  expect(read(sample(), { event: ticks.planning.outcome })).toBe('check')
  dispose()
})

it('does not label an execution outside the lesson as an expired node', () => {
  const { act, advance, read, sample, ticks, ready, dispose } = plan()
  expect(read(sample(), { canExecute: false })).toBe('invalid')
  act({ type: 'execute' })
  expect(read(sample(), { event: 'armed' })).toBe('busy')
  advance(62 * 60)
  expect(ticks.planning.outcome).toBe('complete')
  expect(read(sample(), { event: 'complete' })).toBe('orbit')
  act({ type: 'panel', panel: 'orbit' })
  expect(read(ready())).toBe('edit')
  dispose()
})

it('a replacement at the same absolute time needs its own review', () => {
  const { act, read, sample, ready, dispose } = plan()
  const node = sample().flight.nodes[0]!
  act({ type: 'burn', nodes: [] })
  act({ type: 'burn', nodes: [{ ...node }] })
  expect(read(ready(), { canExecute: true })).toBe('busy')
  act({ type: 'execute' })
  expect(read(sample(), { event: 'armed' })).toBe('busy')
  dispose()
})

it('measures the change in apoapsis on replay away from either apsis', () => {
  const { guide, ticks, advance, act, ready, sample, read, dispose } = fly(false)
  guide.replay()
  expect(ticks.warp(100)).toBe(true)
  advance(1200)
  expect(ticks.warp(1)).toBe(true)
  act({ type: 'panel', panel: 'orbit' })
  const flight = ready().flight
  const before = flight.orbit.apoapsis!
  expect(before - flight.orbit.periapsis).toBeGreaterThan(35_000)
  const draft = { time: flight.time + 60, prograde: 10, normal: 0, radial: 0 }
  expect(read(sample(), { draft })).toBe('add')
  act({ type: 'burn', nodes: [draft] })
  expect(read(ready(), { event: 'added', canExecute: true })).toBe('compare')
  act({ type: 'execute' })
  expect(read(sample(), { event: 'armed' })).toBe('countdown')
  advance(3600)
  expect(read()).toBe('firing')
  for (let i = 0; i < 120 && ticks.planning.display.guidance; i++) advance(1)
  const { actual, predicted } = guide.observe(sample(), {
    ...idle,
    event: ticks.planning.outcome,
  })!.values
  expect(actual).toBe(ticks.current().orbit.apoapsis)
  expect(actual - before).toBeGreaterThan(0)
  expect(actual - before).toBeLessThan(25_000)
  expect(Math.abs(actual - predicted)).toBeLessThan(1)
  dispose()
})

it('distinguishes an expired unarmed burn from a successful lesson', () => {
  const { act, read, sample, advance, ready, dispose } = plan()
  act({ type: 'panel', panel: 'flight' })
  advance(61 * 60)
  expect(sample().flight.nodes).toHaveLength(0)
  expect(read()).toBe('expired')
  act({ type: 'panel', panel: 'orbit' })
  expect(read(ready())).toBe('replan')
  expect(read(sample(), { event: 'complete' })).toBe('replan')
  dispose()
})

it('explains a lost alignment even after an armed burn leaves the chart', () => {
  const { act, advance, read, sample, guide, ticks, dispose } = plan()
  act({ type: 'execute' })
  expect(read(sample(), { event: 'armed' })).toBe('countdown')
  advance(59 * 60)
  // Simulate a disturbance after the turn check, without cancelling guidance.
  ticks.ship.angularVelocity.x = 0.4
  advance(2 * 60)
  expect(ticks.planning.outcome).toBe('stopped')
  expect(guide.observe(sample(), idle)).toMatchObject({
    stage: 'expired',
    title: 'Too late to line up',
  })
  // The replacement has its own time, even while its forecast is computing.
  act({ type: 'panel', panel: 'orbit' })
  act({
    type: 'burn',
    nodes: [{ time: ticks.current().time + 60, prograde: 10, normal: 0, radial: 0 }],
  })
  expect(read(sample())).not.toBe('late')
  dispose()
})

it('offers a later time when guidance cannot align before ignition', () => {
  const { act, advance, ticks, ready, render, dispose } = setup('sol', surveyed(), undefined, {
    live: true,
  })
  const time = ticks.current().time
  const node = { time: time + 0.6, prograde: 10, normal: 0, radial: 0 }
  ticks.nav.nodes = [node]
  act({ type: 'panel', panel: 'orbit' })
  ready()
  const editor = { ...idle, canExecute: true }
  expect(render!(editor, 'review')).toMatchObject({ stage: 'compare' })
  act({ type: 'execute' })
  advance(2)
  expect(ticks.nav.paused).toBe(true)
  expect(ticks.current().time).toBe(time)
  expect(ticks.planning.display.guidance).toBeNull()
  expect(render!(editor)).toMatchObject({
    stage: 'late',
    title: 'Not enough time to turn',
    adjustment: { field: 'time', value: 60 },
  })
  const draft = { ...node, time: ticks.current().time + 60 }
  expect(render!({ ...idle, draft })).toMatchObject({ stage: 'update' })
  act({ type: 'burn', nodes: [draft] })
  ready()
  expect(render!(editor)).toMatchObject({ stage: 'compare', values: { actual: 0 } })
  act({ type: 'execute' })
  advance(62 * 60)
  expect(render!(idle)).toMatchObject({ stage: 'check' })
  dispose()
})

it.each(['retime', 'review', 'expire'] as const)(
  'credits a fresh draft after abort and %s without Try again',
  (action) => {
    const { act, advance, ticks, ready, render, dispose } = setup('sol', surveyed(), undefined, {
      live: true,
    })
    const node = { time: ticks.current().time + 60, prograde: 10, normal: 0, radial: 0 }
    ticks.nav.nodes = [node]
    act({ type: 'panel', panel: 'orbit' })
    ready()
    const editor = { ...idle, canExecute: true }
    expect(render!(editor, 'review')).toMatchObject({ stage: 'compare' })
    act({ type: 'execute' })
    advance(120)
    act({ type: 'abortBurn' })
    expect(render!(idle)).toMatchObject({ stage: 'stopped', plan: 'saved' })
    if (action === 'expire') advance(60 * 60)
    act({ type: 'panel', panel: 'orbit' })
    const draft = { ...node, time: ready().flight.time + 60 }
    render!(editor, action === 'review' ? 'review' : undefined)
    expect(render!({ ...idle, draft })).toMatchObject({
      stage: action === 'expire' ? 'add' : 'update',
    })
    act({ type: 'burn', nodes: [draft] })
    ready()
    expect(render!(editor)).toMatchObject({ stage: 'compare' })
    act({ type: 'execute' })
    advance(62 * 60)
    expect(ticks.planning.outcome).toBe('complete')
    expect(render!(idle)).toMatchObject({ stage: 'check' })
    dispose()
  },
)

function openBurnEditor(start: 'first' | 'abort' | 'pause') {
  const remember = vi.fn()
  const run = setup('sol', surveyed(), undefined, {
    live: true,
    firstOrbit: { ...firstOrbit(), remember },
  })
  const { act, advance, ticks, ready, render } = run
  const node = { time: ticks.current().time + 60, prograde: 10, normal: 0, radial: 0 }
  const editor = { ...idle, canExecute: true }
  if (start === 'first') {
    expect(render!(idle, 'replay')).toMatchObject({ stage: 'orbit' })
    act({ type: 'panel', panel: 'orbit' })
    const now = ready().flight.time
    expect(render!(idle)).toMatchObject({ stage: 'edit' })
    return { ...run, remember, editor, node, now }
  }
  ticks.nav.nodes = [node]
  act({ type: 'panel', panel: 'orbit' })
  ready()
  expect(render!(editor, 'review')).toMatchObject({ stage: 'compare' })
  act({ type: 'execute' })
  advance(120)
  if (start === 'abort') act({ type: 'abortBurn' })
  act({ type: 'panel', panel: 'orbit' })
  const now = ready().flight.time
  expect(render!(editor)).toMatchObject({ stage: start === 'abort' ? 'review' : 'frozen' })
  return { ...run, remember, editor, node, now }
}

it.each([false, true])('keeps a mistaken Add separate on replay (armed %s)', (arm) => {
  const { act, advance, ticks, ready, render, dispose, editor, node } = openBurnEditor('first')
  const custom = { ...node, prograde: 20 }
  render!({ ...idle, draft: custom, newBurn: true })
  act({ type: 'burn', nodes: [custom] })
  ready()
  expect(render!(editor)).toMatchObject({ stage: 'correct' })
  const original = ticks.nav.nodes[0]
  expect(render!(editor, 'dismiss')).toBe('replay')
  expect(ticks.nav.nodes[0]).toBe(original)
  expect(ticks.nav.nodes).toEqual([custom])
  expect(render!(editor, 'replay')).toMatchObject({ stage: 'busy', plan: 'custom' })
  if (arm) {
    act({ type: 'execute' })
    advance(120)
    act({ type: 'panel', panel: 'orbit' })
    ready()
    expect(render!(editor)).toMatchObject({ stage: 'busy', plan: 'guiding' })
  }
  expect(render!({ ...idle, draft: node })).toMatchObject({ stage: 'busy' })
  act({ type: 'burn', nodes: [node] })
  ready()
  expect(render!(editor)).toMatchObject({ stage: 'busy', plan: 'saved' })
  expect(render!(editor, 'review')).toMatchObject({ stage: 'compare' })
  expect(ticks.planning.display.guidance).toBeNull()
  dispose()
})

it.each([
  ['first', 'prograde', 20, true],
  ['first', 'time', 65, true],
  ['first', 'prograde', -10, true],
  ['first', 'radial', 3, true],
  ['first', 'prograde', 20, false],
  ['first', 'time', 65, false],
  ['abort', 'time', 120, true],
  ['abort', 'normal', 3, true],
  ['abort', 'prograde', -10, true],
  ['abort', 'normal', 3, false],
  ['pause', 'time', 120, true],
  ['pause', 'normal', 3, true],
  ['pause', 'prograde', -10, true],
  ['pause', 'time', 120, false],
] as const)(
  '%s plan with %s = %i before direct execution (corrected %s)',
  (start, field, value, correct) => {
    const { act, advance, ticks, ready, render, dispose, remember, editor, node, now } =
      openBurnEditor(start)
    const lesson = { ...node, time: now + 60 }
    const custom = { ...lesson, [field]: field === 'time' ? now + value : value }
    render!({ ...idle, draft: custom, newBurn: start === 'first' })
    act({ type: 'burn', nodes: [custom] })
    ready()
    expect(ticks.planning.display.guidance).toBeNull()
    expect(render!(editor)).toMatchObject({ adjustment: { field } })
    expect(ticks.nav.nodes).toEqual([custom])
    if (correct) {
      expect(render!({ ...idle, draft: lesson })).toMatchObject({ stage: 'update' })
      expect(ticks.nav.nodes).toEqual([custom])
      act({ type: 'burn', nodes: [lesson] })
      ready()
      expect(render!({ ...idle, canExecute: false })).toMatchObject({ stage: 'invalid' })
      expect(render!(editor)).toMatchObject({ stage: 'compare' })
    }
    expect(ticks.planning.display.guidance).toBeNull()
    expect(remember).not.toHaveBeenCalled()
    act({ type: 'execute' })
    expect(render!(idle)).toMatchObject({ stage: correct ? 'countdown' : 'busy' })
    advance((!correct && field === 'time' ? value + 2 : 62) * 60)
    expect(ticks.planning.outcome).toBe('complete')
    for (let i = 0; i < 2; i++)
      expect(render!(idle)).toMatchObject({ stage: correct ? 'check' : 'orbit' })
    expect(remember).toHaveBeenCalledTimes(correct ? 1 : 0)
    dispose()
  },
)

it.each([
  ['first', 65, 8, 'execute'],
  ['first', 65, 8, 'custom'],
  ['abort', 65, 8, 'execute'],
  ['pause', 65, 8, 'retime'],
  ['pause', 120, 70, 'execute'],
  ['abort', 120, 70, 'retime'],
  ['abort', 65, 8, 'custom'],
] as const)(
  '%s plan at T+%i, coast %i s and %s via Orbit without Review',
  (start, lead, wait, action) => {
    const { act, advance, ticks, ready, render, dispose, remember, editor, node, now } =
      openBurnEditor(start)
    const custom = action === 'custom'
    const revised = { ...node, time: now + lead, normal: custom ? 3 : 0 }
    render!({ ...idle, draft: revised, newBurn: start === 'first' })
    act({ type: 'burn', nodes: [revised] })
    ready()
    expect(render!(editor)).toMatchObject({ stage: 'correct', adjustment: { field: 'time' } })
    act({ type: 'panel', panel: 'flight' })
    advance(wait * 60)
    expect(render!(idle)).toMatchObject({ plan: custom ? 'custom' : 'saved' })
    act({ type: 'panel', panel: 'orbit' })
    const time = ready().flight.time
    render!(editor)
    if (action === 'retime') {
      const draft = { ...node, time: time + 60 }
      expect(render!({ ...idle, draft })).toMatchObject({ stage: 'update' })
      act({ type: 'burn', nodes: [draft] })
      ready()
      expect(render!(editor)).toMatchObject({ stage: 'compare' })
    }
    expect(remember).not.toHaveBeenCalled()
    act({ type: 'execute' })
    expect(render!(idle)).toMatchObject({ stage: custom ? 'busy' : 'countdown' })
    advance(62 * 60)
    expect(ticks.planning.outcome).toBe('complete')
    expect(render!(idle)).toMatchObject({ stage: custom ? 'orbit' : 'check' })
    expect(remember).toHaveBeenCalledTimes(custom ? 0 : 1)
    dispose()
  },
)

it.each([
  ['abort', 'prograde', 20],
  ['abort', 'time', 65],
  ['steer', 'normal', 3],
  ['edit', 'prograde', 20],
  ['edit', 'time', 65],
  ['coast', 'time', 65],
] as const)(
  'recovers an armed first Add with %s and %s = %i before ignition',
  (action, field, value) => {
    const { act, advance, ticks, ready, render, dispose, remember, editor, node, now } =
      openBurnEditor('first')
    const mistake = { ...node, [field]: field === 'time' ? now + value : value }
    render!({ ...idle, draft: mistake, newBurn: true })
    act({ type: 'burn', nodes: [mistake] })
    ready()
    expect(render!(editor)).toMatchObject({ adjustment: { field } })
    const original = ticks.nav.nodes[0]
    act({ type: 'execute' })
    expect(render!(idle)).toMatchObject({ stage: 'busy', plan: 'guiding' })
    advance(action === 'coast' ? 480 : 120)
    if (action === 'steer') {
      act({ type: 'control', axis: 'pitch', value: 1 })
      advance(1)
      act({ type: 'control', axis: 'pitch', value: 0 })
      advance(5)
    } else if (action !== 'edit') act({ type: 'abortBurn' })
    render!(idle)
    act({ type: 'panel', panel: 'orbit' })
    const time = ready().flight.time
    expect(ticks.nav.nodes[0]).toBe(original)
    if (action === 'coast') {
      expect(mistake.time - time).toBeCloseTo(57)
    } else {
      if (action === 'edit') expect(render!(editor)).toMatchObject({ plan: 'guiding' })
      else
        expect(render!(editor)).toMatchObject({ stage: 'correct', adjustment: { field: 'time' } })
      const draft = { ...node, time: time + 60 }
      render!({ ...idle, draft })
      act({ type: 'burn', nodes: [draft] })
      ready()
    }
    expect(ticks.planning.display.guidance).toBeNull()
    expect(render!(editor)).toMatchObject({ stage: 'compare' })
    expect(remember).not.toHaveBeenCalled()
    act({ type: 'execute' })
    expect(render!(idle)).toMatchObject({ stage: 'countdown' })
    advance(62 * 60)
    expect(ticks.planning.outcome).toBe('complete')
    expect(render!(idle)).toMatchObject({ stage: 'check' })
    expect(remember).toHaveBeenCalledTimes(1)
    dispose()
  },
)

it.each([10, 12])(
  'rechecks a %i m/s update during a paused countdown before granting credit',
  (prograde) => {
    const remember = vi.fn()
    const { act, advance, ticks, ready, render, dispose } = setup('sol', surveyed(), undefined, {
      live: true,
      firstOrbit: { ...firstOrbit(), remember },
    })
    const node = { time: ticks.current().time + 60, prograde: 10, normal: 0, radial: 0 }
    ticks.nav.nodes = [node]
    act({ type: 'panel', panel: 'orbit' })
    ready()
    const editor = { ...idle, canExecute: true }
    expect(render!(editor, 'review')).toMatchObject({ stage: 'compare' })
    act({ type: 'execute' })
    advance(120)
    expect(render!(idle)).toMatchObject({ stage: 'countdown' })
    act({ type: 'panel', panel: 'orbit' })
    const draft = { ...node, time: ready().flight.time + 60, prograde }
    render!({ ...idle, draft })
    act({ type: 'burn', nodes: [draft] })
    ready()
    expect(ticks.planning.display.guidance).toBeNull()
    expect(ticks.nav.nodes).toEqual([draft])
    const updated = render!(editor)
    if (prograde === 10) expect(updated).toMatchObject({ stage: 'compare' })
    expect(remember).not.toHaveBeenCalled()
    act({ type: 'execute' })
    advance(62 * 60)
    expect(ticks.planning.outcome).toBe('complete')
    for (let i = 0; i < 3; i++)
      expect(render!(idle)).toMatchObject({ stage: prograde === 10 ? 'check' : 'orbit' })
    expect(remember).toHaveBeenCalledTimes(prograde === 10 ? 1 : 0)
    dispose()
  },
)

it('can reset an accidental direction edit after Abort and recognises a separate custom flight', () => {
  const { act, advance, ticks, ready, render, dispose } = setup('sol', surveyed(), undefined, {
    live: true,
  })
  const node = { time: ticks.current().time + 60, prograde: 10, normal: 0, radial: 0 }
  ticks.nav.nodes = [node]
  act({ type: 'panel', panel: 'orbit' })
  ready()
  const editor = { ...idle, canExecute: true }
  expect(render!(editor, 'review')).toMatchObject({ stage: 'compare' })
  act({ type: 'execute' })
  advance(80)
  act({ type: 'abortBurn' })
  expect(render!(idle)).toMatchObject({ stage: 'stopped', plan: 'saved' })
  act({ type: 'panel', panel: 'orbit' })
  ready()
  expect(render!(editor)).toMatchObject({ stage: 'review' })
  expect(render!({ ...idle, draft: { ...node, normal: 3 } })).toMatchObject({ stage: 'reset' })
  expect(render!(editor)).toMatchObject({ stage: 'review' })
  const custom = { ...node, prograde: 12 }
  render!({ ...idle, draft: custom })
  act({ type: 'burn', nodes: [custom] })
  ready()
  render!(editor)
  act({ type: 'execute' })
  advance(62 * 60)
  expect(ticks.planning.outcome).toBe('complete')
  expect(render!(idle)).toMatchObject({ stage: 'orbit', values: { actual: 0 } })
  dispose()
})

it.each([0, 20])('credits a single reviewed burn retimed after %i seconds', (delay) => {
  const { act, advance, ticks, ready, render, dispose } = setup('sol', surveyed(), undefined, {
    live: true,
  })
  const node = { time: ticks.current().time + 60, prograde: 10, normal: 0, radial: 0 }
  ticks.nav.nodes = [node]
  act({ type: 'panel', panel: 'orbit' })
  ready()
  const editor = { ...idle, canExecute: true }
  expect(render!(editor, 'review')).toMatchObject({ stage: 'compare' })
  if (delay) {
    act({ type: 'panel', panel: 'flight' })
    advance(delay * 60)
    act({ type: 'panel', panel: 'orbit' })
    ready()
    render!(editor)
  }
  const draft = { ...node, time: ticks.current().time + 45 }
  expect(render!({ ...idle, draft })).toMatchObject({ stage: 'correct' })
  act({ type: 'burn', nodes: [draft] })
  ready()
  expect(render!(editor)).toMatchObject({ stage: 'compare' })
  act({ type: 'execute' })
  advance(47 * 60)
  expect(ticks.planning.outcome).toBe('complete')
  expect(render!(idle)).toMatchObject({ stage: 'check' })
  dispose()
})

it('rechecks a shorter valid lead as it would the same saved node', () => {
  const { act, advance, ticks, ready, render, dispose } = setup('sol', surveyed(), undefined, {
    live: true,
  })
  render!(idle, 'replay')
  act({ type: 'panel', panel: 'orbit' })
  const draft = { time: ready().flight.time + 30, prograde: 10, normal: 0, radial: 0 }
  expect(render!({ ...idle, draft })).toMatchObject({
    stage: 'correct',
    adjustment: { field: 'time' },
  })
  act({ type: 'burn', nodes: [draft] })
  ready()
  expect(render!({ ...idle, canExecute: true })).toMatchObject({ stage: 'compare' })
  act({ type: 'execute' })
  advance(32 * 60)
  expect(ticks.planning.outcome).toBe('complete')
  expect(render!(idle)).toMatchObject({ stage: 'check' })
  dispose()
})

it('clears the turn warning if the pilot removes a late burn before its time', () => {
  const { act, advance, ticks, ready, render, dispose } = setup('sol', surveyed(), undefined, {
    live: true,
  })
  ticks.nav.nodes = [{ time: ticks.current().time + 0.6, prograde: 10, normal: 0, radial: 0 }]
  act({ type: 'panel', panel: 'orbit' })
  ready()
  const editor = { ...idle, canExecute: true }
  expect(render!(editor, 'review')).toMatchObject({ stage: 'compare' })
  act({ type: 'execute' })
  expect(render!(editor)).toMatchObject({ stage: 'late' })
  act({ type: 'burn', nodes: [] })
  ready()
  expect(render!(idle)).toMatchObject({ stage: 'edit' })
  act({ type: 'panel', panel: 'flight' })
  advance(120)
  expect(render!(idle)).toMatchObject({ stage: 'orbit' })
  dispose()
})

it('can plan the suggested replacement once a late node has passed', () => {
  const { act, advance, ticks, ready, render, dispose } = setup('sol', surveyed(), undefined, {
    live: true,
  })
  const node = { time: ticks.current().time + 0.6, prograde: 10, normal: 0, radial: 0 }
  ticks.nav.nodes = [node]
  act({ type: 'panel', panel: 'orbit' })
  ready()
  const editor = { ...idle, canExecute: true }
  expect(render!(editor, 'review')).toMatchObject({ stage: 'compare' })
  act({ type: 'execute' })
  expect(render!(editor)).toMatchObject({ stage: 'late' })
  act({ type: 'panel', panel: 'flight' })
  advance(60)
  expect(ticks.nav.nodes).toHaveLength(0)
  expect(render!(idle)).toMatchObject({ stage: 'expired', title: 'Burn wasn’t armed' })
  act({ type: 'panel', panel: 'orbit' })
  const draft = { ...node, time: ready().flight.time + 60 }
  expect(render!(editor)).toMatchObject({ stage: 'replan' })
  expect(render!({ ...idle, draft })).toMatchObject({ stage: 'add' })
  act({ type: 'burn', nodes: [draft] })
  ready()
  expect(render!(editor)).toMatchObject({ stage: 'compare' })
  act({ type: 'execute' })
  advance(62 * 60)
  expect(ticks.planning.outcome).toBe('complete')
  expect(render!(idle)).toMatchObject({ stage: 'check' })
  dispose()
})

it('prioritises clearing the plan and station after a real fender interruption', () => {
  const { act, advance, ticks, ready, render, dispose } = setup('sol', surveyed(), undefined, {
    live: true,
  })
  const editor = { ...idle, canExecute: true }
  render!(idle, 'replay')
  for (const prograde of [-10, 10]) {
    act({ type: 'panel', panel: 'orbit' })
    const draft = { time: ready().flight.time + 60, prograde, normal: 0, radial: 0 }
    expect(render!({ ...idle, draft })).toMatchObject({ stage: prograde < 0 ? 'correct' : 'add' })
    act({ type: 'burn', nodes: [draft] })
    ready()
    expect(render!(editor)).toMatchObject({ stage: prograde < 0 ? 'revise' : 'compare' })
    act({ type: 'execute' })
    advance(prograde < 0 ? 62 * 60 : 16 * 60)
    if (prograde < 0) expect(render!(idle)).toMatchObject({ stage: 'orbit', values: { actual: 0 } })
  }
  expect(ticks.ports?.display.rebounds).toBeGreaterThan(0)
  expect(ticks.planning.outcome).toBe('stopped')
  expect(render!(idle)).toMatchObject({ stage: 'clearPlan', plan: null })
  act({ type: 'panel', panel: 'orbit' })
  ready()
  expect(render!(editor)).toMatchObject({ stage: 'clearPlan', plan: null })
  act({ type: 'burn', nodes: [] })
  ready()
  expect(render!(idle)).toMatchObject({ stage: 'clearStation', values: { actual: 0 } })
  act({ type: 'panel', panel: 'flight' })
  advance(75 * 60)
  expect(render!(idle)).toMatchObject({ stage: 'stopped', plan: null })
  dispose()
})

it('keeps earned apsides after a second draft, plan, warnings and clear until explicit replay', () => {
  const { guide, act, read, sample, ready, dispose } = fly(false)
  const result = { ...guide.observe(sample(), idle)!.values }
  expect(result.actual - result.before).toBeGreaterThan(35000)
  expect(Math.abs(result.actual - result.predicted)).toBeLessThan(1)
  const coast = sample()
  expect(read({ ...coast, flight: { ...coast.flight, density: 1 } })).toBe('unsafe')
  expect(read()).toBe('check')
  act({ type: 'panel', panel: 'orbit' })
  const s = ready()
  expect(read(s)).toBe('done')
  const draft = { time: s.flight.time + 60, prograde: 10, normal: 0, radial: 0 }
  const fuel = s.flight.ship.fuel
  for (const prograde of [10, 12, 10])
    expect(read(s, { draft: { ...draft, prograde } })).toBe('busy')
  expect(read()).toBe('done')
  expect(read({ ...s, flight: { ...s.flight, density: 1 } })).toBe('unsafe')
  expect(read()).toBe('done')
  act({ type: 'burn', nodes: [draft] })
  expect(read(ready(), { event: 'added', canExecute: true })).toBe('busy')
  expect(read(sample(), { event: 'compared', canExecute: true })).toBe('busy')
  act({ type: 'burn', nodes: [] })
  expect(read(ready())).toBe('done')
  act({ type: 'panel', panel: 'flight' })
  expect(read()).toBe('done')
  expect(guide.observe(sample(), idle)?.values).toEqual(result)
  expect(sample().flight.ship.fuel).toBe(fuel)
  expect(sample().planner?.guidance).toBeNull()
  guide.dismiss()
  expect(read()).toBeUndefined()
  guide.replay()
  expect(read()).toBe('orbit')
  expect(guide.observe(sample(), idle)?.values.actual).toBe(0)
  act({ type: 'panel', panel: 'orbit' })
  expect(read(ready(), { draft })).toBe('add')
  expect(read(sample(), { event: 'complete' })).toBe('edit')
  expect(sample().flight.nodes).toHaveLength(0)
  dispose()
})

it('returns to stopped review after a temporary warning and never credits interrupted thrust', () => {
  const { guide, act, read, sample, ready, dispose } = fly(true)
  const s = sample()
  expect(read({ ...s, flight: { ...s.flight, density: 1 } })).toBe('unsafe')
  expect(read()).toBe('stopped')
  act({ type: 'panel', panel: 'orbit' })
  const chart = ready()
  expect(read(chart)).toBe('retry')
  const draft = { time: chart.flight.time + 60, prograde: 10, normal: 0, radial: 0 }
  expect(read(chart, { draft })).toBe('reset')
  expect(read({ ...chart, flight: { ...chart.flight, altitude: 0 } })).toBe('unsafe')
  expect(read(chart, { event: 'complete' })).toBe('retry')
  expect(guide.observe(chart, idle)?.values.actual).toBe(0)
  guide.replay()
  expect(read(chart)).toBe('edit')
  expect(chart.planner?.guidance).toBeNull()
  dispose()
})

it('isolates a new Sol journal even with the same seed and identical survey counts', () => {
  const previous = fly(false)
  const { guide, read } = previous
  const next = setup('sol', {
    ...surveyed(),
    discoveries: [{ bodyId: 'moon', name: 'Moon', first: true, time: 0 }],
    data: 6,
    sampled: ['moon'],
    visited: ['moon'],
  })
  const s = next.sample()
  expect(read(s)).toBe('scan')
  expect(guide.observe(s, idle)?.values.actual).toBe(0)
  expect(guide.stats().fired).toBe(false)
  const finished = setup('sol', {
    ...surveyed(),
    objective: complete,
    data: 10,
    resources: 4,
    discoveries: [...surveyed().discoveries, ...s.journal.discoveries],
    visited: ['earth', 'moon'],
    sampled: ['earth', 'moon'],
  })
  expect(read(finished.sample())).toBeUndefined()
  guide.replay()
  expect(read(finished.sample())).toBeUndefined()
  expect(read(s)).toBe('scan')
  previous.dispose()
  next.dispose()
  finished.dispose()
})

it.each([true, false])('keeps earned burn credit (reviewed %s)', (review) => {
  const campaign = { live: false }
  const { render, act, advance, ready, sample, dispose } = setup(
    'sol',
    undefined,
    undefined,
    campaign,
  )
  if (!render) throw Error('Missing Sol lesson')
  expect(render(idle, 'replay')).toBeNull()
  campaign.live = true
  expect(render(idle)).toBe('offer')
  expect(render(idle, 'replay')).toMatchObject({ stage: 'scan' })
  act({ type: 'scan' })
  advance(240)
  expect(render(idle)).toMatchObject({ stage: 'collect' })
  act({ type: 'collect' })
  act({ type: 'panel', panel: 'orbit' })
  const node = { time: ready().flight.time + 60, prograde: 10, normal: 0, radial: 0 }
  expect(render({ ...idle, draft: node })).toMatchObject({ stage: 'add' })
  act({ type: 'burn', nodes: [node] })
  ready()
  const editor = { draft: null, canExecute: true }
  expect(render(editor)).toMatchObject({ stage: 'compare' })
  if (review) expect(render(editor, 'compared')).toMatchObject({ stage: 'consent' })
  expect(sample().planner?.guidance).toBeNull()
  act({ type: 'execute' })
  // No HUD sample during firing. I121 must supply its own tick edges.
  advance(3720)
  const check = render(idle)
  if (!check || typeof check === 'string') throw Error('Missing result')
  expect(check.stage).toBe('check')
  const measured = { ...check.values }
  expect(measured.actual - measured.before).toBeGreaterThan(35_000)
  act({ type: 'panel', panel: 'orbit' })
  const time = ready().flight.time + 60
  expect(render(idle)).toMatchObject({ stage: 'done', values: measured })
  for (const prograde of [12, 10])
    expect(render({ ...idle, draft: { ...node, time, prograde } })).toMatchObject({
      stage: 'busy',
    })
  expect(render(idle)).toMatchObject({ stage: 'done', values: measured })
  expect(sample().planner?.guidance).toBeNull()
  expect(render(idle, 'dismiss')).toBe('replay')
  expect(render(idle, 'replay')).toMatchObject({ stage: 'edit', values: { actual: 0 } })
  dispose()
  expect(render(idle, 'replay')).toBeNull()
})
