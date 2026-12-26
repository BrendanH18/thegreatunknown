import type { FrameSample, Scenario } from '../core/contracts'

export const frameLimit = 240_000
export const runLimitMs = 1_200_000
// W5's seed 1 lunar cover at 10 m. The globe has no quadtree level.
export const lunarDepth = 18
export const crossingLimit = 128
// 192 steps each way, including the initial pose and two trailing frames.
// Worker waits can increase this up to the terrainReplay safety limit.
export const lunarFrames = (count: number) => count >= 387 && count <= 3600
export const rank = (count: number) => Math.ceil((count * 95) / 100)
const time = (n: number) => Number.isFinite(n) && n >= 0 && n <= 1e12

/** Unloaded rAF timestamps through the first callback at or after five seconds. */
export function calibrate(times: Float64Array) {
  const n = times.length - 1
  if (n < 2 || n > 4096 || !time(times[0]!)) return null
  const gaps = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    const gap = times[i + 1]! - times[i]!
    if (!time(times[i + 1]!) || gap <= 0 || gap > 1000 || times[i]! - times[0]! >= 5000) return null
    gaps[i] = gap
  }
  const ms = times[n]! - times[0]!
  if (ms < 5000) return null
  gaps.sort()
  const median = (gaps[(n - 1) >> 1]! + gaps[n >> 1]!) / 2
  return { intervals: n, ms, median, p95: gaps[rank(n) - 1]! }
}

export type Calibration = ReturnType<typeof calibrate>
export const issues = [
  'interrupted',
  'incomplete',
  'dropped ticks',
  'frame limit',
  'task limit',
  'crossing limit',
] as const
type Issue = (typeof issues)[number]
export type Crossing = {
  frame: number
  level: number
  atMs: number
  intervals: number[]
  syncMs: number
  taskMs: number
}
type Traverse = {
  finalIntervalMs: number
  syncSamples: number
  syncMs: number
  taskMs: number
}

function percentile(values: Float64Array, n: number, available = n) {
  if (available < rank(n)) return -1
  // Missing GPU times rank above all observations.
  return values.subarray(0, available).sort()[rank(n) - 1]!
}

export function dimensions(mode: Scenario, width: number, height: number) {
  if (mode === 'native')
    return Number.isSafeInteger(width) && width > 0 && Number.isSafeInteger(height) && height > 0
  return mode === 'low' ? width === 1920 && height === 1080 : width === 2560 && height === 1440
}

/** One instance per begin(). Only retain scalars from the borrowed callback. */
export class Pass {
  private readonly stamps = new Float64Array(frameLimit + 1)
  private readonly gaps = new Float64Array(frameLimit)
  private readonly sim = new Float64Array(frameLimit)
  private readonly draw = new Float64Array(frameLimit)
  private readonly gpu = new Float64Array(frameLimit)
  private readonly seen = new Uint8Array(frameLimit)
  private readonly sync = new Float64Array(frameLimit)
  private readonly crossings = new Uint32Array(crossingLimit)
  private readonly levels = new Int8Array(crossingLimit)
  private tasks = new Float64Array(2048)
  private readonly peaks = new Float64Array(crossingLimit)
  private taskPeak = 0
  private overflow = false
  private readonly minima = new Float64Array(10).fill(Infinity)
  private taskCount = 0
  private heapCount = 0
  private changes = 0
  private level = -1
  private reachedDepth = false
  private gpuCount = 0
  private gpuInvalid = false
  private count = 0
  private firstId = -1
  private previous = -1
  private last = -1
  private start = -1
  private width = 0
  private height = 0
  private backend: FrameSample['backend'] = 'webgpu'
  private complete = false
  private interruption: Issue | null = null
  private endInterval = false
  private tick = 0
  private longest = 0

  readonly scenario: Scenario
  constructor(scenario: Scenario) {
    this.scenario = scenario
  }

  get invalid() {
    return this.interruption !== null
  }

  abort(reason: Issue = 'interrupted') {
    this.interruption ??= reason
  }

  // The first drain closes the last submitted frame. An interruption can
  // bound observed tasks, but never stands in for an actual frame callback.
  private foldTasks(stoppedAtMs = -1) {
    if (!this.count) return
    const end = this.endInterval
      ? this.stamps[this.count]!
      : Math.max(this.stamps[this.count - 1]!, stoppedAtMs)
    for (let k = 0; k < this.taskCount; k += 2) {
      const at = this.tasks[k]!,
        ms = this.tasks[k + 1]!
      if (at >= end || at + ms <= this.stamps[0]!) continue
      this.taskPeak = Math.max(this.taskPeak, ms)
      for (let i = 0; i < this.changes; i++) {
        const j = this.crossings[i]!
        const until = j + 2 < this.count ? this.stamps[j + 2]! : end
        if (at < until && at + ms > this.stamps[j - 1]!)
          this.peaks[i] = Math.max(this.peaks[i]!, ms)
      }
    }
  }

