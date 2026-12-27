import { expect, it } from 'vitest'
import { altitudePlot, altitudeScale } from './orbitAltitude'

it('uses a linear, labelled kilometre scale with room on both sides of the flight', () => {
  const { start, end, position } = altitudeScale(400, 435.4)
  expect([start, end]).toEqual([395, 440])
  expect(position(start)).toBe(0)
  expect(position(end)).toBe(100)
  expect(position(400)).toBeCloseTo(100 / 9)
  expect(position(435.4) - position(400)).toBeCloseTo((35.4 * 100) / 45)
})

it('scales a different orbit and uses the unrounded measurement on the same axis', () => {
  const { start, end, position } = altitudeScale(657.865, 710.1124, 710.1122)
  expect(start).toBeLessThan(657.865)
  expect(end).toBeGreaterThan(710.1124)
  expect(position(710.1124) - position(710.1122)).toBeCloseTo(0.02 / (end - start), 10)
  const wider = altitudeScale(657.865, 710.1124, 759.83)
  expect(wider.end).toBeGreaterThan(759.83)
  expect(wider.position(759.83)).toBeGreaterThan(wider.position(710.1124))
})

it('adds a separate measured marker and a metre residual even when printed heights agree', () => {
  const forecast = altitudePlot(621.3, 663.272)
  expect(forecast).toContain('+42.0 km')
  expect(forecast).not.toContain('Measured')
  expect(forecast).not.toContain('vs preview')
  const result = altitudePlot(621.3, 663.272, 663.2718)
  expect(result).toContain('Measured')
  expect(result.match(/<strong>663\.3<\/strong>/g)).toHaveLength(2)
  expect(result).toContain('-0.20 m vs preview')
})
