import { createLoop } from '../core'
import type { Action, DeviceAdapter, FrameSample, Scenario, Session } from '../core/contracts'
import type { Play } from './play'
import { deviceAllowed } from './deviceAllowed'
import { createReplay } from './replay'
import { requiredSize } from './viewQuality'

type Startup = Pick<DeviceAdapter, 'startupMs' | 'startupBytes' | 'cold' | 'sha'>
type Timing = Pick<
  PerformanceResourceTiming,
  'transferSize' | 'encodedBodySize' | 'responseEnd' | 'workerStart'
>

export function navigation(
  sha: string,
  ms: number,
  interrupted: boolean,
  entries: readonly Timing[],
  observedThrough = ms,
): Startup {
  let bytes = 0
  // Require a real document plus its module graph. Missing or cached
  // sizes cannot establish the cold transfer cap.
  let cold = !interrupted && entries.length > 1 && ms > 0
  let partial = entries.length < 2
  for (const r of entries) {
    if (
      !Number.isSafeInteger(r.transferSize) ||
      r.transferSize <= 0 ||
      !(r.responseEnd > 0 && r.responseEnd <= observedThrough) ||
      !Number.isSafeInteger(r.encodedBodySize) ||
      !Number.isFinite(r.workerStart) ||
      r.encodedBodySize <= 0
    )
      partial = true
    if (r.workerStart > 0 || r.transferSize < r.encodedBodySize) cold = false
    bytes += r.transferSize
  }
  if (!Number.isSafeInteger(bytes)) partial = true
  return { sha, startupMs: ms, startupBytes: partial ? -1 : bytes, cold: cold && !partial }
}

export interface MeasuredFlight {
  play: Pick<Play, 'read' | 'dispatch' | 'step' | 'update' | 'look'>
  canvas: Pick<HTMLCanvasElement, 'width' | 'height'>
  backend: FrameSample['backend']
  draw(session: Session, seconds: number, sample: Sample): void
  readTiming?(): Pick<FrameSample, 'gpuFrame' | 'gpuMs' | 'gpuDisjoint'> | undefined
  /** Reject a script if any warm textures or required scene features are missing. */
  ready(): boolean
  warmed(): boolean
  dispose(): void
}
type Prepare = (route: Scenario, signal: AbortSignal) => Promise<MeasuredFlight>

export type Sample = { -readonly [K in keyof FrameSample]: FrameSample[K] }

function empty(): Sample {
  return {
    frame: -1,
    timestampMs: 0,
    tickIndex: 0,
    droppedSeconds: 0,
    simulationMs: -1,
    submissionMs: -1,
    synchronousMs: -1,
    width: 0,
    height: 0,
    backend: 'webgl2',
    terrainCrossing: false,
    terrainLevel: -1,
    terrainMaxLevel: -1,
    terrainDirection: 0,
    phase: 'idle',
    loopIndex: 0,
    gpuFrame: -1,
    gpuMs: -1,
    gpuDisjoint: false,
    heapBytes: -1,
    routeComplete: false,
    valid: false,
  }
}

