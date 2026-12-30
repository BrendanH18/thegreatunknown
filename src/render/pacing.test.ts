import { afterEach, expect, it, vi } from 'vitest'
import type { Renderer } from '../core/contracts'
import { presentationQueue } from './pacing'
import { sources, type TimingSource } from './timing/source'

afterEach(() => vi.restoreAllMocks())

function observe(backend: TimingSource['backend'], draws = 0) {
  const renderer = { backend: backend.gl ? 'webgl2' : 'webgpu' } as Renderer
  sources.set(renderer, { backend, draws: () => draws, live: () => true })
  const queue = presentationQueue(renderer)!
  return {
    ...queue,
    refused: queue.submitted,
    submitted() {
      draws++
      queue.submitted()
    },
  }
}

function context() {
  let id = 0
  return {
    SYNC_GPU_COMMANDS_COMPLETE: 37143,
    TIMEOUT_EXPIRED: 37147,
    WAIT_FAILED: 37149,
    fenceSync: vi.fn((): object | null => ({ id: id++ })),
    deleteSync: vi.fn(),
    flush: vi.fn(),
    clientWaitSync: vi.fn(() => 37147),
  }
}

it('never waits for GL, bounds the queue and releases finished and pending fences once', () => {
  const gl = context()
  const q = observe({ gl: gl as unknown as WebGL2RenderingContext })
  expect(q.ready()).toBe(true)
  q.submitted()
  expect(q.ready()).toBe(true)
  q.submitted()
  expect(q.ready()).toBe(true)
  q.submitted()
  expect(q.ready()).toBe(false)
  expect(q.stats()).toEqual({ enabled: true, pending: 3, deferred: 1, limit: 3 })
  expect(gl.clientWaitSync).toHaveBeenCalledWith(gl.fenceSync.mock.results[0]!.value, 0, 0)
  gl.clientWaitSync.mockReturnValueOnce(37146)
  expect(q.ready()).toBe(true)
  q.submitted()
  expect(q.ready()).toBe(false)
  expect(gl.deleteSync).toHaveBeenCalledTimes(1)
  q.dispose()
  q.dispose()
  expect(gl.deleteSync.mock.calls.flat()).toEqual(gl.fenceSync.mock.results.map((r) => r.value))
  expect(gl.deleteSync).toHaveBeenCalledTimes(4)
  expect(q.stats().pending).toBe(0)
})

it('keeps drawing if fast frames post their completions on the third callback', () => {
  const gl = context()
  const q = observe({ gl: gl as unknown as WebGL2RenderingContext })
  for (let i = 0; i < 120; i++) {
    if (i >= 3) gl.clientWaitSync.mockReturnValueOnce(37146)
    expect(q.ready()).toBe(true)
    q.submitted()
  }
  expect(q.stats().deferred).toBe(0)
  q.dispose()
  expect(gl.deleteSync).toHaveBeenCalledTimes(120)
})

it('does not fence declined draws and submits each real fence to the driver', () => {
  const gl = context()
  const q = observe({ gl: gl as unknown as WebGL2RenderingContext }, 3)
  q.refused()
  q.refused()
  expect(q.ready()).toBe(true)
  expect(q.stats().pending).toBe(0)
  expect(gl.fenceSync).not.toHaveBeenCalled()
  q.submitted()
  q.refused()
  expect(q.ready()).toBe(false)
  expect(gl.flush).toHaveBeenCalledOnce()
  expect(gl.flush.mock.invocationCallOrder[0]).toBeGreaterThan(
    gl.fenceSync.mock.invocationCallOrder[0]!,
  )
  gl.clientWaitSync.mockReturnValueOnce(37146)
  expect(q.ready()).toBe(true)
  q.submitted()
  expect(q.ready()).toBe(true)
  expect(q.stats()).toMatchObject({ pending: 1, limit: 3 })
  q.dispose()
})

