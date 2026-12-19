import { expect, it, vi } from 'vitest'
import type { Renderer } from '../core/contracts'
import { presentationQueue } from './pacing'
import { sources, type TimingSource } from './timing/source'

function observe(backend: TimingSource['backend']) {
  const renderer = { backend: backend.gl ? 'webgl2' : 'webgpu' } as Renderer
  sources.set(renderer, { backend, draws: () => 1, live: () => true })
  return presentationQueue(renderer)!
}

function context() {
  return {
    SYNC_GPU_COMMANDS_COMPLETE: 37143,
    TIMEOUT_EXPIRED: 37147,
    WAIT_FAILED: 37149,
    fenceSync: vi.fn((): object | null => ({})),
    deleteSync: vi.fn(),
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
  expect(q.ready()).toBe(false)
  expect(q.stats()).toEqual({ enabled: true, pending: 2, deferred: 1, limit: 2 })
  expect(gl.clientWaitSync).toHaveBeenCalledWith(gl.fenceSync.mock.results[0]!.value, 0, 0)
  gl.clientWaitSync.mockReturnValueOnce(37146)
  expect(q.ready()).toBe(true)
  q.submitted()
  expect(q.ready()).toBe(false)
  expect(gl.deleteSync).toHaveBeenCalledTimes(1)
  q.dispose()
  q.dispose()
  expect(gl.deleteSync).toHaveBeenCalledTimes(3)
  expect(q.stats().pending).toBe(0)
})

it('prefers fresh frames during a long stall and restores overlap once caught up', () => {
  const gl = context()
  const q = observe({ gl: gl as unknown as WebGL2RenderingContext })
  q.submitted()
  q.submitted()
  for (let i = 0; i < 3; i++) expect(q.ready()).toBe(false)
  expect(q.stats().limit).toBe(1)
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
  expect(q.stats().limit).toBe(2)
  q.submitted()
  expect(q.ready()).toBe(true)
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
  const done = vi.fn().mockReturnValueOnce(a).mockReturnValueOnce(b)
  const q = observe({ device: { queue: { onSubmittedWorkDone: done } } as unknown as GPUDevice })
  q.submitted()
  q.submitted()
  expect(q.ready()).toBe(false)
  finish()
  await a
  expect(q.ready()).toBe(true)
  expect(q.stats().pending).toBe(1)
  q.dispose()
  lost(Error('retired'))
  await Promise.resolve()
  expect(q.stats().pending).toBe(0)
  expect(q.ready()).toBe(true)
})
