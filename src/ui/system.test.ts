import { expect, it } from 'vitest'
import type { Frame } from '../core/contracts'
import { propagate } from '../physics'
import { ellipse, Projection, range, trace } from './systemGeometry'
import { nameMarkers, systemMatches } from './systemNames'
import { Marker } from './systemPlot'

function marker(id: string, catalogueName: string, parent?: Marker) {
  const body = new Marker(id)
  body.catalogueName = catalogueName
  if (parent) body.parent = parent
  return body
}

const discovery = (bodyId: string, name: string) => ({ bodyId, name, first: true, time: 0 })

it('refreshes aliases and parent searches on the same markers without changing addresses', () => {
  const home = marker('gen/1/8,0,1/3/disk/p0', 'World 1')
  const child = marker(home.id + '/m0', 'Moon 1', home)
  const markers = [home, child]
  const byId = new Map(markers.map((m) => [m.id, m]))
  nameMarkers(byId, [discovery(home.id, 'Café'), discovery('earth', 'World 1')])
  expect(home.name).toBe('Café')
  expect(home.label).toBe('Café (World 1)')
  for (const query of ['  CAFE\u0301 ', 'world 1', home.id, 'af'])
    expect(systemMatches(markers, query)).toEqual([home, child])
  expect(systemMatches(markers, child.id)).toEqual([child])
  nameMarkers(byId, [discovery(home.id, 'Blue Lantern')])
  expect(systemMatches(markers, 'Café')).toEqual([])
  expect(systemMatches(markers, 'Blue Lantern')[0]).toBe(home)
  expect(systemMatches(markers, 'World 1')[0]).toBe(home)
  expect(byId.get(home.id)).toBe(home)
})

it('distinguishes a journal Moon from the real Moon and puts the exact ID first', () => {
  const earth = marker('earth', 'Earth')
  const moon = marker('moon', 'Moon', earth)
  const markers = [earth, moon]
  const byId = new Map(markers.map((m) => [m.id, m]))
  nameMarkers(byId, [discovery('earth', 'MOON')])
  expect(earth.name).toBe('Earth (alias MOON)')
  expect(earth.label).toBe(earth.name)
  expect(earth.compact).toBe('Earth')
  expect(moon.name).toBe('Moon')
  expect(systemMatches(markers, 'moon')).toEqual([moon, earth])
  expect(systemMatches(markers, 'ear')).toEqual([earth, moon])
  expect(systemMatches(markers, '')).toEqual([earth, moon])

  // The Moon still owns its catalogue name after receiving its own alias.
  nameMarkers(byId, [discovery('earth', 'Moon'), discovery('moon', 'Luna')])
  expect(earth.name).toBe('Earth (alias Moon)')
  expect(moon.label).toBe('Luna (Moon)')
  expect(systemMatches(markers, 'moon')).toEqual([moon, earth])
})

it('keeps the catalogue number on the canvas for legacy World aliases', () => {
  const first = marker('gen/1/8,0,1/3/disk/p0', 'World 1')
  const second = marker('gen/1/8,0,1/3/disk/p1', 'World 2')
  const markers = [first, second]
  const byId = new Map(markers.map((m) => [m.id, m]))
  nameMarkers(byId, [discovery(first.id, 'World 2')])
  expect(first.label).toBe('World 1 (alias World 2)')
  expect(markers.map((m) => m.caption)).toEqual(['World 1', 'World 2'])
  expect(markers.map((m) => m.compact)).toEqual(['World 1', 'World 2'])
  expect(systemMatches(markers, 'World 2')).toEqual([second, first])
  expect(systemMatches(markers, first.id)).toEqual([first])
  nameMarkers(byId, [discovery(first.id, 'World  2')])
  expect(first.name).toBe('World 1 (alias World  2)')
  expect(systemMatches(markers, 'World 2')).toEqual([second, first])
})

