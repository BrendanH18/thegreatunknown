import type { DeviceAdapter, Scenario } from '../core/contracts'
import { dimensions, frameLimit, issues, maxLevels, type Calibration, type Result } from './metrics'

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
  resize: 'Size changed. Keep the same window size and orientation throughout the test.',
  timeout: 'Clock or scene timeout',
  scene: 'Scene unavailable on this build or browser',
  frame: 'Invalid frame or replay gap',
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
const status = (eligible: boolean, ok: boolean) => (!eligible ? 'unknown' : ok ? 'pass' : 'fail')

function validate(mode: Scenario, r: Exclude<Result, string>) {
  fields(
    r,
    'issue tasksCovered routeComplete width height backend frames warmupMs elapsedMs longestMs intervalP95 simulationP95 submissionP95 gpuSamples gpuInvalid gpuP95 minima terrain',
  )
  const partial = r.issue !== null
  check(flag(r.routeComplete) && (partial || r.routeComplete))
  check(r.issue === null || (mode !== 'native' && issues.includes(r.issue)))
  check(
    flag(r.tasksCovered) && (!r.tasksCovered || (mode === 'terrain' && r.issue !== 'task limit')),
  )
  check(integer(r.width) && integer(r.height) && dimensions(mode, r.width, r.height))
  check(r.backend === 'webgl2' || r.backend === 'webgpu')
  check(integer(r.frames) && r.frames >= 2 && r.frames <= frameLimit)
  check(
    number(r.warmupMs) &&
      positive(r.elapsedMs) &&
      positive(r.intervalP95) &&
      number(r.longestMs, partial ? 1e12 : 1000) &&
      r.intervalP95 <= r.longestMs &&
      r.longestMs <= r.elapsedMs &&
      r.elapsedMs <= r.longestMs * (r.frames - 1) + 1e-6,
  )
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
  check(Array.isArray(events) && events.length <= 2 * maxLevels && events.length < r.frames)
  if (mode !== 'terrain') check(!events.length)
  else if (!partial)
    check(events.length > 0 && events.length % 2 === 0 && r.frames >= events.length + 2)
  let last = 0
  let descending = true
  let level = 0
  events.forEach((e) => {
    fields(e, 'level atMs intervals syncMs taskMs')
    if (e.level === level - 1) descending = false
    level += descending ? 1 : -1
    check(
      e.level === level &&
        level >= 0 &&
        level <= maxLevels &&
        positive(e.atMs) &&
        e.atMs > last &&
        (partial ? e.atMs <= r.elapsedMs : e.atMs < r.elapsedMs),
    )
    check(
      Array.isArray(e.intervals) &&
        e.intervals.length === 3 &&
        e.intervals.every((v) => (partial && v === -1) || (positive(v) && (partial || v <= 1000))),
    )
    check(
      (partial ? reading(e.syncMs) : number(e.syncMs)) &&
        reading(e.taskMs) &&
        (e.taskMs <= 0 || e.taskMs >= 50),
    )
    check(!r.tasksCovered || e.taskMs >= 0)
    last = e.atMs
  })
  if (!partial) check(level === 0)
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
  const ok = end <= 1.02 * baseline && slope <= 0.002 * baseline
  return {
    baseline,
    end,
    slope,
    trend: status(eligible && (!ok || valid), ok),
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
      data.scenarioVersion === 1,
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
  if (r === 'incomplete' || r === 'interrupted') return { hz, workload: 'unknown' }
  validate(mode, r)
  const n = r.frames - 1
  const fps = (n * 1000) / r.elapsedMs
  check(Number.isFinite(fps))
  const missedSlots = hz < 0 ? -1 : Math.max(0, Math.floor((r.elapsedMs / 1000) * hz) - n)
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
    const ok = r.terrain.every((e) => Math.max(e.syncMs, e.taskMs, ...e.intervals) <= 50)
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

export const reportLimit = 32768

export function exportReport(data: Evidence) {
  const json = JSON.stringify({ schema: 1, data, results: score(data) })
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
