import type { DeviceAdapter, Scenario } from '../core/contracts'
import {
  dimensions,
  frameLimit,
  issues,
  lunarDepth,
  lunarFrames,
  rank,
  crossingLimit,
  type Calibration,
  type Result,
} from './metrics.ts'

type Build = Pick<DeviceAdapter, 'sha' | 'scenarioVersion'>
type Owner = {
  attested: boolean
  device: 'm-series-mac' | 'integrated' | 'iphone' | 'ipad' | 'boat' | 'other'
  os: 'macos' | 'ios' | 'ipados' | 'windows' | 'linux' | 'other'
  browser: 'safari' | 'chrome' | 'firefox' | 'edge' | 'webkit' | 'chromium' | 'other'
  version: string
  normalPower: boolean
}
type Startup = Pick<DeviceAdapter, 'startupMs' | 'startupBytes' | 'cold'> & {
  freshContext: boolean
  sameHost: boolean
  mbps: number
  rttMs: number
}
// Only these codes can cross the file boundary. Never include an exception or DOM text.
export const interruptions = {
  owner: 'Stopped by owner',
  page: 'Page hidden, suspended or navigated away',
  focus: 'Window lost focus. Keep this tab active for the whole run.',
  power: 'Power or temperature changed. Let the device cool and retry on normal power.',
  dimensions: 'Incorrect drawing buffer. Check device limits and use the required size.',
  resize: 'Size changed. Keep the same window size and orientation throughout the test.',
  timeout: 'Flight timed out or paused for more than a second. Close other tabs and retry.',
  scene: 'Scene unavailable on this build or browser',
  frame: 'Invalid frame or replay gap. Check the scene loaded and keep this tab active.',
  preset: 'Unexpected graphics preset',
  calibration: 'Refresh calibration unavailable or unstable. Close other tabs and retry.',
  slow: 'Refresh below the required rate for this test',
} as const
export type Interruption = keyof typeof interruptions
export type Evidence = Build & { owner: Owner } & (
    | { scenario: 'startup'; result: Startup }
    | {
        scenario: Scenario
        result: Result
        calibration: Calibration
        manualConfirmed: boolean
        interruption?: Interruption
      }
  )

function check(ok: boolean): asserts ok {
  if (!ok) throw new RangeError('Invalid device evidence')
}

function fields(value: object, names: string) {
  check(value !== null && typeof value === 'object' && !Array.isArray(value))
  const keys = names.split(' ')
  check(Object.keys(value).length === keys.length && keys.every((k) => Object.hasOwn(value, k)))
}

const number = (n: number, max = 1e12) => Number.isFinite(n) && n >= 0 && n <= max
const positive = (n: number) => number(n) && n > 0
const integer = (n: number) => Number.isSafeInteger(n) && n > 0
const flag = (b: boolean) => typeof b === 'boolean'
const reading = (n: number) => n === -1 || number(n)
const taskPeak = (ms: number, covered: boolean) =>
  ms === (covered ? 0 : -1) || (number(ms) && ms >= 50)
const status = (eligible: boolean, ok: boolean) => (!eligible ? 'unknown' : ok ? 'pass' : 'fail')

