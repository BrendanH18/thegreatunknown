import { expect, it } from 'vitest'
import type { FrameSample, Scenario } from '../../src/core/contracts'
import { createLoop } from '../../src/core/loop'
import { calibrate, frameLimit, Pass } from '../../src/diagnostics/metrics'
import { exportReport, importReport, score, type Evidence } from '../../src/diagnostics/report'

const build = { sha: 'ab'.repeat(20), scenarioVersion: 2 }
const owner = {
  device: 'm-series-mac',
  os: 'macos',
  browser: 'chrome',
  version: '150.0',
  attested: true,
  normalPower: true,
} as const
const base = { ...build, owner }
const calibration = (hz: number) =>
  calibrate(Float64Array.from({ length: Math.ceil(hz * 5) + 1 }, (_, i) => (i * 1000) / hz))

function sample(frame: number, timestampMs: number): FrameSample {
  return {
    frame,
    timestampMs,
    width: 2560,
    height: 1440,
    backend: 'webgpu',
    valid: true,
    phase: 'measure',
    routeComplete: false,
    loopIndex: 0,
    tickIndex: frame,
    droppedSeconds: 0,
    terrainLevel: -1,
    terrainMaxLevel: -1,
    terrainCrossing: false,
    terrainDirection: 0,
    simulationMs: 3,
    submissionMs: 5,
    synchronousMs: 10,
    gpuFrame: frame - 1,
    gpuDisjoint: false,
    gpuMs: 12,
    heapBytes: 100000,
  }
}

function run(
  scenario: Scenario = 'high',
  hz = 60,
  patch: (f: FrameSample) => Partial<FrameSample> = () => ({}),
) {
  const p = new Pass(scenario)
  const end = scenario === 'heap' ? 36900 : 4500
  for (let i = 0; ; i++) {
    const tick = Math.floor((i * 60) / hz + 1e-7)
    const f = sample(i, (i * 1000) / hz)
    Object.assign(
      f,
      {
        tickIndex: tick,
        phase: tick < 900 ? 'warmup' : 'measure',
        loopIndex: Math.min(
          Math.max(0, Math.floor((tick - 900) / 3600)),
          scenario === 'heap' ? 9 : 0,
        ),
        routeComplete: tick >= end,
      },
      scenario === 'low' ? { width: 1920, height: 1080 } : {},
    )
    Object.assign(f, patch(f))
    p.frame(f)
    if (tick >= end) {
      p.frame({
        ...f,
        timestampMs: f.timestampMs + 16,
        phase: 'drain',
        frame: i + 1,
        gpuFrame: f.gpuFrame < 0 ? f.gpuFrame : i,
        routeComplete: false,
      })
      break
    }
  }
  return {
    ...base,
    scenario,
    result: p.finish(),
    calibration: calibration(hz),
    manualConfirmed: false,
  }
}

it('counts complete intervals, accepts exact bounds and drains the last delayed timestamp', () => {
  const data = run()
  expect(data.result).toMatchObject({ frames: 3601, elapsedMs: 60000, gpuSamples: 3601 })
  expect(score(data)).toMatchObject({
    fps: 60,
    cadence: 'pass',
    simulation: 'pass',
    submission: 'pass',
    gpu: 'pass',
  })
  expect(score(run('high', 59.94))).toMatchObject({ cadence: 'refresh-limited', missedSlots: 0 })
  expect(score({ ...run('high', 59.94), calibration: calibration(60) })).toMatchObject({
    cadence: 'fail',
  })
  expect(score(run('low', 30))).toMatchObject({ cadence: 'pass' })
  expect(score(run('high', 50))).toMatchObject({ cadence: 'unknown' })
  expect(score({ ...data, calibration: calibration(120) })).toMatchObject({ cadence: 'pass' })
  expect(score({ ...run('high', 59.94), calibration: calibration(120) })).toMatchObject({
    cadence: 'fail',
  })
  expect(score({ ...data, calibration: null })).toMatchObject({ cadence: 'unknown' })
  const unstable = Float64Array.from(
    { length: 251 },
    (_, i) => Math.floor(i / 2) * 40 + (i % 2) * 5,
  )
  expect(score({ ...data, calibration: calibrate(unstable) })).toMatchObject({ cadence: 'unknown' })
})

