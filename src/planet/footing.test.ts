import { expect, it } from 'vitest'
import { offsetPoint, siteBearing, siteDistance } from './footing'

it('keeps a short walk measurable on the date line and at the poles', () => {
  for (const latitude of [-90, -89.9999999, -15, 0, 89.9999999, 90]) {
    for (const bearing of [0, 36, 90, 122, 180, 270, 332]) {
      const origin = { latitude, longitude: 179.9999999 }
      const end = { latitude: 0, longitude: 0 }
      expect(offsetPoint(6_371_000, origin, bearing, 9, end)).toBe(end)
      expect(siteDistance(6_371_000, origin, end)).toBeCloseTo(9, 6)
      expect((siteBearing(origin, end) - bearing + 540) % 360).toBeCloseTo(180, 5)
      expect(end.longitude).toBeGreaterThanOrEqual(-180)
      expect(end.longitude).toBeLessThan(180)
    }
  }
})