function validate(mode: Scenario, r: Exclude<Result, string>) {
  fields(
    r,
    'issue tasksCovered routeComplete width height backend frames warmupMs elapsedMs longestMs intervalP95 simulationP95 submissionP95 gpuSamples gpuInvalid gpuP95 minima terrainMaxLevel terrain' +
      (mode === 'terrain' ? ' traverse' : ''),
  )
  const partial = r.issue !== null
  check(flag(r.routeComplete) && (partial || r.routeComplete))
  check(r.issue === null || (mode !== 'native' && issues.includes(r.issue)))
  check(
    flag(r.tasksCovered) && (!r.tasksCovered || (mode === 'terrain' && r.issue !== 'task limit')),
  )
  check(integer(r.width) && integer(r.height) && dimensions(mode, r.width, r.height))
  check(r.backend === 'webgl2' || r.backend === 'webgpu')
  check(integer(r.frames) && r.frames <= frameLimit && number(r.warmupMs))
  if (r.frames === 1)
    check(
      mode === 'terrain' &&
        partial &&
        r.elapsedMs === 0 &&
        r.intervalP95 === -1 &&
        r.longestMs === -1,
    )
  else {
    const gaps = r.frames - 1
    const typical = rank(gaps)
    check(
      positive(r.elapsedMs) &&
        positive(r.intervalP95) &&
        number(r.longestMs, partial ? 1e12 : 1000) &&
        r.intervalP95 <= r.longestMs &&
        r.longestMs <= r.elapsedMs &&
        r.elapsedMs <= r.intervalP95 * typical + r.longestMs * (gaps - typical) + 1e-6,
    )
  }
  check(reading(r.simulationP95) && reading(r.submissionP95) && reading(r.gpuP95))
  check(flag(r.gpuInvalid) && Number.isInteger(r.gpuSamples) && number(r.gpuSamples, r.frames))
  check((r.gpuP95 === -1) === (r.gpuInvalid || r.gpuSamples * 100 < r.frames * 95))
  check(
    Array.isArray(r.minima) &&
      (r.minima.length === 0 ||
        (mode === 'heap' && r.minima.length === 10 && r.minima.every(integer))),
  )
  if (r.routeComplete && mode !== 'native' && mode !== 'terrain') {
    const duration = mode === 'heap' ? 600000 : 60000
    check(
      r.warmupMs >= 15000 - 0.001 &&
        r.warmupMs < 15134 &&
        r.warmupMs + r.elapsedMs >= duration + 15000 - 0.001 &&
        r.warmupMs + r.elapsedMs < duration + 15134 &&
        r.frames >= (duration * 0.06) / 8,
    )
  }
  const events = r.terrain
  check(Array.isArray(events) && events.length <= crossingLimit && events.length < r.frames)
  if (mode !== 'terrain') {
    check(!events.length && r.terrainMaxLevel === -1)
    return
  }
  check(r.terrainMaxLevel === lunarDepth && r.warmupMs === 0)
  const t = r.traverse
  check(t !== undefined)
  fields(t, 'finalIntervalMs syncSamples syncMs taskMs')
  check(
    Number.isInteger(t.syncSamples) &&
      number(t.syncSamples, r.frames) &&
      (partial || t.syncSamples === r.frames) &&
      (t.syncSamples ? number(t.syncMs) : t.syncMs === -1) &&
      taskPeak(t.taskMs, r.tasksCovered),
  )
  check(
    (partial && t.finalIntervalMs === -1) ||
      (positive(t.finalIntervalMs) &&
        (r.routeComplete || r.frames === frameLimit) &&
        (partial || t.finalIntervalMs <= 1000)),
  )
  let last = 0
  let frame = 0
  let level = -1
  const windows = new Map<number, number>()
  events.forEach((e) => {
    fields(e, 'frame level atMs intervals syncMs taskMs')
    check(
      Number.isInteger(e.level) &&
        e.level !== level &&
        e.level >= -1 &&
        e.level <= lunarDepth &&
        integer(e.frame) &&
        e.frame > frame &&
        e.frame < r.frames &&
        positive(e.atMs) &&
        e.atMs > last &&
        (partial ? e.atMs <= r.elapsedMs : e.atMs < r.elapsedMs),
    )
    check(
      Array.isArray(e.intervals) &&
        e.intervals.length === 3 &&
        e.intervals.every((v) => (partial && v === -1) || (positive(v) && (partial || v <= 1000))),
    )
    for (const [index, ms] of e.intervals.entries()) {
      const start = e.frame + index - 1
      if (start < r.frames - 1) check(ms > 0 && ms <= r.longestMs)
      else check(ms === (start === r.frames - 1 ? t.finalIntervalMs : -1))
      if (windows.has(start)) check(ms === windows.get(start))
      windows.set(start, ms)
    }
    let known = 0
    let unknown = 0
    for (let start = frame; start < e.frame; start++) {
      const ms = windows.get(start)
      if (ms === undefined) unknown++
      else known += ms
    }
    const passed = e.atMs - last
    check(passed >= known - 1e-6 && passed <= known + unknown * r.longestMs + 1e-6)
    if (e.frame + 2 < r.frames)
      check(e.atMs + e.intervals[1]! + e.intervals[2]! <= r.elapsedMs + 1e-6)
    check(
      (t.syncSamples < r.frames ? reading(e.syncMs) : number(e.syncMs)) &&
        e.syncMs <= t.syncMs &&
        taskPeak(e.taskMs, r.tasksCovered) &&
        e.taskMs <= t.taskMs,
    )
    last = e.atMs
    frame = e.frame
    level = e.level
  })
  if (!partial)
    check(
      lunarFrames(r.frames) &&
        level === -1 &&
        frame + 2 < r.frames &&
        events.some((e) => e.level === lunarDepth),
    )
}

