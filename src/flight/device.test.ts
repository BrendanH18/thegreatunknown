import { afterEach, expect, it, vi } from 'vitest'
import { defaultSettings } from '../core'
import type { Controls, DeviceAction, FrameSample } from '../core/contracts'
import { createProgression } from '../game'
import { createPilot } from '../ship'
import { createOrbitStepper } from '../physics'
import { solarSystem } from '../universe'
import { createActions } from './actions'
import { arrive } from './arrival'
import { createDevice, navigation, type MeasuredFlight } from './device'
import { createReplay } from './replay'
import { zeroControls } from './telemetry'
import { createTicks } from './ticks'

const startup = { sha: 'a'.repeat(40), startupMs: 375, startupBytes: 203005, cold: true }
afterEach(() => vi.unstubAllGlobals())

function harness(preset: 'high' | 'low' = 'high') {
  const system = solarSystem()
  const create = () => createOrbitStepper(system, { height: () => 0 })
  const game = createProgression('sandbox', 1)
  const { ship, time } = arrive(
    system.bodies.find((b) => b.id === 'earth')!,
    true,
  )
  const t = createTicks(ship, time, create(), create(), createPilot(), game.journal.upgrades.engine)
  const sink = () => {}
  const settings = { ...defaultSettings(), preset, scale: 1 }
  const input = {
    read: (c: Controls) => Object.assign(c, zero),
    rebind: sink,
    dispose: sink,
    stats: () => ({}),
  }
  const zero = zeroControls()
  const store = vi.fn(() => true)
  const player = createActions(t, {
    isolated: true,
    settings,
    game,
    store,
    input,
    focus: sink,
    audio: { update: sink, unlock: async () => {}, cue: sink, dispose: sink, stats: () => ({}) },
    diagnostics: () => ({}),
  })
  const dispose = vi.fn(player.dispose)
  let next: FrameRequestCallback | undefined
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => {
    next = f
    return 0
  })
  vi.stubGlobal('cancelAnimationFrame', () => {
    next = undefined
  })
  function advance(t: number) {
    if (!next) throw Error('No callback')
    const cb = next
    next = undefined
    cb(t)
  }
  const flight: MeasuredFlight = {
    play: { ...player, update: player.present },
    ready: () => true,
    canvas: { width: 2560, height: 1440 },
    backend: 'webgpu',
    draw: sink,
    dispose,
  }
  return { flight, dispose, store, advance, player, hasFrame: () => !!next }
}