it('rejects a stutter even with enough slots, missing callbacks and invalid replay counters', () => {
  const stutter = run('high', 60, (f) =>
    f.frame === 1500 ? { timestampMs: f.timestampMs + 10 } : {},
  )
  expect(score(stutter)).toMatchObject({ fps: 60, cadence: 'fail' })
  for (const change of [
    { frame: 9999 },
    { valid: false },
    { tickIndex: 0 },
    { droppedSeconds: 1 },
    { loopIndex: 1 },
    { width: 1 },
    { phase: 'drain' as const },
    { routeComplete: true },
    { terrainLevel: 0 },
    { timestampMs: NaN },
  ]) {
    const data = run('high', 60, (f) => (f.frame === 1200 ? change : {}))
    expect(score(data)).toMatchObject({ workload: 'unknown', cadence: 'unknown' })
  }
  const p = new Pass('native')
  expect(p.finish()).toBe('incomplete')
  p.abort()
  expect(p.finish()).toBe('interrupted')
})

it('counts missing GPU values above budget and keeps absent, duplicate or disjoint probes unknown', () => {
  const partial = (missing: number) =>
    run('high', 60, (f) => ({
      gpuFrame: f.frame <= 900 + missing ? -1 : f.frame - 1,
      gpuMs: f.frame > 4498 ? 13 : 10,
      simulationMs: f.frame === 910 ? -1 : 1,
      submissionMs: 6,
    }))
  expect(score(partial(180))).toMatchObject({
    gpu: 'fail',
    simulation: 'unknown',
    submission: 'fail',
  })
  expect(score(partial(181))).toMatchObject({ gpu: 'unknown' })
  for (const invalid of [{ gpuDisjoint: true }, { gpuFrame: 900 }, { gpuFrame: 1e8 }]) {
    expect(score(run('high', 60, (f) => (f.frame === 1000 ? invalid : {})))).toMatchObject({
      gpu: 'unknown',
    })
  }
})

it('measures all ten loops, first/last means and the independent regression bound', () => {
  const steady = run('heap', 60, (f) => ({
    heapBytes: f.loopIndex === 4 || f.loopIndex === 5 ? 100010 : 100000,
  }))
  expect(score(steady)).toMatchObject({ trend: 'pass', slope: 0 })
  expect(score(run('heap'))).toMatchObject({ trend: 'unknown', slope: 0 })
  const growing = run('heap', 60, (f) => ({
    heapBytes: f.loopIndex >= 5 && f.loopIndex < 8 ? 120000 : 100000,
  }))
  expect(score(growing)).toMatchObject({ trend: 'fail', baseline: 100000, end: 100000 })
  const late = run('heap', 60, (f) => ({ heapBytes: f.loopIndex >= 8 ? 102050 : 100000 }))
  expect(score(late)).toMatchObject({ trend: 'fail', end: 102050 })
  expect(score(run('heap', 60, () => ({ heapBytes: -1 })))).toMatchObject({ trend: 'unknown' })
  expect(score(run('heap', 60, () => ({ loopIndex: 0 })))).toMatchObject({
    trend: 'unknown',
    workload: 'unknown',
  })
})

