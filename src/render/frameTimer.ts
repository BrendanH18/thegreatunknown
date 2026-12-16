import type { Renderer } from '../core/contracts'
import { sources, type Queries } from './timing/source'
import { glQueries } from './timing/webgl'
import { gpuQueries } from './timing/webgpu'

export interface Timing {
  readonly gpuFrame: number
  readonly gpuMs: number
  readonly gpuDisjoint: boolean
}

export interface FrameTimer {
  begin(frame: number): void
  end(): void
  /** One borrowed observation. Copy its fields before the next read. */
  read(): Timing | undefined
  dispose(): void
}

const disjoint = { gpuFrame: -1, gpuMs: -1, gpuDisjoint: true }

export function frameTimer(renderer: Renderer): FrameTimer | undefined {
  const source = sources.get(renderer)
  if (!source || !source.live() || source.timer || source.backend.trackTimestamp) return
  const { backend, draws, live } = source
  let pool: Queries | undefined
  try {
    if (renderer.backend === 'webgpu' && backend.device) pool = gpuQueries(backend)
    else if (renderer.backend === 'webgl2' && backend.gl) pool = glQueries(backend.gl)
  } catch {
    return
  }
  if (!pool) return
  const queries = pool
  const { capacity } = queries
  const ids = new Float64Array(capacity)
  const sample = { gpuFrame: -1, gpuMs: -1, gpuDisjoint: false }
  let head = 0
  let pending = 0
  let active = -1
  let last = -1
  let before = 0
  let retired = false

  function dispose() {
    if (retired) return
    retired = true
    delete source!.timer
    try {
      queries.dispose()
    } catch {
      // Counter teardown must never prevent the renderer releasing its device.
    }
  }

  const timer: FrameTimer = {
    begin(frame) {
      if (retired) return
      if (!live() || backend.gl?.isContextLost()) return dispose()
      const fresh = Number.isSafeInteger(frame) && frame > last
      if (fresh) last = frame
      if (active !== -1) {
        ids[active] = -1
        return
      }
      if (!fresh || pending === capacity) return
      const slot = (head + pending) % capacity
      try {
        if (!queries.begin(slot)) return
        before = draws()
        ids[slot] = frame
        active = slot
      } catch {
        dispose()
      }
    },
    end() {
      if (retired || active === -1) return
      if (!live() || backend.gl?.isContextLost()) return dispose()
      try {
        // A skipped, failed or double submission isn't one flight frame.
        if (draws() !== before + 1) ids[active] = -1
        queries.end(active)
        pending++
        active = -1
      } catch {
        dispose()
      }
    },
    read() {
      if (retired) return
      if (!live() || backend.gl?.isContextLost()) {
        dispose()
        return
      }
      try {
        const ns = pending ? queries.poll(head) : undefined
        if (queries.disjoint?.()) {
          dispose()
          return disjoint
        }
        if (ns === undefined) return
        const frame = ids[head]!
        head = (head + 1) % capacity
        pending--
        if (frame < 0 || !Number.isSafeInteger(ns) || ns <= 0) return
        sample.gpuFrame = frame
        sample.gpuMs = ns / 1e6
        return sample
      } catch {
        dispose()
        return
      }
    },
    dispose,
  }
  source.timer = timer
  return timer
}
