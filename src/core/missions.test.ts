import { describe, expect, it } from 'vitest'
import { readingAngle, sampleAngle } from './missions'

describe('survey geometry in the tracker and archive', () => {
  it('counts the exact cutoffs while distinguishing a shorter traverse', () => {
    const origin = { latitude: 0, longitude: 0 }
    expect(sampleAngle(origin, { ...origin, longitude: 0.25 })).toBe(0.25)
    expect(sampleAngle(origin, { ...origin, longitude: 0.24999 })).toBeLessThan(0.25)
    expect(readingAngle({ x: 1, y: 0, z: 0 }, { x: Math.SQRT1_2, y: Math.SQRT1_2, z: 0 })).toBe(45)
  })
})