function refresh(c: Calibration) {
  if (c === null) return { hz: -1, stable: false }
  fields(c, 'intervals ms median p95')
  check(
    integer(c.intervals) &&
      c.intervals >= 2 &&
      c.intervals <= 4096 &&
      number(c.ms, 6000) &&
      c.ms >= 5000,
  )
  check(positive(c.median) && number(c.p95, 1000) && c.median <= c.p95)
  check(c.median * Math.ceil(c.intervals / 2) <= c.ms && c.ms <= c.intervals * 1000)
  return { hz: (c.intervals * 1000) / c.ms, stable: c.p95 <= c.median * 1.5 }
}

function heap(minima: number[], eligible: boolean, valid: boolean) {
  if (!minima.length) return { trend: 'unknown' }
  const baseline = (minima[0]! + minima[1]!) / 2
  const end = (minima[8]! + minima[9]!) / 2
  // Sum of squared distances from the mean minute index is 82.5.
  const slope = minima.reduce((sum, y, i) => sum + (i - 4.5) * y, 0) / 82.5
  // Rounded or frozen browser counters can hide growth over all ten minutes.
  const varied = minima.some((bytes) => bytes !== minima[0])
  const ok = end <= 1.02 * baseline && slope <= 0.002 * baseline
  return {
    baseline,
    end,
    slope,
    trend: status(eligible && varied && (!ok || valid), ok),
  }
}

/** One pass only. Combining repeats and verifying distinct contexts belongs to the reviewer. */
export function score(data: Evidence) {
  const mode = data.scenario
  const o = data.owner
  const stopped = Object.hasOwn(data, 'interruption')
  fields(
    data,
    'sha scenarioVersion owner scenario result' +
      (mode === 'startup' ? '' : ' calibration manualConfirmed' + (stopped ? ' interruption' : '')),
  )
  check(
    typeof data.sha === 'string' &&
      /^[0-9a-f]{40}$/.test(data.sha) &&
      !/^0+$/.test(data.sha) &&
      data.scenarioVersion === 2,
  )
  fields(o, 'attested device os browser version normalPower')
  check(['m-series-mac', 'integrated', 'iphone', 'ipad', 'boat', 'other'].includes(o.device))
  check(['macos', 'ios', 'ipados', 'windows', 'linux', 'other'].includes(o.os))
  check(['safari', 'chrome', 'firefox', 'edge', 'webkit', 'chromium', 'other'].includes(o.browser))
  check(typeof o.version === 'string' && /^\d{1,6}(\.\d{1,6}){0,3}$/.test(o.version))
  check(flag(o.attested) && flag(o.normalPower))
  const ready = o.attested && o.normalPower
  const mac = ready && o.device === 'm-series-mac' && o.os === 'macos'
  const high = mac && (o.browser === 'safari' || o.browser === 'chrome')
  const chrome =
    ready &&
    o.browser === 'chrome' &&
    (mac || (o.device === 'integrated' && ['windows', 'linux', 'macos'].includes(o.os)))
  if (mode === 'startup') {
    const s = data.result
    fields(s, 'startupMs startupBytes cold freshContext sameHost mbps rttMs')
    check(
      flag(s.cold) &&
        flag(s.freshContext) &&
        flag(s.sameHost) &&
        reading(s.startupMs) &&
        (s.startupBytes === -1 || (Number.isSafeInteger(s.startupBytes) && s.startupBytes >= 0)) &&
        reading(s.mbps) &&
        reading(s.rttMs),
    )
    const eligible =
      high &&
      s.cold &&
      s.freshContext &&
      s.sameHost &&
      s.mbps >= 50 &&
      s.rttMs >= 0 &&
      s.rttMs <= 50
    const ok = s.startupMs <= 6000 && s.startupBytes <= 15000000
    const measured = s.startupMs > 0 && s.startupBytes > 0
    return { startup: status(eligible && (!ok || measured), ok) }
  }
  check(['high', 'low', 'heap', 'terrain', 'native'].includes(mode) && flag(data.manualConfirmed))
  check(!data.manualConfirmed || (mode === 'native' && o.attested))
  const { hz, stable } = refresh(data.calibration)
  const r = data.result
  if (stopped)
    check(
      typeof data.interruption === 'string' &&
        Object.hasOwn(interruptions, data.interruption) &&
        !data.manualConfirmed &&
        (typeof r === 'string' || r.issue !== null),
    )
  if (r === 'incomplete' || r === 'interrupted') {
    check(!data.manualConfirmed)
    return { hz, workload: 'unknown' }
  }
  validate(mode, r)
  const n = r.frames - 1
  const fps = n ? (n * 1000) / r.elapsedMs : -1
  check(Number.isFinite(fps))
  const missedSlots = !n || hz < 0 ? -1 : Math.max(0, Math.floor((r.elapsedMs / 1000) * hz) - n)
  const raw = {
    hz,
    stable,
    fps,
    missedSlots,
    ...(r.issue ? { workload: 'unknown', reason: r.issue } : {}),
  }
  if (mode === 'native') return { ...raw, descriptive: true }
  const target = mode === 'low' ? 30 : 60
  const calibrated = stable && hz >= 0.998 * target
  if (mode === 'heap') return { ...raw, ...heap(r.minima, chrome, calibrated && !r.issue) }
  if (mode === 'terrain') {
    const t = r.traverse!
    // Validation bounds every crossing by these full-route peaks.
    const ok = Math.max(r.longestMs, t.finalIntervalMs, t.syncMs, t.taskMs) <= 50
    const slots = r.terrain.map((e) =>
      e.intervals.map((v) => (hz < 0 || v < 0 ? -1 : Math.round((v * hz) / 1000))),
    )
    const covered = r.tasksCovered && calibrated && !r.issue
    return { ...raw, slots, crossings: status(high && (!ok || covered), ok) }
  }
  const eligible = (mode === 'high' ? high : chrome) && calibrated
  const nominal = hz <= 1.002 * target
  if (!r.routeComplete) {
    // An overlong interval already violates the nominal-refresh rule.
    // Partial FPS, slot counts and percentiles cannot prove a full-pass miss.
    const lost = eligible && nominal && r.longestMs > 1500 / hz
    return { ...raw, cadence: lost ? 'fail' : 'unknown' }
  }
  const slots = missedSlots <= 1 && r.longestMs <= 1500 / hz
  const ok = nominal ? slots : fps >= target
  const cadence =
    eligible && !r.issue && nominal && slots && fps < target
      ? 'refresh-limited'
      : status(eligible && (!ok || !r.issue), ok)
  if (mode === 'low') return { ...raw, cadence }
  const cost = (value: number, budget: number) =>
    status(high && value >= 0 && (value > budget || (calibrated && !r.issue)), value <= budget)
  return {
    ...raw,
    cadence,
    simulation: cost(r.simulationP95, 3),
    submission: cost(r.submissionP95, 5),
    gpu: cost(r.gpuP95, 12),
  }
}