it('checks the complete traversal and includes adjacent frames and overlapping long tasks', () => {
  function route(levels: number[], task = 50, sync = 50, gap = 50, available = true) {
    const p = new Pass('terrain')
    if (available) p.task(0, task)
    levels = levels.concat(Array<number>(387 - levels.length).fill(levels.at(-1)!))
    levels.forEach((level, i) => {
      const delta = level - (levels[i - 1] ?? -1)
      p.frame({
        ...sample(i, i === 0 ? 0 : gap + (i - 1) * 15),
        tickIndex: 0,
        terrainLevel: level,
        terrainMaxLevel: 18,
        terrainCrossing: delta !== 0,
        terrainDirection: Math.sign(delta) as -1 | 0 | 1,
        synchronousMs: i === 5 ? sync : 1,
        routeComplete: i === levels.length - 1,
      })
    })
    p.frame({
      ...sample(levels.length, gap + (levels.length - 1) * 15),
      phase: 'drain',
      tickIndex: 0,
    })
    return {
      ...base,
      scenario: 'terrain' as const,
      result: p.finish(available),
      manualConfirmed: false,
      calibration: calibration(60),
    }
  }
  const levels = [-1, 3, 18, 8, -1, -1, -1]
  const data = route(levels)
  expect(importReport(exportReport(data), build)).toEqual(data)
  expect(score(data)).toMatchObject({ crossings: 'pass' })
  for (const miss of [route(levels, 51), route(levels, 50, 51), route(levels, 50, 50, 51)])
    expect(score(miss)).toMatchObject({ crossings: 'fail' })
  expect(score(route(levels, 50, 50, 50, false))).toMatchObject({ crossings: 'unknown' })
  expect(score(route(levels, 50, 80, 50, false))).toMatchObject({ crossings: 'fail' })
  expect(score(route([-1, 2, 1, -1]))).toMatchObject({ workload: 'unknown', crossings: 'unknown' })
  expect(score(route([-1, 1, 18, 1]))).toMatchObject({ workload: 'unknown', crossings: 'unknown' })
  const reversals = route([-1, 3, 5, 3, 5, 18, 18, 3, -1])
  expect(score(reversals)).toMatchObject({ crossings: 'pass' })
  const r = reversals.result
  if (typeof r === 'string') throw Error('expected terrain')
  expect(r.terrain.map((e) => e.level)).toEqual([3, 5, 3, 5, 18, 3, -1])
  expect(r.terrain.map((e) => e.frame)).toEqual([1, 2, 3, 4, 5, 7, 8])
  for (const field of [
    { terrainMaxLevel: 17 },
    { frames: 386 },
    { terrain: r.terrain.slice(0, -1) },
  ])
    expect(() => score({ ...reversals, result: { ...r, ...field } })).toThrow()
  r.terrain[1]!.intervals[0] = 14
  expect(() => score(reversals)).toThrow()
})

it('keeps desktop browser gates distinct from attested native and software observations', () => {
  const data = run()
  for (const browser of ['safari', 'edge', 'firefox', 'webkit', 'chromium', 'chrome'] as const) {
    expect(score({ ...data, owner: { ...owner, browser } })).toMatchObject({
      cadence: ['safari', 'chrome'].includes(browser) ? 'pass' : 'unknown',
    })
  }
  for (const changes of [{ attested: false }, { normalPower: false }, { device: 'boat' as const }])
    expect(score({ ...data, owner: { ...owner, ...changes } })).toMatchObject({
      cadence: 'unknown',
    })
  const p = new Pass('native')
  for (let i = 0; i < 3; i++)
    p.frame({ ...sample(i, i * 40), width: 1179, height: 2556, routeComplete: i === 2 })
  const native = {
    ...data,
    owner: { ...owner, device: 'iphone', os: 'ios', browser: 'safari' },
    scenario: 'native',
    result: p.finish(),
    manualConfirmed: true,
  } as const
  expect(score(native)).toMatchObject({ descriptive: true, fps: 25 })
  expect(score(native)).not.toHaveProperty('cadence')
})

