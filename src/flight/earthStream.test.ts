import { afterEach, expect, it, vi } from 'vitest'
import type { MapDecoder } from '../core/contracts'
import { advanceHiddenEarth, earthDecoder, nextEarthWake } from './earthStream'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const pending = () => ({ mapTransferBusy: false, mapDecodedBytes: 4096 })

it('forwards a tail request through the deadline and tears it down on retirement', async () => {
  vi.useFakeTimers()
  const decode = vi.fn<MapDecoder['decode']>(
    (_, signal) =>
      new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason))),
  )
  const decoder = earthDecoder({ decode, dispose: vi.fn(), stats: () => ({}) })
  const owner = new AbortController()
  const job = decoder.decode('cloud', owner.signal, 'mip-tail')
  expect(decode).toHaveBeenCalledWith('cloud', expect.any(AbortSignal), 'mip-tail')
  owner.abort()
  await expect(job).rejects.toMatchObject({ name: 'AbortError' })
  expect(vi.getTimerCount()).toBe(0)
  decoder.dispose()
})

it('leaves unsettled and empty map queues alone', () => {
  const draw = vi.fn()
  const pumpHiddenEarth = vi.fn(() => true)
  for (const stats of [
    () => ({ ...pending(), mapTransferBusy: true }),
    () => ({ ...pending(), mapDecodedBytes: 0 }),
  ]) {
    expect(advanceHiddenEarth({ stats, pumpHiddenEarth }, true, draw)).toBe(false)
    expect(advanceHiddenEarth({ stats, pumpHiddenEarth }, false, draw)).toBe(false)
  }
  expect(pumpHiddenEarth).not.toHaveBeenCalled()
  expect(draw).not.toHaveBeenCalled()
})

it('preserves a single draw for ordinary renderers, replacements and declines', () => {
  const draw = vi.fn()
  const pumpHiddenEarth = vi.fn(() => false)
  const gpu = { stats: pending, pumpHiddenEarth }
  advanceHiddenEarth({ stats: pending }, true, draw)
  advanceHiddenEarth(gpu, false, draw)
  expect(pumpHiddenEarth).not.toHaveBeenCalled()
  expect(draw).toHaveBeenCalledTimes(2)
  expect(advanceHiddenEarth(gpu, true, draw)).toBe(false)
  expect(pumpHiddenEarth).toHaveBeenCalledTimes(1)
  expect(draw).toHaveBeenCalledTimes(3)
})

it('never redraws a consumed slice or retries a failed write as a draw', () => {
  const draw = vi.fn()
  const pumpHiddenEarth = vi.fn(() => true)
  const gpu = { stats: pending, pumpHiddenEarth }
  expect(advanceHiddenEarth(gpu, true, draw)).toBe(true)
  expect(pumpHiddenEarth).toHaveBeenCalledTimes(1)
  pumpHiddenEarth.mockImplementationOnce(() => {
    throw new Error('device lost')
  })
  expect(() => advanceHiddenEarth(gpu, true, draw)).toThrow('device lost')
  expect(pumpHiddenEarth).toHaveBeenCalledTimes(2)
  expect(draw).not.toHaveBeenCalled()
})

it('yields one task for each consumed slice and waits for asynchronous validation first', async () => {
  vi.useFakeTimers()
  const yieldTask = vi.fn(async () => {})
  vi.stubGlobal('scheduler', { yield: yieldTask })
  let settle!: () => void
  const validation = new Promise<void>((resolve) => {
    settle = resolve
  })
  const draw = vi.fn()
  const gpu = { stats: pending, pumpHiddenEarth: () => validation }
  const transfer = advanceHiddenEarth(gpu, true, draw)
  expect(transfer).toBe(validation)
  const next = nextEarthWake(transfer)
  await vi.advanceTimersByTimeAsync(1)
  expect(yieldTask).not.toHaveBeenCalled()
  settle()
  await next
  expect(yieldTask).toHaveBeenCalledOnce()
  expect(vi.getTimerCount()).toBe(0)
  await nextEarthWake(true)
  expect(yieldTask).toHaveBeenCalledTimes(2)
  expect(draw).not.toHaveBeenCalled()
})

it('rechecks the owner after a stuck scope and never spins on a busy queue', async () => {
  vi.useFakeTimers()
  const yieldTask = vi.fn(async () => {})
  vi.stubGlobal('scheduler', { yield: yieldTask })
  const pending = new Promise<void>(() => {})
  const next = nextEarthWake(pending)
  await vi.advanceTimersByTimeAsync(15)
  expect(yieldTask).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1)
  await next
  expect(yieldTask).toHaveBeenCalledOnce()
  const done = vi.fn()
  const poll = nextEarthWake(false).then(done)
  await vi.advanceTimersByTimeAsync(15)
  expect(done).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1)
  await poll
  expect(yieldTask).toHaveBeenCalledOnce()
  await expect(nextEarthWake(Promise.reject(Error('lost')))).rejects.toThrow('lost')
  expect(vi.getTimerCount()).toBe(0)
})

it('yields to a new task without the scheduler API', async () => {
  vi.stubGlobal('scheduler', undefined)
  const done = vi.fn()
  const next = nextEarthWake(true).then(done)
  // Only a real task can follow this many microtasks.
  for (let i = 0; i < 32; i++) await Promise.resolve()
  expect(done).not.toHaveBeenCalled()
  await next
  expect(done).toHaveBeenCalledOnce()
})