it('preserves stellar roles and uses IDs when even the catalogue names coincide', () => {
  const a = marker('hyg/12', 'Twin')
  const b = marker('hyg/12/binary/b', 'Twin', a)
  a.star = b.star = true
  const markers = [a, b]
  nameMarkers(new Map(markers.map((m) => [m.id, m])), [])
  expect(systemMatches(markers, 'primary')).toEqual([a])
  expect(systemMatches(markers, 'companion')).toEqual([b])
  expect(a.label).toBe('Twin (hyg/12)')
  expect(b.label).toBe('Twin (hyg/12/binary/b)')
  expect(a.compact).toBe('hyg/12')
  expect(a.compact).not.toBe(b.compact)
})

const zero = { x: 0, y: 0, z: 0 }
const star: Frame = {
  id: 'star',
  parent: null,
  position: { x: 9e17, y: -9e17, z: 4e17 },
  velocity: zero,
}
const planet: Frame = {
  id: 'planet',
  parent: star,
  position: { x: 4e12, y: -3e12, z: 8e10 },
  velocity: zero,
}
const moon: Frame = {
  id: 'moon',
  parent: planet,
  position: { x: 4e8, y: 1e7, z: 2e6 },
  velocity: zero,
}

it('keeps sub-metre ship motion in a distant moon frame and ranges in three dimensions', () => {
  const view = new Projection()
  const p = { x: 0, y: 0 }
  const ship = { x: 1_800_000.125, y: -0.25, z: 80000 }
  view.x = 1_800_000
  view.locate(moon, moon, p, ship)
  expect(p).toEqual({ x: 0.125, y: 0.25 })
  expect(range(moon, moon, ship)).toBe(Math.hypot(ship.x, ship.y, ship.z))
  view.locate(planet, moon, p)
  expect(p).toEqual({ x: -401800000, y: 1e7 })
})

it('holds the pointed ecliptic coordinate fixed while zooming, including at the limits', () => {
  const view = new Projection()
  view.scale = 1e-4
  view.pan(80, -120)
  const p = { x: 0, y: 0 }
  for (const [factor, scale] of [
    [2, 2e-4],
    [1e10, 1],
    [1e-20, 1e-16],
  ] as const) {
    view.zoom(factor, 80, -120)
    expect(view.scale).toBe(scale)
    view.locate(planet, planet, p)
    expect(p.x).toBeCloseTo(80, 6)
    expect(p.y).toBeCloseTo(-120, 6)
  }
})

const orbit = {
  periapsis: 4e12,
  eccentricity: 0.28,
  inclination: 0.53,
  ascendingNode: 1.9,
  argumentOfPeriapsis: 0.27,
  meanAnomaly: 0.42,
  epoch: 2800,
}

it('matches independently timed samples on both sides of an inclined eccentric orbit', () => {
  const mu = 1.3e20
  const path = ellipse(Object.freeze(orbit), mu)
  const motion = Math.sqrt(mu / path.a ** 3)
  const out = { position: { ...zero }, velocity: { ...zero } }
  for (const angle of [-3, -1.6, 0.3, 2.8]) {
    const mean = angle - orbit.eccentricity * Math.sin(angle)
    propagate(orbit, mu, orbit.epoch + (mean - orbit.meanAnomaly) / motion, out)
    expect(Math.abs(path.x(angle) - out.position.x)).toBeLessThan(0.02)
    expect(Math.abs(path.y(angle) - out.position.y)).toBeLessThan(0.02)
  }
})

it('clips a multi-AU track to a subpixel chord at one metre per pixel', () => {
  const view = new Projection()
  view.width = view.height = 400
  const path = ellipse(orbit, 1.3e20)
  let segments = 0,
    nearest = Infinity,
    x = 0,
    y = 0
  const pen = {
    beginPath() {},
    stroke() {},
    moveTo(a: number, b: number) {
      x = a
      y = b
    },
    lineTo(a: number, b: number) {
      segments++
      const dx = a - x,
        dy = b - y
      const t = Math.max(0, Math.min(1, ((200 - x) * dx + (200 - y) * dy) / (dx * dx + dy * dy)))
      nearest = Math.min(nearest, Math.hypot(x + t * dx - 200, y + t * dy - 200))
    },
  }
  trace(
    pen as CanvasRenderingContext2D,
    view,
    { x: 200 - path.x(2.36), y: 200 + path.y(2.36) },
    path,
  )
  expect(segments).toBeLessThan(10)
  expect(nearest).toBeLessThan(0.31)
})