export const reportLimit = 65536
export const passLimit = 24
export const packetLimit = (reportLimit + 1) * passLimit + 64

export function exportReport(data: Evidence) {
  const json = JSON.stringify({ schema: 2, data, results: score(data) })
  check(json.length <= reportLimit)
  return json
}

/** Only accept this exporter’s compact representation. Recompute every verdict.
 * Never traverse or stringify untrusted extra subtrees (including results). */
export function importReport(json: string, build: Build): Evidence {
  check(typeof json === 'string' && json.length <= reportLimit)
  const data: Evidence = JSON.parse(json).data
  check(data.sha === build.sha && data.scenarioVersion === build.scenarioVersion)
  check(exportReport(data) === json)
  return data
}

/** Preserve every attempt, even identical observations. Only the reviewer can
 * establish distinct runs, fresh contexts and the required device coverage. */
export function exportPacket(passes: Evidence[]) {
  check(passes.length > 0 && passes.length <= passLimit)
  const first = passes[0]!
  const reports = passes.map((data) => {
    const json = exportReport(data)
    check(data.sha === first.sha)
    for (const key of ['device', 'os', 'browser', 'version'] as const)
      check(data.owner[key] === first.owner[key])
    return json
  })
  return '{"schema":2,"reports":[' + reports.join(',') + ']}'
}

/** Import one local download (single pass or a packet), recomputing every score. */
export function importPacket(json: string, build: Build): Evidence[] {
  check(typeof json === 'string' && json.length <= packetLimit)
  const file = JSON.parse(json)
  if (!Array.isArray(file?.reports)) return [importReport(json, build)]
  check(file.reports.length > 0 && file.reports.length <= passLimit)
  const passes: Evidence[] = file.reports.map((r: { data: Evidence }) => r.data)
  check(passes[0]!.sha === build.sha && passes[0]!.scenarioVersion === build.scenarioVersion)
  check(exportPacket(passes) === json)
  return passes
}