export function createDevice(
  startup: Startup,
  prepare: Prepare,
  releaseOpening?: () => void,
): DeviceAdapter {
  let sample = empty()
  const listeners = new Set<(event: FrameSample) => void>()
  const publish = (callback: (event: FrameSample) => void) => callback(sample)
  let active: AbortController | undefined
  let manual = false
  let view: MeasuredFlight | undefined
  const timing = performance as Performance & { memory?: { usedJSHeapSize: number } }
  function end() {
    releaseOpening?.()
    const old = active
    active = undefined
    view = undefined
    manual = false
    old?.abort()
  }
  async function begin(mode: Scenario) {
    if (active) throw new Error('A flight is already active')
    if (
      mode !== 'high' &&
      mode !== 'low' &&
      mode !== 'heap' &&
      mode !== 'native' &&
      mode !== 'terrain'
    )
      throw new Error('Route unavailable')
    releaseOpening?.()
    const pending = new AbortController()
    const signal = pending.signal
    active = pending
    manual = mode === 'native'
    sample = empty()
    try {
      const flight = await new Promise<MeasuredFlight>((resolve, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true })
        prepare(mode, signal).then((result) => {
          signal.addEventListener('abort', () => result.dispose(), { once: true })
          if (signal.aborted) result.dispose()
          else resolve(result)
        }, reject)
      })
      signal.throwIfAborted()
      view = flight
      const { play, canvas } = flight
      const size = requiredSize(mode)
      const fits = () => !size || (canvas.width === size[0] && canvas.height === size[1])
      const { journal, flight: initial, settings } = play.read()
      if (!fits()) throw new DOMException('Required display size unavailable', 'IndexSizeError')
      if (
        !flight.ready() ||
        journal.mode !== 'sandbox' ||
        journal.seed !== 1 ||
        initial.time !== 0 ||
        initial.primary.body.id !== 'earth' ||
        !(Math.abs(initial.altitude - 400000) <= 0.01) ||
        (!manual && (settings.preset !== (mode === 'low' ? 'low' : 'high') || settings.scale !== 1))
      )
        throw new Error('Flight not prepared')
      const route = mode === 'terrain' ? undefined : createReplay(mode, play.dispatch)
      let warmed = manual
      let start = 0,
        request = 0
      const clock = createLoop({
        step(seconds) {
          route?.step()
          play.step(seconds)
        },
        render(alpha, seconds) {
          if (!route) throw Error('Unexpected terrain tick')
          sample.simulationMs = performance.now() - start
          const session = play.update(alpha, seconds)
          flight.draw(session, seconds, sample)
          sample.phase = route.phase
          sample.loopIndex = route.loopIndex
          sample.valid = flight.ready() && fits() && route.check(session, play.look.yaw)
          if (!warmed && sample.phase === 'measure') {
            warmed = flight.warmed()
            sample.valid &&= warmed
          }
          sample.routeComplete = route.complete
          sample.heapBytes = mode === 'heap' ? (timing.memory?.usedJSHeapSize ?? -1) : -1
        },
      })
      function frame(timestamp: number) {
        if (signal.aborted) return
        start = performance.now()
        sample.frame++
        sample.timestampMs = timestamp
        sample.backend = flight.backend
        sample.gpuFrame = sample.gpuMs = sample.submissionMs = sample.simulationMs = -1
        sample.gpuDisjoint = sample.terrainCrossing = false
        sample.terrainDirection = 0
        try {
          if (sample.routeComplete) {
            // Drain asynchronous counters without submitting more commands.
            sample.phase = 'drain'
            sample.valid = flight.ready() && fits()
          } else if (route) {
            clock.tick(timestamp)
            sample.tickIndex = route.ticks
            sample.droppedSeconds = Number(clock.stats().droppedSeconds)
            if (!manual && sample.droppedSeconds) sample.valid = false
          } else {
            // W5 moves the camera on each submitted frame at a fixed epoch.
            sample.phase = 'measure'
            sample.valid = false
            flight.draw(play.update(0, 0), 0, sample)
            sample.valid &&= flight.ready() && fits()
          }
          const observation = flight.readTiming?.()
          if (observation) {
            sample.gpuFrame = observation.gpuFrame
            sample.gpuMs = observation.gpuMs
            sample.gpuDisjoint = observation.gpuDisjoint
          }
        } catch {
          sample.valid = false
        }
        sample.width = canvas.width
        sample.height = canvas.height
        if (!sample.valid) sample.routeComplete = false
        sample.synchronousMs = performance.now() - start
        if (signal.aborted) return
        listeners.forEach(publish)
        if (!signal.aborted) {
          if (sample.valid) request = requestAnimationFrame(frame)
          else end()
        }
      }
      signal.addEventListener(
        'abort',
        () => {
          cancelAnimationFrame(request)
          clock.dispose()
        },
        { once: true },
      )
      // The first frame is published strictly after begin resolves.
      request = requestAnimationFrame(frame)
    } catch (error) {
      if (active === pending) end()
      throw error
    }
  }
  return {
    ...startup,
    scenarioVersion: 2,
    read() {
      if (!view) throw new Error('No test flight')
      return view.play.read()
    },
    dispatch(a: Action) {
      if (manual && deviceAllowed(a)) view?.play.dispatch(a)
    },
    metrics: () => sample,
    onFrame(callback) {
      listeners.add(callback)
      return () => {
        listeners.delete(callback)
      }
    },
    begin,
    end,
  }
}