it('measures a real orbit, scan, pan and view changes from completed ticks at irregular cadence', async () => {
  const { flight, dispose, advance, hasFrame, player } = harness()
  const d = createDevice(startup, async () => flight)
  let frames = 0,
    cockpit = 0,
    complete = 0,
    valid = true
  const phases = new Set<FrameSample['phase']>()
  const stop = d.onFrame((s) => {
    valid &&= s.valid && s.frame === frames && s.droppedSeconds === 0
    frames++
    if (s.phase === 'measure' && s.routeComplete) complete++
    if (d.read().view === 'cockpit') cockpit++
    phases.add(s.phase)
  })
  await d.begin('high')
  expect(frames).toBe(0)
  d.dispatch({ type: 'pause' })
  advance(20)
  advance(21)
  expect(d.metrics().tickIndex).toBe(0)
  for (let n = 1; n <= 1501; n++) {
    const ts = 20 + 50 * n
    advance(ts)
  }
  expect(d.metrics()).toMatchObject({
    timestampMs: 75070,
    tickIndex: 4503,
    gpuFrame: -1,
    gpuMs: -1,
    terrainLevel: -1,
  })
  expect(phases).toEqual(new Set(['warmup', 'measure', 'drain']))
  expect(valid).toBe(true)
  expect(complete).toBe(1)
  expect(player.look.yaw).toBeCloseTo(0, 12)
  expect(cockpit).toBe(200)
  expect(d.read().journal.discoveries.map((b) => b.bodyId)).toEqual(['earth'])
  expect(d.read().flight.paused).toBe(false)
  expect(d.read().flight.time).toBeCloseTo(4502 / 60, 9)
  stop()
  d.end()
  d.end()
  expect(dispose).toHaveBeenCalledTimes(1)
  expect(hasFrame()).toBe(false)
})
it('keeps every heap loop in the same session and detects a missing view', () => {
  const { flight, player, dispose } = harness()
  const session = flight.play.read()
  let view = session.view,
    count = 0,
    scan = 0
  const replay = createReplay('heap', (a) => {
    if (a.type === 'view') {
      view = a.view
      count++
    }
    if (a.type === 'scan') scan++
  })
  const evidence = {
    ...session,
    journal: {
      ...session.journal,
      discoveries: [{ bodyId: 'earth', first: true, time: 1, name: 'Earth' }],
    },
    flight: { ...session.flight, target: session.flight.primary },
  }
  let valid = true
  for (let i = 1; i <= 36900; ++i) {
    replay.step()
    if (i % 6 === 0) valid &&= replay.check({ ...evidence, view })
  }
  expect([valid, replay.complete, replay.loopIndex, count, scan]).toEqual([true, true, 9, 20, 10])
  const broken = createReplay('low', player.dispatch)
  for (let i = 1; i <= 3300; i++) broken.step()
  expect(broken.check({ ...evidence, view: 'chase' })).toBe(false)
  dispose()
})
it('rejects a missing, conflicting, or aborted scene and cleans up late arrivals exactly once', async () => {
  const { flight, dispose, hasFrame } = harness()
  let resolve!: (v: MeasuredFlight) => void
  const d = createDevice(
    startup,
    () =>
      new Promise((r) => {
        resolve = r
      }),
  )
  await expect(d.begin('terrain')).rejects.toThrow('unavailable')
  const pending = d.begin('high')
  await expect(d.begin('native')).rejects.toThrow('active')
  d.end()
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  resolve(flight)
  await Promise.resolve()
  expect(dispose).toHaveBeenCalledTimes(1)
  expect(hasFrame()).toBe(false)
})
it('will not downscale a High pass or certify an incomplete scene', async () => {
  const { flight, dispose } = harness()
  const d = createDevice(startup, async () => ({
    ...flight,
    canvas: { width: 1920, height: 1080 },
  }))
  await expect(d.begin('high')).rejects.toThrow('prepared')
  expect(dispose).toHaveBeenCalledTimes(1)
})
it('retains the callback that experienced frame loss', async () => {
  const { flight, advance, hasFrame } = harness()
  const d = createDevice(startup, async () => flight)
  await d.begin('high')
  advance(100)
  advance(300)
  expect(d.metrics()).toMatchObject({ tickIndex: 8, timestampMs: 300, droppedSeconds: 4 / 60 })
  flight.draw = () => {
    throw Error('device loss')
  }
  advance(320)
  expect(d.metrics()).toMatchObject({ valid: false, timestampMs: 320 })
  expect(hasFrame()).toBe(false)
})
it('keeps a native session interactive, pauseable and isolated until owner confirmation', async () => {
  const { flight, store, advance } = harness()
  const dispatch = vi.spyOn(flight.play, 'dispatch')
  const d = createDevice(startup, async () => flight)
  await d.begin('native')
  for (const type of [
    'new',
    'save',
    'load',
    'jump',
    'resumeVoyage',
    'backupVoyage',
    'prepareRecovery',
    'recoverVoyage',
    'listPreserved',
    'exportPreserved',
    'unrecognised',
    '__proto__',
  ])
    d.dispatch({ type } as DeviceAction)
  expect(dispatch).not.toHaveBeenCalled()
  d.dispatch({ type: 'settings', patch: { volume: 0 } })
  d.dispatch({ type: 'pause' })
  advance(5)
  advance(33)
  expect(d.read().flight.paused).toBe(true)
  expect(d.read().settings.volume).toBe(0)
  expect(store).not.toHaveBeenCalled()
  expect(d.metrics()).toMatchObject({ phase: 'measure', routeComplete: false })
  d.end()
})
it('does not claim cold navigation with hidden, cached, pending or missing transfers', () => {
  const r = { transferSize: 367, encodedBodySize: 67, responseEnd: 56, workerStart: 0 }
  const summary = (other: Partial<typeof r>, hidden = false) =>
    navigation(startup.sha, 60, hidden, [r, { ...r, ...other }])
  expect(summary({})).toMatchObject({ startupBytes: 734, startupMs: 60, cold: true })
  expect(summary({}, true).cold).toBe(false)
  expect(summary({ responseEnd: 70 })).toMatchObject({ startupBytes: -1, cold: false })
  expect(summary({ transferSize: 0 })).toMatchObject({ startupBytes: -1, cold: false })
  expect(summary({ workerStart: 1 }).cold).toBe(false)
  expect(navigation(startup.sha, 60, false, [r]).cold).toBe(false)
})

it.each(['low', 'high', 'heap'] as const)(
  'preserves the invalid frame and stops %s if the renderer fits a smaller screen',
  async (mode) => {
    const { flight, advance, dispose, hasFrame } = harness(mode === 'low' ? 'low' : 'high')
    const low = mode === 'low'
    const width = low ? 1920 : 2560
    const height = low ? 1080 : 1440

    Object.assign(flight.canvas, { width, height })
    const d = createDevice(startup, async () => flight)
    const seen: boolean[] = []
    d.onFrame((sample) => seen.push(sample.valid))
    await d.begin(mode)
    advance(100)
    flight.draw = () => {
      flight.canvas.height--
    }
    advance(117)
    expect(seen).toEqual([true, false])
    expect(d.metrics()).toMatchObject({ valid: false, width, height: height - 1 })
    expect(dispose).toHaveBeenCalledTimes(1)
    expect(hasFrame()).toBe(false)
  },
)
