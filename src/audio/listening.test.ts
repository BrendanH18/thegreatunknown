import { expect, it } from 'vitest'
import { marginDb, measure, toneRms } from './listening'

const rate = 48000
const tone = Float32Array.from({ length: rate / 10 }, (_, i) =>
  i < 960 ? 0 : Math.sin((2 * Math.PI * 500 * i) / rate),
)
const silent = new Float32Array(tone.length)

it('recovers a delayed, opposite-phase stereo component in a louder matched mix', () => {
  const bed = tone.map((x) => 0.5 * x)
  const { samples, peak, rms } = measure(
    [tone.map((x) => 0.625 * x), tone.map((x) => 0.375 * x)],
    [bed, bed],
  )
  const component = toneRms(samples, rate, 0.02, 500)
  expect(component).toBeCloseTo(0.125 * Math.SQRT1_2, 7)
  expect(peak).toBeCloseTo(0.125)
  expect(rms).toBeCloseTo(component * Math.sqrt(0.8))
  expect(toneRms(samples, rate, 0.02, 550)).toBeLessThan(1e-7)
  expect(marginDb(component, toneRms([bed, bed], rate, 0.02, 500))).toBeCloseTo(-12.0412)
})

it('distinguishes a missing channel from a null repeat and floors silent bins', () => {
  expect(measure([tone, silent], [tone, silent]).peak).toBe(0)
  expect(toneRms([tone, silent], rate, 0.02, 500)).toBeCloseTo(0.5)
  expect(marginDb(0.01, 0)).toBe(80)
  expect(marginDb(0, 0)).toBe(0)
})

it('rejects invalid PCM, unmatched lengths and incomplete analysis windows', () => {
  expect(() => measure([tone, silent], [tone, tone.slice(1)])).toThrow(RangeError)
  expect(() => measure([silent, tone.with(1, NaN)])).toThrow(RangeError)
  expect(() => toneRms([tone, silent], rate, 0.021, 500)).toThrow(RangeError)
})