it('requires cold, complete startup on a measured fast connection', () => {
  const result = {
    startupMs: 6000,
    startupBytes: 15000000,
    cold: true,
    freshContext: true,
    sameHost: true,
    mbps: 50,
    rttMs: 50,
  }
  const data = { ...base, scenario: 'startup', result } as const
  expect(score(data)).toEqual({ startup: 'pass' })
  for (const change of [
    { cold: false },
    { freshContext: false },
    { sameHost: false },
    { mbps: 49 },
    { rttMs: 51 },
    { startupBytes: -1 },
  ])
    expect(score({ ...data, result: { ...result, ...change } })).toEqual({ startup: 'unknown' })
  expect(score({ ...data, result: { ...result, startupBytes: 15000001 } })).toEqual({
    startup: 'fail',
  })
  expect(score({ ...data, result: { ...result, startupBytes: -1, startupMs: 6001 } })).toEqual({
    startup: 'fail',
  })
})

it('rejects foreign, truncated, ambiguous, extra, forged and oversized input', () => {
  const data: Evidence = run()
  const json = exportReport(data)
  expect(importReport(json, build)).toEqual(data)
  for (const bad of [
    json.slice(0, -1),
    json.replace('"schema":2', '"schema":1'),
    json.replace('3601', '1'),
    json.replace('"frames":', '"frames":0,"frames":'),
    json.replace('150.0', 'personal information'),
    json.replace('pass', 'fail'),
    json.replace('"os":', '"__proto__":{},"os":'),
    json.replace('"minima":[]', '"minima":[1]'),
    json.replace('"elapsedMs":60000', '"elapsedMs":5'),
    json.replace('"scenarioVersion":2', '"scenarioVersion":1'),
    '['.repeat(10000) + ']'.repeat(10000),
    ' '.repeat(40000) + json,
  ])
    expect(() => importReport(bad, build)).toThrow()
  expect(() => importReport(json, { ...build, sha: 'c'.repeat(40) })).toThrow()
})

function verified(p: Pass, tasks = false) {
  const data = {
    ...base,
    scenario: p.scenario,
    calibration: calibration(60),
    manualConfirmed: false,
    result: p.finish(tasks),
  }
  return importReport(exportReport(data), build)
}

// Synthetic eligibility only. Frame 66 is four frames before the first
// change, so none of its counters belong to a crossing window.
function lunar(
  patch: (f: FrameSample) => Partial<FrameSample> = () => ({}),
  finalIntervalMs = 15,
  p = new Pass('terrain'),
) {
  let stamp = 1000
  for (let i = 0; i < 387; i++) {
    const frame: FrameSample = {
      ...sample(i, stamp),
      tickIndex: 0,
      terrainMaxLevel: 18,
      terrainLevel: i >= 70 && i < 320 ? 18 : -1,
      terrainDirection: i === 70 ? 1 : i === 320 ? -1 : 0,
      terrainCrossing: i === 70 || i === 320,
      routeComplete: i === 386,
    }
    Object.assign(frame, patch(frame))
    p.frame(frame)
    if (p.invalid) return p
    stamp = frame.timestampMs + 15
  }
  if (finalIntervalMs !== -1) {
    const t = stamp - 15 + finalIntervalMs
    for (const i of [387, 388])
      p.frame({
        ...sample(i, t + (i - 387) * 950),
        tickIndex: 0,
        phase: 'drain',
        synchronousMs: 900,
      })
  }
  return p
}

it('keeps steady-level intervals and work through the first drain only', () => {
  for (const gap of [50, 50.125, 60, 400, 950, 7824]) {
    const p = lunar((f) => (f.frame === 67 ? { timestampMs: f.timestampMs + gap - 15 } : {}))
    const data = verified(p, true)
    expect(data.result).toMatchObject({ longestMs: gap, issue: gap > 1000 ? 'interrupted' : null })
    expect(score(data)).toMatchObject({ crossings: gap > 50 ? 'fail' : 'pass' })
    if (data.scenario !== 'terrain' || typeof data.result === 'string') throw Error()
    for (const e of data.result.terrain) expect(e.intervals).toEqual([15, 15, 15])
    expect(score({ ...data, owner: { ...owner, device: 'boat' } })).toMatchObject({
      crossings: 'unknown',
    })
  }
  for (const i of [0, 66, 386]) {
    const p = lunar((f) => (f.frame === i ? { synchronousMs: 51 } : {}))
    const data = verified(p, true)
    expect(data.result).toMatchObject({ traverse: { syncMs: 51, syncSamples: 387 } })
    expect(score(data)).toMatchObject({ crossings: 'fail' })
  }
  for (const end of [50, 51, 7824]) {
    const data = verified(lunar(undefined, end), true)
    expect(data.result).toMatchObject({
      frames: 387,
      elapsedMs: 386 * 15,
      longestMs: 15,
      traverse: { finalIntervalMs: end, syncMs: 10 },
    })
    expect(score(data)).toMatchObject({ crossings: end > 50 ? 'fail' : 'pass' })
  }
})

