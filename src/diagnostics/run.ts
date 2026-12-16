import type { DeviceAdapter, FrameSample, Scenario } from '../core/contracts'
import { calibrate, dimensions, Pass, runLimitMs, type Calibration, type Result } from './metrics'
import type { Interruption } from './report'

type Observation = {
  calibration: Calibration
  result: Result
  manualConfirmed: boolean
  interruption?: Interruption
}

interface Controls {
  progress: (text: string) => void
  launch: (start: () => void) => void
  manual: (confirm: () => void) => void
}

export function measure(
  adapter: DeviceAdapter,
  mode: Scenario,
  signal: AbortSignal,
  ui: Controls,
): Promise<Observation> {
  return new Promise((resolve) => {
    const pass = new Pass(mode)
    const times = new Float64Array(4097)
    const scale = devicePixelRatio
    const events = new AbortController()
    const options = { signal: events.signal }
    let count = 0,
      raf = 0,
      drain = 0,
      previous = -1
    // Let the browser retire the previous canvas and present the empty
    // viewport before starting the full unloaded calibration window.
    let settling = 2
    let stage: 'calibrate' | 'ready' | 'begin' | 'flight' | 'drain' = 'calibrate'
    let phase: FrameSample['phase'] | undefined
    let loaded = false,
      confirmed = false,
      covered = false
    let calibration: Calibration = null
    let observer: PerformanceObserver | undefined
    let started = performance.now(),
      last = started,
      wall = Date.now()
    const unsubscribe = adapter.onFrame(checkFrame)
    const timer = window.setInterval(() => {
      const now = performance.now()
      const limit = stage === 'begin' ? 30000 : stage === 'ready' ? 120000 : 1500
      if (
        now - last > limit ||
        now - started > runLimitMs ||
        Math.abs(Date.now() - wall - (now - started)) > 1000
      )
        finish('timeout')
      else if (devicePixelRatio !== scale) resize()
    }, 500)

    function tasks(entries: PerformanceEntry[]) {
      for (const e of entries) pass.task(e.startTime, e.duration)
    }

    function finish(interruption?: Interruption) {
      if (events.signal.aborted) return
      const stoppedAtMs = performance.now()
      events.abort()
      cancelAnimationFrame(raf)
      clearInterval(timer)
      clearTimeout(drain)
      unsubscribe()
      if (observer) {
        tasks(observer.takeRecords())
        observer.disconnect()
      }
      if (stage === 'begin' || stage === 'flight' || stage === 'drain') adapter.end()
      const missing =
        interruption === 'scene' || interruption === 'calibration' || interruption === 'slow'
      if (interruption && !missing) pass.abort()
      const result = missing ? 'incomplete' : pass.finish(covered, stoppedAtMs)
      resolve({
        calibration,
        result,
        manualConfirmed: confirmed && typeof result !== 'string',
        ...(interruption && { interruption }),
      })
    }

    function resize() {
      finish('resize')
    }
    function interrupt() {
      finish('page')
    }
    let width = 0,
      height = 0,
      frameTime = -1
    function checkFrame(f: FrameSample) {
      if (events.signal.aborted) return
      if (stage === 'calibrate') loaded = true
      if (stage !== 'flight' && stage !== 'drain') return
      last = performance.now()
      // Even the callback that drops a tick can prove a hitch. Pass also
      // associates delayed GPU results with measured frames during drain.
      pass.frame(confirmed ? { ...f, routeComplete: true } : f)
      if (document.hidden) return interrupt()
      if (!dimensions(mode, f.width, f.height)) return finish('dimensions')
      if (devicePixelRatio !== scale || (width && (width !== f.width || height !== f.height)))
        return resize()
      width = f.width
      height = f.height
      if (frameTime >= 0 && f.timestampMs - frameTime > 1000) return finish('timeout')
      frameTime = f.timestampMs
      if (pass.invalid) return finish('frame')
      if (mode === 'native' && (f.phase !== 'measure' || f.routeComplete)) return finish('frame')
      if (
        mode !== 'native' &&
        (adapter.read().settings.preset !== (mode === 'low' ? 'low' : 'high') ||
          adapter.read().settings.scale !== 1)
      )
        return finish('preset')
      if (confirmed) return finish()
      if (stage === 'flight' && f.routeComplete) {
        stage = 'drain'
        // Allow queued long tasks and delayed GPU timestamps to arrive.
        drain = window.setTimeout(() => finish(phase === 'drain' ? undefined : 'timeout'), 1000)
      }
      const seconds = Math.floor((last - started) / 1000)
      if (seconds !== previous || phase !== f.phase) {
        phase = f.phase
        previous = seconds
        const { preset, scale } = adapter.read().settings
        ui.progress(
          `${f.phase} · ${seconds} s · ${preset} ×${scale} · ${f.width}×${f.height} · ${f.backend}`,
        )
      }
    }

    async function start() {
      if (events.signal.aborted || stage !== 'ready') return
      stage = 'begin'
      last = performance.now()
      ui.progress('Preparing flight…')
      if (mode === 'terrain') {
        try {
          if (PerformanceObserver.supportedEntryTypes.includes('longtask')) {
            observer = new PerformanceObserver(
              (list, _, details?: { droppedEntriesCount?: number }) => {
                if (details?.droppedEntriesCount) covered = false
                tasks(list.getEntries())
              },
            )
            observer.observe({ type: 'longtask' })
            covered = true
          }
        } catch {
          covered = false
        }
      }
      try {
        await adapter.begin(mode)
      } catch (error) {
        if (error instanceof DOMException && error.name === 'IndexSizeError')
          return finish('dimensions')
        return finish('scene')
      }
      if (events.signal.aborted) return
      stage = 'flight'
      last = started = performance.now()
      wall = Date.now()
      if (mode === 'native')
        ui.manual(() => {
          confirmed = true
        })
    }

    function sample(t: number) {
      if (events.signal.aborted) return
      last = performance.now()
      if (settling > 0) {
        settling--
        raf = requestAnimationFrame(sample)
        return
      }
      times[count++] = t
      if (t - times[0]! < 5000 && count < times.length) {
        raf = requestAnimationFrame(sample)
        return
      }
      // A concurrent render loop would measure workload instead of the display.
      calibration = loaded ? null : calibrate(times.subarray(0, count))
      if (mode !== 'native') {
        if (!calibration || calibration.p95 > 1.5 * calibration.median) return finish('calibration')
        const target = mode === 'low' ? 30 : 60
        if ((calibration.intervals * 1000) / calibration.ms < 0.998 * target) return finish('slow')
      }
      stage = 'ready'
      if (mode === 'native') ui.launch(start)
      else void start()
    }

    signal.addEventListener(
      'abort',
      () => finish(signal.reason === 'power' ? 'power' : 'owner'),
      options,
    )
    window.addEventListener('blur', () => finish('focus'), options)
    window.addEventListener('resize', resize, options)
    for (const event of ['pagehide', 'popstate', 'hashchange'])
      window.addEventListener(event, interrupt, options)
    document.addEventListener('visibilitychange', interrupt, options)
    document.addEventListener('freeze', interrupt, options)
    if (signal.aborted || document.hidden) return interrupt()
    if (!document.hasFocus()) return finish('focus')
    ui.progress('Measuring refresh · keep this tab open for 5 s')
    raf = requestAnimationFrame(sample)
  })
}
