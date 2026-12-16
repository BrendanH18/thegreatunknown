import { expect, test } from 'vitest'
import type { Body, StarSystem } from '../../src/core/contracts'
import {
  au,
  binary,
  blackbody,
  estimates,
  planets,
  ruler,
  solarLight,
  year,
} from '../../src/ui/atlas/profileModel'
import { solarSystem } from '../../src/universe/sol'

test('solar reference, HYG without a fit and supplied model estimates stay distinct', () => {
  const { star } = solarSystem()
  const sol = { star, label: 'Sol', estimates: undefined, available: true, startId: null }
  const reference = estimates(sol)!
  expect(reference).toEqual({
    luminosityWatts: solarLight,
    lifetimeSeconds: year * 1e10,
    frostLine: 2.7 * au,
    habitableInner: 0.99 * au,
    habitableOuter: 1.7 * au,
  })
  const other = { ...sol, star: { ...star, id: 'hyg/1' } }
  expect(estimates(other)).toBeUndefined()
  const fit = { ...reference, origin: 'HYG' as const, frostLine: au }
  expect(estimates({ ...other, estimates: fit })).toBe(fit)
  expect(blackbody(0)).toBeUndefined()
  expect(blackbody(6600)).toBe('#ffffff')
  expect(blackbody(2900)).toMatch(/^#ff....$/)
  expect(blackbody(12000)).toMatch(/^#....ff$/)
})

test('ruler includes Pluto, excludes moons and places equal ratios at equal spacing', () => {
  const solar = planets(solarSystem())
  expect(solar.map((p) => p.body.name).join(' ')).toBe(
    'Mercury Venus Earth Mars Jupiter Saturn Uranus Neptune Pluto',
  )
  const earth = solar[2]!
  expect(earth.axis / au).toBeCloseTo(1, 3)
  expect(earth.period / year).toBeCloseTo(1, 3)
  const { percent } = ruler(solar[0]!.near, solar.at(-1)!.far)
  expect(percent(au) - percent(0.1 * au)).toBeCloseTo(percent(10 * au) - percent(au))
  for (const path of solar) {
    expect(percent(path.near)).toBeGreaterThanOrEqual(0)
    expect(percent(path.far)).toBeLessThanOrEqual(100)
  }
})

test('preview starts at mission time, solves the relative orbit with both GMs and closes', () => {
  const sol = solarSystem()
  const root = sol.bodies[0]!
  const companion = { ...sol.star, id: 'sun/binary/b', mass: root.mass / 2 }
  const orbit = { ...sol.bodies[1]!.orbit!, epoch: 187, meanAnomaly: 0, eccentricity: 0.2 }
  const secondary: Body = {
    ...root,
    id: companion.id,
    mass: companion.mass,
    parentId: root.id,
    mu: root.mu / 2,
    orbit,
  }
  const system: StarSystem = {
    ...sol,
    bodies: [...sol.bodies, secondary],
    companions: [companion],
  }
  expect(binary(sol)).toBeUndefined()
  expect(planets(system)).toHaveLength(9)
  const axis = orbit.periapsis / 0.8
  const period = 2 * Math.PI * Math.sqrt(axis ** 3 / (1.5 * root.mu))
  const pair = binary(system, orbit.epoch + period / 2)!
  expect(pair.period / period).toBeCloseTo(1, 12)
  expect(pair.f).toBeCloseTo(1 / 3, 12)
  expect(pair.sample(0).x / axis).toBeCloseTo(-1.2, 10)
  expect(pair.sample(0.5).x / axis).toBeCloseTo(0.8, 10)
  expect(pair.sample(1).x / axis).toBeCloseTo(-1.2, 10)
  expect(orbit.epoch).toBe(187)
})
