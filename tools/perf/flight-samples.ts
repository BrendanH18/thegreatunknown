import type { DeviceAdapter, FrameSample } from '../../src/core/contracts'

interface Sample extends FrameSample {
  receivedMs: number
  stage: string
  draws: number
  pipelines: number
  fuel: number
  pitch: number
}

declare global {
  interface Window {
    observeFlight: (adapter: DeviceAdapter) => void
    trace: {
      frames: Sample[]
      stage: string
      stop: () => void
      prewarm: { start: number; end: number; draws: number; pipelines: number }
      preset: string
      scale: number
    }
  }
}

// Installed only in the profiler's browser context, never in the shipped game.
// Count graphics API calls. Neither pipeline creation nor draw is a GPU timer.
export function install() {
  window.observeFlight = async (adapter) => {
    let draws = 0,
      pipelines = 0
    function count(type: string, names: string[], increment: () => void) {
      const constructor = Reflect.get(window, type)
      if (!constructor) return
      for (const name of names) {
        const proto = constructor.prototype
        const original = proto[name]
        if (original)
          proto[name] = function (this: unknown, ...args: unknown[]) {
            increment()
            return Reflect.apply(original, this, args)
          }
      }
    }
    count('GPUDevice', ['createRenderPipeline', 'createRenderPipelineAsync'], () => pipelines++)
    count('WebGL2RenderingContext', ['linkProgram'], () => pipelines++)
    count(
      'GPURenderPassEncoder',
      ['draw', 'drawIndexed', 'drawIndirect', 'drawIndexedIndirect'],
      () => draws++,
    )
    count(
      'WebGL2RenderingContext',
      [
        'drawArrays',
        'drawElements',
        'drawArraysInstanced',
        'drawElementsInstanced',
        'drawRangeElements',
      ],
      () => draws++,
    )
    const frames: Sample[] = []
    const unsubscribe = adapter.onFrame((f) => {
      if (frames.length >= 10000) throw Error('Trace full')
      const { ship, controls } = adapter.read().flight
      frames.push({
        ...f,
        receivedMs: performance.now(),
        stage: window.trace.stage,
        draws,
        pipelines,
        fuel: ship.fuel,
        pitch: controls.pitch,
      })
      draws = pipelines = 0
    })
    const start = performance.now()
    await adapter.begin('native')
    const { preset, scale } = adapter.read().settings
    window.trace = {
      prewarm: { start, end: performance.now(), draws, pipelines },
      preset,
      scale,
      frames,
      stage: 'opening',
      stop() {
        unsubscribe()
        adapter.end()
      },
    }
    draws = pipelines = 0
  }
}

function stats(values: number[]) {
  if (!values.length) return null
  const first = values[0]
  values.sort((a, b) => a - b)
  return { first, p95: values[Math.ceil(values.length * 0.95) - 1], max: values.at(-1) }
}

export function summarize(frames: Sample[], captures: { start: number; end: number }[]) {
  // Attribute each gap to the phase receiving its callback, retaining the
  // gap from the previous phase. Keep prewarm and first callbacks separate.
  const gaps = frames.map((f, i) => (i ? f.timestampMs - frames[i - 1]!.timestampMs : 0))
  function group(rows: Sample[]) {
    const intervals = rows.filter((f) => f.frame > 0).map((f) => gaps[f.frame]!)
    return {
      frames: rows.length,
      fps: (intervals.length * 1000) / intervals.reduce((sum, n) => sum + n, 0),
      intervalMs: stats(intervals),
      over50ms: intervals.filter((n) => n > 50).length,
      simulationMs: stats(rows.map((f) => f.simulationMs)),
      submissionMs: stats(rows.map((f) => f.submissionMs)),
      synchronousMs: stats(rows.map((f) => f.synchronousMs)),
      draws: stats(rows.map((f) => f.draws)),
      newPipelines: rows.reduce((n, f) => n + f.pipelines, 0),
    }
  }
  const gpu = new Map<number, number>()
  let invalid = false
  for (const f of frames) {
    if (f.gpuDisjoint) invalid = true
    if (f.gpuFrame < 0) continue
    if (
      !Number.isInteger(f.gpuFrame) ||
      f.gpuFrame > f.frame ||
      gpu.has(f.gpuFrame) ||
      !Number.isFinite(f.gpuMs) ||
      f.gpuMs < 0
    )
      invalid = true
    gpu.set(f.gpuFrame, f.gpuMs)
  }
  const stages = new Set(frames.map((f) => f.stage))
  const worst = gaps.indexOf(Math.max(...gaps))
  return {
    overall: group(frames),
    worstFrame: worst,
    worstStage: frames[worst]!.stage,
    transitions: group(frames.filter((f) => f.stage !== 'opening')),
    captureDurationMs: stats(captures.map((c) => c.end - c.start)),
    captureOverlapIntervalMs: stats(
      frames
        .filter(
          (f, i) =>
            i &&
            captures.some((c) => c.start < f.timestampMs && c.end > frames[i - 1]!.timestampMs),
        )
        .map((f) => gaps[f.frame]!),
    ),
    droppedSeconds: frames.at(-1)!.droppedSeconds,
    gpuSamples: gpu.size,
    gpuInvalid: invalid,
    gpuMs: invalid || gpu.size !== frames.length ? null : stats([...gpu.values()]),
    stages: Object.fromEntries(
      [...stages].map((s) => [s, group(frames.filter((f) => f.stage === s))]),
    ),
  }
}