  /** PerformanceObserver entries use the same time origin as rAF. */
  task(start: number, duration: number) {
    if (!time(start) || !time(duration) || duration < 50) return this.abort()
    if (this.taskCount >= this.tasks.length) {
      if (!this.overflow && !this.endInterval) {
        // Coverage still fails at 1,025 tasks. Preserve pending entries
        // until both time bounds are known, even when delivered ahead of
        // the next frame. A main thread can run at most 20 long tasks/s.
        const pending = new Float64Array(2 * (runLimitMs / 50 + 2))
        pending.set(this.tasks)
        this.tasks = pending
      } else {
        this.foldTasks()
        this.taskCount = 0
      }
      this.overflow = true
    }
    this.tasks[this.taskCount++] = start
    this.tasks[this.taskCount++] = duration
  }

  frame(f: FrameSample) {
    if (this.invalid) return
    const t = f.timestampMs
    const n = this.count
    const mode = this.scenario
    const timed = mode !== 'native' && mode !== 'terrain'
    if (this.previous < 0) {
      this.width = f.width
      this.height = f.height
      this.backend = f.backend
      this.start = t
    }
    if (!Number.isSafeInteger(f.frame) || f.frame < 0 || !time(t) || t <= this.last)
      return this.abort()
    if (
      (f.backend !== 'webgpu' && f.backend !== 'webgl2') ||
      (this.previous >= 0 && f.frame !== this.previous + 1) ||
      !dimensions(mode, f.width, f.height) ||
      f.width !== this.width ||
      f.height !== this.height ||
      f.backend !== this.backend ||
      typeof f.routeComplete !== 'boolean'
    ) {
      this.abort()
      // Keep the actual closing timestamp and work on an interrupted
      // traverse, even if the buffer changed or a callback went missing.
      if (mode !== 'terrain' || !n) return
    }
    // The callback that invalidates replay may itself prove a hitch.
    if (mode !== 'native' && f.droppedSeconds !== 0)
      this.abort(
        typeof f.droppedSeconds === 'number' && f.droppedSeconds > 0
          ? 'dropped ticks'
          : 'interrupted',
      )
    if (f.valid !== true || (this.previous >= 0 && t - this.last > 1000)) this.abort()
    this.previous = f.frame
    this.last = t
    if (f.gpuDisjoint !== false) this.gpuInvalid = true
    if (
      mode !== 'terrain' &&
      (f.terrainCrossing !== false ||
        f.terrainLevel !== -1 ||
        f.terrainMaxLevel !== -1 ||
        f.terrainDirection !== 0)
    )
      return this.abort()

    if (this.complete) {
      if (f.phase !== 'drain') return this.abort()
      if (!this.endInterval) this.stamps[n] = t
      this.endInterval = true
      return this.timestamp(f)
    }

    if (!timed && f.phase !== 'measure') return this.abort()
    if (mode === 'terrain' && f.tickIndex !== 0) this.abort()
    if (f.phase === 'measure') {
      if (n >= frameLimit) {
        this.stamps[n] = t
        this.endInterval = true
        return this.abort('frame limit')
      }
      this.capture(f, n)
    }
    if (this.invalid) return

    // W1 clock starts at the first warm-up callback. Each callback renders
    // after all due ticks, so a boundary may be crossed by up to seven ticks.
    let loop = 0
    if (timed) {
      const tick = f.tickIndex
      const elapsed = ((t - this.start) * 60) / 1000
      const nearest = Math.round(elapsed)
      const tolerance = (2 * Number.EPSILON * t * 60) / 1000
      const expected = Math.abs(nearest - elapsed) <= tolerance ? nearest : Math.floor(elapsed)
      if (tick !== expected || tick < this.tick || tick > this.tick + 8) return this.abort()
      this.tick = tick
      const loops = mode === 'heap' ? 10 : 1
      loop = Math.max(0, Math.min(loops - 1, Math.floor((tick - 900) / 3600)))
      const warming = tick < 900
      const finished = tick >= 900 + 3600 * loops
      if (warming !== (f.phase === 'warmup') || f.routeComplete !== finished) return this.abort()
    }
    if (f.loopIndex !== loop) return this.abort()
    if (f.phase === 'warmup') {
      if (n || f.routeComplete) this.abort()
      return
    }
    if (f.phase !== 'measure') return this.abort()
    this.complete = f.routeComplete
    if (mode === 'heap' && this.heapCount < 600 && this.tick >= 900 + this.heapCount * 60) {
      const minute = Math.floor(this.heapCount++ / 60)
      const bytes = f.heapBytes
      this.minima[minute] =
        Number.isSafeInteger(bytes) && bytes > 0 ? Math.min(this.minima[minute]!, bytes) : -1
    }
  }

  private capture(f: FrameSample, n: number) {
    const t = f.timestampMs
    if (!n) this.firstId = f.frame
    else {
      const gap = t - this.stamps[n - 1]!
      this.longest = Math.max(this.longest, gap)
      this.gaps[n - 1] = gap
    }
    this.stamps[n] = t
    this.sim[n] = time(f.simulationMs) ? f.simulationMs : -1
    this.draw[n] = time(f.submissionMs) ? f.submissionMs : -1
    this.sync[n] = time(f.synchronousMs) ? f.synchronousMs : -1
    this.count++
    this.timestamp(f)
    if (this.scenario === 'terrain') this.terrain(f, n)
  }

