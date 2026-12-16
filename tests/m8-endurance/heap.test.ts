import { expect, test } from 'vitest'
import { trend } from './heap'

function series(delta: number) {
  return Array.from({ length: 600 }, (_, i) => ({
    elapsedMs: i * 1000 + 500,
    usedSize: 100000 + delta * Math.floor(i / 60) + (i % 60) * 300,
  }))
}

test('uses all ten minima, ignoring within-minute peaks and enforcing both limits', () => {
  expect(trend(series(0))).toMatchObject({ baseline: 100000, slope: 0, withinLimits: true })
  expect(trend(series(210))).toMatchObject({ slope: 210, withinLimits: false })
  const highEnd = series(0)
  for (const point of highEnd.slice(480)) point.usedSize += 2050
  for (const point of highEnd.slice(120, 180)) point.usedSize += 5000
  expect(trend(highEnd).slope).toBeLessThan(200)
  expect(trend(highEnd).withinLimits).toBe(false)
})

test('distinguishes an unchanging counter from a stable trend', () => {
  expect(trend(series(0)).variedMinima).toBe(false)
  const stable = series(0)
  for (const point of stable.slice(240, 360)) point.usedSize += 10
  expect(trend(stable)).toMatchObject({ slope: 0, variedMinima: true, withinLimits: true })
})

test('rejects missing, repeated and unsupported samples', () => {
  const samples = series(0)
  expect(() => trend(samples.slice(1))).toThrow()
  expect(() => trend(samples.with(3, samples[2]!))).toThrow()
  expect(() => trend(samples.with(3, { elapsedMs: 3500, usedSize: -1 }))).toThrow()
})
