import { expect, it } from 'vitest'
import type { Star } from '../../core/contracts'
import { AtlasView, course, ly, marker, range } from './geometry'

const origin: Star = {
  id: 'sun',
  name: 'Sun',
  temperature: 5772,
  absoluteMagnitude: 4.83,
  mass: 2e30,
  spectralClass: 'G2V',
  position: { x: 0, y: 0, z: 0 },
}
const visited = new Set(['sun'])
const here = marker(origin, origin, visited)
function at(x: number, y: number, z: number) {
  return marker(
    { ...origin, id: 'other', position: { x: x * ly, y: y * ly, z: z * ly } },
    origin,
    visited,
  )
}

it('keeps linear scale, handedness and the hidden depth from sub-ly to Galactic span', () => {
  const view = new AtlasView()
  view.width = 800
  view.height = 600
  for (const d of [0.0001, 1, 10, 100000]) {
    const point = at(0, d, 0)
    view.scale = 100 / d
    view.project(point)
    expect(point.x).toBeCloseTo(300.61786, 4)
    expect(point.y).toBeCloseTo(311.09907, 4)
    expect(point.distance).toBeCloseTo(d, 9)
    expect(Math.hypot(point.u, point.v, point.w)).toBeCloseTo(d, 5)
  }
  const pole = at(-0.867666149019, -0.000351589905, 0.497147191716)
  expect(course(here, pole)).toBe('Lon — · Lat 90.0°')
  expect(pole.distance).toBeCloseTo(1, 9)
  expect(course(here, at(1, 0, 0))).toBe('Lon 96.3° · Lat -60.2°')
})

it('keeps coincident identities independent and never rounds a positive distance to zero', () => {
  const companion = at(0, 0, 0)
  expect(companion.visited).toBe(false)
  expect(course(here, companion)).toMatch(/no bearing/)
  expect(range(1e-7)).not.toMatch(/^0\.00 ly/)
})

it('frames sparse page members independently of a distant origin', () => {
  const view = new AtlasView()
  view.width = 300
  view.height = 120
  const stars = [at(-5000, 1000, 4000), at(-5020, 1000, 3900)]
  view.fit([here, ...stars], here)
  view.project(here)
  expect(here.visible).toBe(false)
  for (const star of stars) {
    view.project(star)
    expect(star.visible).toBe(true)
  }
  view.fit([here])
  expect(view.scale).toBe(4)
})

it('preserves a cursor anchor even on a zoom limit and clamps runaway pan', () => {
  const view = new AtlasView()
  view.x = 27000
  view.y = -140
  view.scale = 1e5
  const x = view.x + 44 / view.scale,
    y = view.y - 72 / view.scale
  view.zoom(1000, 44, 72)
  expect(view.scale).toBe(1e6)
  expect(view.x + 44 / view.scale).toBeCloseTo(x, 10)
  expect(view.y - 72 / view.scale).toBeCloseTo(y, 10)
  view.zoom(1e-14)
  expect(view.scale).toBe(0.0001)
  view.pan(-1e9, -1e9)
  expect([view.x, view.y]).toEqual([570000, -570000])
})