it.each([
  [60, 5, 12, 0],
  [60, 8, 10, 0],
  [60, 4, 20, 0],
  [120, 3, 6, 0],
  [90, 6, 28, 14],
  [144, 4, 4, 20],
  [240, 2, 6, 18],
])(
  'restores overlap at %i Hz after one hitch with %i ms CPU, %i ms GPU and %i ms reporting lag',
  (hz, cpu, gpu, lag) => {
    let now = 0,
      end = 0
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    const gl = context()
    gl.fenceSync.mockImplementation(() => {
      end = Math.max(end, now + cpu) + gpu
      return { end: end + lag }
    })
    gl.clientWaitSync.mockImplementation((fence?: { end: number }) =>
      fence!.end <= now ? 37146 : gl.TIMEOUT_EXPIRED,
    )
    const q = observe({ gl: gl as unknown as WebGL2RenderingContext })
    const counts = [0, 0, 0]
    for (let i = 0; i < 3 * hz; i++) {
      now = (i * 1000) / hz
      if (i === hz) end += 80
      if (!q.ready()) continue
      const second = Math.floor(i / hz)
      counts[second] = counts[second]! + 1
      q.submitted()
    }
    // A slot can only be reused at the first display callback after
    // completion. At 144 Hz even a 28 ms round trip needs five callbacks.
    const callbacks = Math.ceil(((cpu + gpu + lag) * hz) / 1000)
    const capacity = Math.min(hz, 1000 / gpu, (3 * hz) / callbacks)
    expect(counts[0]).toBeGreaterThanOrEqual(capacity - 1)
    expect(counts[1]).toBeLessThan(counts[0]!)
    expect(counts[2]).toBeGreaterThanOrEqual(counts[0]! - 1)
    expect(q.stats().limit).toBe(3)
    expect(q.slow()).toBe(false)
    q.dispose()
  },
)

it('recognises slow menu draws before transfer without counting idle time or repeat polls', () => {
  let now = 0
  vi.spyOn(performance, 'now').mockImplementation(() => now)
  const gl = context()
  const q = observe({ gl: gl as unknown as WebGL2RenderingContext }, 1)
  function menuDraw(ms: number) {
    q.submitted()
    now += ms
    gl.clientWaitSync.mockReturnValueOnce(37146)
    expect(q.ready()).toBe(true)
    for (let i = 0; i < 5; i++) {
      now += 1000
      expect(q.ready()).toBe(true)
    }
  }
  menuDraw(400)
  expect(q.slow()).toBe(false)
  menuDraw(240)
  expect(q.slow()).toBe(false)
  menuDraw(150)
  expect(q.slow()).toBe(true)
  for (let i = 0; i < 6; i++) menuDraw(16)
  expect(q.slow()).toBe(false)
  q.dispose()
})

it('forgets isolated stalls when healthy frames overlap before Earth Return', () => {
  let now = 0
  vi.spyOn(performance, 'now').mockImplementation(() => now)
  const gl = context()
  gl.fenceSync.mockImplementation(() => ({ end: now + 17 }))
  gl.clientWaitSync.mockImplementation((fence?: { end: number }) =>
    fence!.end <= now ? 37146 : gl.TIMEOUT_EXPIRED,
  )
  const q = observe({ gl: gl as unknown as WebGL2RenderingContext })
  for (let i = 0; i < 6; i++) {
    for (let frame = 0; frame < 60; frame++) {
      q.submitted()
      now += 1000 / 60
      expect(q.ready()).toBe(true)
      expect(q.stats().pending).toBe(1)
    }
    now += 150
    expect(q.ready()).toBe(true)
    expect(q.stats().pending).toBe(0)
  }
  // Open, prepare and confirm, each with a single menu redraw.
  for (let i = 0; i < 3; i++) {
    q.submitted()
    now += 34
    expect(q.ready()).toBe(true)
  }
  expect(q.slow()).toBe(false)
  q.dispose()
})

it('prefers fresh frames during repeated long waits and restores overlap once caught up', () => {
  let now = 0
  vi.spyOn(performance, 'now').mockImplementation(() => now)
  const gl = context()
  const q = observe({ gl: gl as unknown as WebGL2RenderingContext })
  q.submitted()
  q.submitted()
  q.submitted()
  function wait() {
    for (let i = 0; i < 8; i++) {
      now += 17
      expect(q.ready()).toBe(false)
    }
  }
  wait()
  expect(q.stats().limit).toBe(3)
  gl.clientWaitSync.mockReturnValueOnce(37146)
  expect(q.ready()).toBe(true)
  q.submitted()
  wait()
  expect(q.stats().limit).toBe(1)
  gl.clientWaitSync.mockReturnValueOnce(37146)
  expect(q.ready()).toBe(false)
  gl.clientWaitSync.mockReturnValueOnce(37146)
  expect(q.ready()).toBe(false)
  gl.clientWaitSync.mockReturnValueOnce(37146)
  expect(q.ready()).toBe(true)
  q.submitted()
  expect(q.ready()).toBe(false)
  gl.clientWaitSync.mockReturnValueOnce(37146)
  expect(q.ready()).toBe(true)
  q.submitted()
  gl.clientWaitSync.mockReturnValueOnce(37146)
  expect(q.ready()).toBe(true)
  expect(q.stats().limit).toBe(3)
  q.submitted()
  expect(q.ready()).toBe(true)
  q.dispose()
})

