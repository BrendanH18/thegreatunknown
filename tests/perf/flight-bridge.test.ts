/// <reference types="vite/client" />
import { afterEach, expect, it, vi } from 'vitest'
import { defaultSettings } from '../../src/core'
import { Pass } from '../../src/diagnostics/metrics'
import { exportReport, importReport, score, type Evidence } from '../../src/diagnostics/report'
import { createActions } from '../../src/flight/actions'
import { arrive } from '../../src/flight/arrival'
import { createDevice } from '../../src/flight/device'
import { createTicks } from '../../src/flight/ticks'
import { createProgression } from '../../src/game'
import { createOrbitStepper } from '../../src/physics'
import { createPilot } from '../../src/ship'
import { solarSystem } from '../../src/universe'

afterEach(() => vi.unstubAllGlobals())

// Synthetic eligibility and costs test the scorer. No real device evidence.
async function replay(hitch: boolean) {
  const system = solarSystem()
  const orbit = () => createOrbitStepper(system, { height: () => 0 })
  const { ship, time } = arrive(
    system.bodies.find((b) => b.id === 'earth')!,
    true,
  )
  const game = createProgression('sandbox', 1)
  const ticks = createTicks(
    ship,
    time,
    orbit(),
    orbit(),
    createPilot(),
    game.journal.upgrades.engine,
  )
  const sink = () => {}
  const stub = { dispose: sink, stats: () => ({}) }
  const player = createActions(ticks, {
    isolated: true,
    settings: defaultSettings(),
    game,
    focus: sink,
    diagnostics: stub.stats,
    store: () => {
      throw Error('unexpected storage')
    },
    input: { ...stub, read: sink, rebind: sink },
    audio: { ...stub, update: sink, unlock: async () => {}, cue: sink },
  })
  let next: FrameRequestCallback | undefined
  let now = 0
  vi.stubGlobal('performance', { now: () => now })
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    next = callback
    return 1
  })
  vi.stubGlobal('cancelAnimationFrame', () => {
    next = undefined
  })
  const startup = { sha: 'c'.repeat(40), cold: false, startupBytes: -1, startupMs: -1 }
  const adapter = createDevice(startup, async () => ({
    canvas: { width: 2560, height: 1440 },
    backend: 'webgpu',
    ready: () => true,
    warmed: () => true,
    play: {
      ...player,
      update: player.present,
      step(dt) {
        player.step(dt)
        now += 1
      },
    },
    draw(_session, _seconds, sample) {
      now += 6
      sample.submissionMs = 6
    },
    dispose: player.dispose,
  }))
  const pass = new Pass('high')
  const unsubscribe = adapter.onFrame((f) => pass.frame(f))
  await adapter.begin('high')
  // Three ticks per callback, with one drain callback after scripted completion.
  for (let i = 0; i <= (hitch ? 302 : 1501); ++i) {
    const stamp = 10 + i * 50 + (hitch && i === 302 ? 150 : 0)
    now = stamp
    next!(stamp)
  }
  unsubscribe()
  adapter.end()
  expect(next).toBeUndefined()
  const data: Evidence = {
    sha: startup.sha,
    scenarioVersion: adapter.scenarioVersion,
    scenario: 'high',
    calibration: { intervals: 300, ms: 5000, median: 1000 / 60, p95: 1000 / 60 },
    owner: {
      device: 'm-series-mac',
      browser: 'safari',
      version: '1',
      os: 'macos',
      normalPower: true,
      attested: true,
    },
    manualConfirmed: false,
    result: pass.finish(),
  }
  const checked = importReport(exportReport(data), data)
  return { result: checked.result, verdict: score(checked) }
}

it('I104 to W10 retains the scan and camera replay, all tick costs and missing GPU samples', async () => {
  expect(await replay(false)).toMatchObject({
    result: {
      issue: null,
      routeComplete: true,
      warmupMs: 15000,
      elapsedMs: 60000,
      frames: 1201,
      simulationP95: 3,
      submissionP95: 6,
      gpuP95: -1,
      gpuSamples: 0,
    },
    verdict: { cadence: 'fail', simulation: 'pass', submission: 'fail', gpu: 'unknown' },
  })
})

it('retains a measured slot miss even when the same callback invalidates the workload', async () => {
  expect(await replay(true)).toMatchObject({
    result: { issue: 'dropped ticks', frames: 3, longestMs: 200, routeComplete: false },
    verdict: { cadence: 'fail', workload: 'unknown' },
  })
})