  private timestamp(f: FrameSample) {
    const id = f.gpuFrame - this.firstId
    if (f.gpuFrame < 0) return
    if (Number.isSafeInteger(f.gpuFrame) && id < 0) return
    if (
      !Number.isSafeInteger(f.gpuFrame) ||
      id < 0 ||
      id >= this.count ||
      this.seen[id] ||
      !time(f.gpuMs)
    ) {
      this.gpuInvalid = true
      return
    }
    this.seen[id] = 1
    this.gpu[this.gpuCount++] = f.gpuMs
  }

  private terrain(f: FrameSample, n: number) {
    const delta = f.terrainLevel - this.level
    if (
      f.terrainMaxLevel !== lunarDepth ||
      !Number.isInteger(f.terrainLevel) ||
      f.terrainLevel < -1 ||
      f.terrainLevel > lunarDepth ||
      (!n && delta !== 0) ||
      f.terrainCrossing !== (delta !== 0) ||
      f.terrainDirection !== Math.sign(delta)
    )
      return this.abort()
    if (delta) {
      if (this.changes >= crossingLimit) return this.abort('crossing limit')
      this.levels[this.changes] = f.terrainLevel
      this.crossings[this.changes++] = n
    }
    if (f.terrainLevel === lunarDepth) this.reachedDepth = true
    this.level = f.terrainLevel
  }

  /** Flush pending task entries before attesting continuous observer coverage. */
  finish(tasksAvailable = false, stoppedAtMs = -1) {
    const n = this.count
    let issue: Issue | null =
      this.interruption ?? (this.overflow ? 'task limit' : !this.complete ? 'incomplete' : null)
    if (n < (this.scenario === 'terrain' ? 1 : 2) || (issue && this.scenario === 'native'))
      return this.invalid ? ('interrupted' as const) : ('incomplete' as const)
    const tasksCovered = this.scenario === 'terrain' && tasksAvailable === true && !this.overflow
    const terrain: Crossing[] = []
    let traverse: Traverse | undefined
    if (this.scenario === 'terrain') {
      this.foldTasks(stoppedAtMs)
      traverse = {
        finalIntervalMs: this.endInterval ? this.stamps[n]! - this.stamps[n - 1]! : -1,
        syncSamples: 0,
        syncMs: -1,
        taskMs: this.taskPeak || (tasksCovered ? 0 : -1),
      }
      for (let i = 0; i < n; i++) {
        const ms = this.sync[i]!
        if (ms < 0) continue
        traverse.syncSamples++
        traverse.syncMs = Math.max(traverse.syncMs, ms)
      }
      if (
        !this.endInterval ||
        traverse.syncSamples !== n ||
        !lunarFrames(n) ||
        !this.reachedDepth ||
        this.level !== -1 ||
        this.crossings[this.changes - 1]! + 2 >= n
      )
        issue ??= 'incomplete'
      for (let i = 0; i < this.changes; i++) {
        const j = this.crossings[i]!
        const intervals = []
        let syncMs = -1
        for (let k = j - 1; k <= j + 1; k++) {
          const known = k + 1 < n || (k + 1 === n && this.endInterval)
          intervals.push(known ? this.stamps[k + 1]! - this.stamps[k]! : -1)
          if (!known || k >= n || this.sync[k]! < 0) issue ??= 'incomplete'
          if (k < n) syncMs = Math.max(syncMs, this.sync[k]!)
        }
        terrain.push({
          frame: j,
          level: this.levels[i]!,
          atMs: this.stamps[j]! - this.stamps[0]!,
          intervals,
          syncMs,
          taskMs: this.peaks[i]! || (tasksCovered ? 0 : -1),
        })
      }
    }
    return {
      issue,
      tasksCovered,
      routeComplete: this.complete,
      width: this.width,
      height: this.height,
      backend: this.backend,
      frames: n,
      warmupMs: this.stamps[0]! - this.start,
      elapsedMs: this.stamps[n - 1]! - this.stamps[0]!,
      longestMs: n > 1 ? this.longest : -1,
      intervalP95: n > 1 ? percentile(this.gaps, n - 1) : -1,
      simulationP95: this.sim.includes(-1) ? -1 : percentile(this.sim, n),
      submissionP95: this.draw.includes(-1) ? -1 : percentile(this.draw, n),
      gpuSamples: this.gpuCount,
      gpuInvalid: this.gpuInvalid,
      gpuP95: this.gpuInvalid ? -1 : percentile(this.gpu, n, this.gpuCount),
      minima: this.heapCount === 600 && !this.minima.includes(-1) ? Array.from(this.minima) : [],
      terrainMaxLevel: this.scenario === 'terrain' ? lunarDepth : -1,
      terrain,
      ...(traverse && { traverse }),
    }
  }
}

export type Result = ReturnType<Pass['finish']>