function slowOpening() {
  let now = 0
  vi.spyOn(performance, 'now').mockImplementation(() => now)
  const gl = context()
  const q = observe({ gl: gl as unknown as WebGL2RenderingContext }, 2)
  q.submitted()
  for (let i = 0; i < 8; i++) {
    now += 17
    expect(q.ready()).toBe(false)
  }
  gl.clientWaitSync.mockReturnValueOnce(37146)
  expect(q.ready()).toBe(true)
  return { gl, q, advance: (ms: number) => (now += ms) }
}

it('keeps the opening limit until the first short wait on a slow display', () => {
  const { gl, q, advance } = slowOpening()
  q.submitted()
  expect(q.ready()).toBe(false)
  advance(17)
  gl.clientWaitSync.mockReturnValueOnce(37146)
  expect(q.ready()).toBe(true)
  expect(q.stats().limit).toBe(3)
  q.dispose()
})

it('does not count an idle map as recovery from a GPU backlog', () => {
  const { gl, q, advance } = slowOpening()
  for (let i = 0; i < 20; i++) {
    advance(17)
    expect(q.ready()).toBe(true)
    q.refused()
  }
  expect(q.stats()).toMatchObject({ limit: 1, pending: 0 })
  q.submitted()
  advance(17)
  expect(q.ready()).toBe(false)
  // One late callback can hide a slow frame even without repeated polls.
  advance(170)
  gl.clientWaitSync.mockReturnValueOnce(37146)
  expect(q.ready()).toBe(true)
  expect(q.stats().limit).toBe(1)
  q.submitted()
  advance(17)
  gl.clientWaitSync.mockReturnValueOnce(37146)
  expect(q.ready()).toBe(true)
  expect(q.stats().limit).toBe(3)
  q.dispose()
})

it('does not add WebGPU work behind a frame that outlasted the stall threshold', async () => {
  let now = 0
  vi.spyOn(performance, 'now').mockImplementation(() => now)
  let resolve!: () => void
  const promise = new Promise<void>((finish) => (resolve = finish))
  const queue = { onSubmittedWorkDone: () => promise }
  const q = observe({ device: { queue } as unknown as GPUDevice })
  q.submitted()
  now = 99
  expect(q.ready()).toBe(true)
  q.submitted()
  now = 100
  expect(q.ready()).toBe(true)
  now = 199
  expect(q.ready()).toBe(false)
  resolve()
  await promise
  expect(q.ready()).toBe(true)
  expect(q.stats()).toMatchObject({ limit: 3, pending: 0, deferred: 1 })
  q.dispose()
})

it('falls back if a retiring device can no longer issue a completion promise', () => {
  const done = vi.fn(() => {
    throw Error('lost')
  })
  const q = observe({ device: { queue: { onSubmittedWorkDone: done } } as unknown as GPUDevice })
  q.submitted()
  expect(q.stats()).toMatchObject({ pending: 0, enabled: false })
  expect(q.ready()).toBe(true)
})

it('falls back to ordinary rendering when a fence cannot be placed or polled', () => {
  for (const failed of ['place', 'poll']) {
    const gl = context()
    const q = observe({ gl: gl as unknown as WebGL2RenderingContext })
    q.submitted()
    if (failed === 'place') gl.fenceSync.mockReturnValueOnce(null)
    else gl.clientWaitSync.mockReturnValueOnce(gl.WAIT_FAILED)
    q.submitted()
    expect(q.ready()).toBe(true)
    expect(q.stats().enabled).toBe(false)
    expect(gl.deleteSync).toHaveBeenCalledTimes(failed === 'place' ? 1 : 2)
  }
})

it('reopens a WebGPU slot on completion and ignores late work after retirement', async () => {
  let finish!: () => void
  let lost!: (error: Error) => void
  const a = new Promise<void>((resolve) => (finish = resolve))
  const b = new Promise<void>((_, reject) => (lost = reject))
  let settle!: () => void
  const late = new Promise<void>((resolve) => (settle = resolve))
  const done = vi.fn().mockReturnValueOnce(a).mockReturnValueOnce(late).mockReturnValue(b)
  const q = observe({ device: { queue: { onSubmittedWorkDone: done } } as unknown as GPUDevice })
  q.submitted()
  q.submitted()
  q.submitted()
  expect(q.ready()).toBe(false)
  finish()
  await a
  expect(q.ready()).toBe(true)
  expect(q.stats().pending).toBe(2)
  q.dispose()
  settle()
  await late
  expect(q.stats()).toMatchObject({ pending: 0, enabled: false })
  lost(Error('retired'))
  await Promise.resolve()
  expect(q.stats().pending).toBe(0)
  expect(q.ready()).toBe(true)
})
