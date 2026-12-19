import { createHash } from 'node:crypto'
import { afterEach, expect, it, vi } from 'vitest'
import { galaxyChart } from '../../src/universe/galaxyChart'
import { rasterChart, span, width } from '../../src/universe/galaxyChartField'
import { density } from '../../src/universe/density'
import { pc } from '../../src/universe/galacticLightField'
import { centre, ly } from '../../src/ui/atlas/geometry'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('retains the bar, arms and a dark rim across independent seeded exposures', () => {
  function exposure(seed: number) {
    const image = rasterChart(seed)
    expect(image.byteLength).toBe(width * width * 4)
    const step = (span * ly) / (pc * width)
    const solar = (centre * ly) / pc
    expect(solar).toBeCloseTo(8200, 5)
    // Probe the two opposite ends of each bar axis. A flipped Y or
    // transposed image should lose the warm upper-left / lower-right axis.
    function red(x: number, y: number) {
      const col = Math.floor(width / 2 - x / step)
      const row = Math.floor(width / 2 - y / step)
      return image[4 * (row * width + col)]!
    }
    let major = 0
    let minor = 0
    for (let x = 1200; x <= 2400; x += 50) {
      for (const sign of [-1, 1]) {
        major += red(sign * x, sign * x * 0.51)
        minor += red(-sign * x * 0.51, sign * x)
      }
    }
    expect(major).toBeGreaterThan(minor * 1.1)
    // An annulus at Sol's radius samples all four arms independently
    // of any specific patch of extinction or foreground grain.
    let crests = 0
    let troughs = 0
    for (let i = 0; i < 720; i++) {
      const x = solar * Math.cos((i * Math.PI) / 360)
      const y = solar * Math.sin((i * Math.PI) / 360)
      const { thin } = density(x, y, 0)
      const col = Math.floor(width / 2 - x / step)
      const row = Math.floor(width / 2 - y / step)
      const blue = image[4 * (row * width + col) + 2]!
      if (thin > 0.071 * 1.2) crests += blue
      if (thin < 0.071 * 0.8) troughs += blue
    }
    expect(crests).toBeGreaterThan(2 * troughs)
    expect(red(0, 0)).toBeGreaterThan(red(13000, 0))
    expect(image.slice(0, 4)).toEqual(new Uint8ClampedArray([0, 0, 0, 255]))
    return createHash('sha256').update(image).digest('hex')
  }
  const first = exposure(0)
  // Entire row-major RGBA images from 1d4c8030, including the rim,
  // asymmetric gas, grain, paired pixels and the unused dark corners.
  expect(first).toBe('8a920e8468902ed67287bb40ded2f59e30042c29db379a526d4c5d4af1d93d00')
  const last = exposure(0xffffffff)
  expect(last).toBe('180746ba0b32499bb46519d55a1af13da9b6cd844e6a689c880dff5e31d257bb')
  expect(last).not.toBe(first)
  expect(exposure(0)).toBe(first)
}, 15000)

it('starts lazily and retires cancelled, incomplete and silent workers', async () => {
  vi.useFakeTimers()
  const workers: Job[] = []
  class Job {
    constructor() {
      workers.push(this)
    }
    postMessage = vi.fn()
    terminate = vi.fn()
    onmessage?: (event: { data: unknown }) => void
  }
  vi.stubGlobal('Worker', Job)
  const retired = AbortSignal.abort()
  const live = new AbortController()
  await expect(galaxyChart(1, retired)).rejects.toBe(retired.reason)
  await expect(galaxyChart(-1, live.signal)).rejects.toThrow(RangeError)
  expect(workers).toHaveLength(0)
  const first = galaxyChart(1, live.signal)
  live.abort()
  await expect(first).rejects.toBe(live.signal.reason)
  const signal = new AbortController().signal
  const next = galaxyChart(2, signal)
  workers[1]!.onmessage!({ data: new Uint8ClampedArray(4) })
  await expect(next).rejects.toThrow('Incomplete')
  const stalled = galaxyChart(3, signal)
  vi.advanceTimersByTime(30000)
  await expect(stalled).rejects.toThrow('timed out')
  expect(workers).toHaveLength(3)
  for (const worker of workers) expect(worker.terminate).toHaveBeenCalledOnce()
  expect(vi.getTimerCount()).toBe(0)
})