it('requires full interval, sync and task coverage, preserving misses on interruption', () => {
  const incomplete = lunar((f) => (f.frame === 66 ? { synchronousMs: -1 } : {}))
  expect(verified(incomplete, true).result).toMatchObject({
    issue: 'incomplete',
    traverse: { syncSamples: 386, syncMs: 10 },
  })
  for (const p of [incomplete, lunar(undefined, -1)])
    expect(score(verified(p, true))).toMatchObject({ crossings: 'unknown' })
  expect(score(verified(lunar()))).toMatchObject({ crossings: 'unknown' })
  for (const change of [{ valid: false }, { width: 1 }, { frame: 70 }]) {
    const p = lunar((f) =>
      f.frame === 66 ? { ...change, timestampMs: f.timestampMs + 60, synchronousMs: -1 } : {},
    )
    const data = verified(p)
    expect(data.result).toMatchObject({ issue: 'interrupted', longestMs: 75 })
    expect(score(data)).toMatchObject({ crossings: 'fail', workload: 'unknown' })
  }
  // There is no pair of callbacks from which to derive cadence.
  const first = lunar(() => ({ synchronousMs: 60, valid: false }))
  const data = verified(first)
  expect(data.result).toMatchObject({ frames: 1, longestMs: -1, traverse: { syncMs: 60 } })
  expect(score(data)).toMatchObject({ crossings: 'fail', fps: -1, missedSlots: -1 })
})

it('clips long tasks to the flight and retains peaks across observer gaps and overflow', () => {
  const end = 1000 + 387 * 15
  const p = lunar()
  p.task(900, 100)
  p.task(end, 600)
  p.task(951, 50)
  expect(verified(p, true).result).toMatchObject({ traverse: { taskMs: 50 } })
  expect(score(verified(p, true))).toMatchObject({ crossings: 'pass' })
  p.task(end - 1, 51)
  const late = verified(p)
  expect(late.result).toMatchObject({ tasksCovered: false, traverse: { taskMs: 51 } })
  expect(score(late)).toMatchObject({ crossings: 'fail' })

  for (const ahead of [true, false]) {
    const q = ahead ? new Pass('terrain') : lunar()
    q.task(1500, 95)
    for (let i = 0; i < 1024; i++) q.task(end + i * 50, 50)
    if (ahead) lunar(undefined, 15, q)
    const data = verified(q, true)
    expect(data.result).toMatchObject({
      issue: 'task limit',
      tasksCovered: false,
      traverse: { taskMs: 95 },
    })
    expect(score(data)).toMatchObject({ crossings: 'fail' })
  }

  const stopped = lunar(() => ({ valid: false, synchronousMs: -1 }))
  stopped.task(1001, 60)
  const interrupted = {
    ...base,
    scenario: 'terrain' as const,
    calibration: null,
    manualConfirmed: false,
    result: stopped.finish(false, 1070),
  }
  expect(interrupted.result).toMatchObject({ traverse: { taskMs: 60, finalIntervalMs: -1 } })
  expect(score(importReport(exportReport(interrupted), build))).toMatchObject({ crossings: 'fail' })
})

