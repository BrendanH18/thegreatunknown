import { expect, it } from 'vitest'
import { solarSystem } from '../../src/universe'
import { verifySol } from '../../tools/validation/sol'

it('checks all Sol bodies, sidereal returns, site rays and three grids of sub-parent longitudes', () => {
  const report = verifySol()
  expect(report.bodies).toHaveLength(33)
  expect(report.bodies.filter((b) => b.periodDays !== null)).toHaveLength(32)
  expect(report.locks).toHaveLength(21)
  expect(report.orientations.map((o) => o.id)).toEqual(['earth', 'pluto'])
  expect(report.trajectories.map((t) => t.id)).toEqual(['earth', 'moon'])
})

it.each(['moon', 'charon'])(
  'rejects a half-turn phase inversion on %s even at exactly synchronous spin',
  (id) => {
    const system = solarSystem()
    const bodies = system.bodies.map((b) =>
      b.id === id ? { ...b, primeMeridian: b.primeMeridian + Math.PI } : b,
    )
    expect(() => verifySol({ ...system, bodies })).toThrow(`${id} orbit mean longitude`)
  },
)

it('rejects a five-degree bias even when every longitude stays within the peak limit', () => {
  const system = solarSystem()
  const bodies = system.bodies.map((b) =>
    b.id === 'deimos' ? { ...b, primeMeridian: b.primeMeridian + (5.1 * Math.PI) / 180 } : b,
  )
  expect(() => verifySol({ ...system, bodies })).toThrow('deimos orbit mean longitude')
})

it('rejects the equatorial radius in place of the mean spherical Earth', () => {
  const system = solarSystem()
  const bodies = system.bodies.map((b) => (b.id === 'earth' ? { ...b, radius: 6378136.6 } : b))
  expect(() => verifySol({ ...system, bodies })).toThrow('earth mean radius')
})