it('rejects missing, impossible or contradictory full-traverse measurements on import', () => {
  const p = lunar()
  p.task(1000 + 70 * 15, 50)
  const json = exportReport(verified(p, true))
  const original = '"traverse":{"finalIntervalMs":15,"syncSamples":387,"syncMs":10,"taskMs":50}'
  expect(json).toContain(original)
  for (const bad of [
    json.replace(',' + original, ''),
    ...[
      original.replace('15', '-1'),
      original.replace('15', '0'),
      original.replace('15', '1001'),
      original.replace('387', '386'),
      original.replace('387', '388'),
      original.replace('387', '386.5'),
      original.replace('10', '9'),
      original.replace('50', '0'),
      original.replace('50', '-1'),
      original.replace('50', '49'),
      original.replace('50', '51'),
      original.replace('50', '50,"extra":1'),
    ].map((s) => json.replace(original, s)),
  ])
    expect(() => importReport(bad, build)).toThrow()
})

it('rejects crossing times that contradict the intervals between them', () => {
  const p = lunar((f) =>
    f.frame === 72
      ? { terrainLevel: 17, terrainDirection: -1, terrainCrossing: true }
      : f.frame > 72 && f.frame < 320
        ? { terrainLevel: 17 }
        : {},
  )
  const json = exportReport(verified(p, true))
  for (const [atMs, claimed] of [
    [1050, 1064],
    [1080, 1066],
    [1080, 1094],
    [1080, 3000],
    [4800, 4814],
  ]) {
    const time = '"atMs":' + atMs + ','
    expect(json).toContain(time)
    const bad = json.replace(time, '"atMs":' + claimed + ',')
    expect(() => importReport(bad, build)).toThrow()
  }
})

it('rejects a frame p95 too short for the elapsed time', () => {
  const data = run()
  const json = exportReport(data)
  const p95 = '"intervalP95":' + (typeof data.result === 'string' ? '' : data.result.intervalP95)
  expect(json).toContain(p95)
  expect(() => importReport(json.replace(p95, '"intervalP95":1'), build)).toThrow()
})

it('matches W1 ticks and limits two-frame-lag GPU samples to measured IDs through 60 drains', () => {
  const p = new Pass('high')
  let tickIndex = 0
  const loop = createLoop({ step: () => tickIndex++, render: () => {} })
  for (let i = 0; i <= 4560; i++) {
    const t = 127.031 + (i * 1000) / 60
    loop.tick(t)
    p.frame({
      ...sample(i, t),
      tickIndex,
      droppedSeconds: Number(loop.stats().droppedSeconds),
      phase: i < 900 ? 'warmup' : i > 4500 ? 'drain' : 'measure',
      routeComplete: i === 4500,
      gpuFrame: i > 4502 ? -1 : i === 900 ? -7 : i - 2,
      gpuMs: i < 902 || i > 4502 ? -1 : 10,
    })
  }
  loop.dispose()
  const data = verified(p)
  expect(data.result).toMatchObject({ frames: 3601, gpuSamples: 3601, gpuInvalid: false })
  expect(score(data)).toMatchObject({ gpu: 'pass' })
  p.abort()
  expect(score(verified(p))).toMatchObject({ workload: 'unknown', gpu: 'unknown' })
  const absent = run('high', 60, () => ({ gpuFrame: -9, gpuMs: -1 }))
  expect(absent.result).toMatchObject({ gpuInvalid: false, gpuSamples: 0 })
  expect(score(absent)).toMatchObject({ gpu: 'unknown' })
})

it('keeps complete frame-cost misses after interruption during drain', () => {
  const data = run('high', 60, () => ({ simulationMs: 4 }))
  if (typeof data.result === 'string') throw Error('expected measured frames')
  const result = { ...data.result, issue: 'interrupted' as const }
  expect(score({ ...data, result })).toMatchObject({
    cadence: 'unknown',
    simulation: 'fail',
    submission: 'unknown',
  })
})

it('keeps the interval that drops a W1 tick even if the adapter marks that callback invalid', () => {
  for (const scenario of ['terrain', 'high'] as const) {
    const p = new Pass(scenario)
    let tickIndex = 0
    const loop = createLoop({ step: () => tickIndex++, render: () => {} })
    const count = scenario === 'terrain' ? 1 : 901
    for (let i = 0; i <= count + 1; i++) {
      const t = i < count ? (i * 1000) / 60 : ((count - 1) * 1000) / 60 + (i === count ? 15 : 155)
      loop.tick(t)
      const droppedSeconds = Number(loop.stats().droppedSeconds)
      p.frame({
        ...sample(i, t),
        tickIndex,
        droppedSeconds,
        valid: droppedSeconds === 0,
        ...(scenario === 'terrain'
          ? ({
              tickIndex: 0,
              terrainLevel: i ? 18 : -1,
              terrainMaxLevel: 18,
              terrainDirection: i === 1 ? 1 : 0,
              terrainCrossing: i === 1,
            } as const)
          : ({ phase: tickIndex < 900 ? 'warmup' : 'measure' } as const)),
      })
    }
    expect(loop.stats().droppedSeconds).toBe(1 / 60)
    loop.dispose()
    const data = verified(p)
    expect(data.result).toMatchObject({ longestMs: 140, issue: 'dropped ticks' })
    expect(score(data)).toMatchObject({
      workload: 'unknown',
      [scenario === 'terrain' ? 'crossings' : 'cadence']: 'fail',
    })
  }
})

function traverse(p: Pass, sync = 10) {
  for (let i = 0; i < 5; i++)
    p.frame({
      ...sample(i, i * 15),
      tickIndex: 0,
      terrainLevel: i === 1 ? 18 : -1,
      terrainMaxLevel: 18,
      terrainDirection: i === 1 ? 1 : i === 2 ? -1 : 0,
      terrainCrossing: i === 1 || i === 2,
      synchronousMs: i === 1 ? sync : i === 0 ? -1 : 10,
      routeComplete: i === 4,
    })
}

it('preserves proven crossing failures without complete task, calibration or sync coverage', () => {
  const p = new Pass('terrain')
  traverse(p, 80)
  const data = verified(p)
  expect(data.result).toMatchObject({ tasksCovered: false, issue: 'incomplete' })
  expect(score(data)).toMatchObject({ crossings: 'fail' })
  if (data.scenario !== 'startup')
    expect(score({ ...data, calibration: null })).toMatchObject({ crossings: 'fail' })
  for (const miss of [-1, 0, 1024]) {
    const q = new Pass('terrain')
    traverse(q)
    for (let i = 0; i <= 1024; i++) q.task(i === miss ? 10 : 5000 + i * 60, 60)
    const result = verified(q, true)
    expect(result.result).toMatchObject({ issue: 'task limit', tasksCovered: false })
    expect(score(result)).toMatchObject({ crossings: miss < 0 ? 'unknown' : 'fail' })
  }
})

it('caps measured frames, preserves earlier terrain misses and rejects truncated calibration', () => {
  const p = new Pass('terrain')
  const f = { ...sample(0, 0), tickIndex: 0, terrainLevel: -1, terrainMaxLevel: 18 }
  for (let i = 0; i <= frameLimit; i++) {
    f.frame = i
    f.timestampMs = i * 5
    f.terrainCrossing = i === 1
    f.terrainLevel = i === 0 ? -1 : 18
    f.terrainDirection = i === 1 ? 1 : 0
    f.synchronousMs = i === 1 ? 80 : 1
    p.frame(f)
  }
  expect(p.invalid).toBe(true)
  const data = verified(p)
  expect(data.result).toMatchObject({ issue: 'frame limit', frames: frameLimit })
  expect(score(data)).toMatchObject({ crossings: 'fail' })
  for (const times of [
    new Float64Array(4098),
    Float64Array.of(0, 1000, 2000, 3000, 4000, 4999),
    Float64Array.of(0, 1000, 2000, NaN, 4000, 5000),
  ])
    expect(calibrate(times)).toBeNull()
})
