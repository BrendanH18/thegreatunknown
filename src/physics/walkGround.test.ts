import { expect, test } from 'vitest'
import type { Body, Surface } from '../core/contracts'
import { siteBearing, siteDistance } from '../planet/footing'
import { createLandingMap } from '../planet/landingMap'
import { solarSystem } from '../universe/sol'
import { createWalkGround, findEgress } from './walkGround'

const moon = solarSystem().bodies.find((body) => body.id === 'moon')!
const ship = { bodyId: moon.id, latitude: 0, longitude: 0, altitude: 8 }

function inspect(surface: Surface, body: Body = moon) {
  const map = createLandingMap(surface)
  const ground = createWalkGround(body, surface, map)
  const start = { ...ship, bodyId: body.id }
  return { map, ground, exit: () => findEgress(body, start, ground) }
}

test('allows a gentle incline too steep for the pads, rejects steep grades and a narrow ledge', () => {
  for (const angle of [12, 27]) {
    const tangent = Math.tan((angle * Math.PI) / 180)
    const { map, ground } = inspect({
      height: (body, p) => body.radius * (0.8 * p.y + 0.6 * p.z) * tangent,
    })
    expect(map.inspect(moon, ship).hazard).toMatch(/steep/)
    const result = ground(ship)
    expect(result.slope).toBeCloseTo(angle, 5)
    expect(result.hazard).toBe(angle === 12 ? '' : 'Slope too steep')
    expect(ground(ship)).toBe(result)
    map.dispose()
  }
  const { map, ground } = inspect({
    height: (body, p) => (Math.abs(body.radius * p.y) < 0.1 ? 0.2 : 0),
  })
  expect(ground(ship).hazard).toMatch(/steep/)
  map.dispose()
})

test('egress checks the route, chooses the same alternate direction and faces away', () => {
  const { map, ground, exit } = inspect({
    height: (body, p) => (Math.abs(body.radius * p.y - 6) < 0.3 ? 1 : 0),
  })
  const pose = exit()
  expect(exit()).toEqual(pose)
  expect(siteBearing(ship, pose)).not.toBeCloseTo(90)
  expect(siteDistance(moon.radius, ship, pose)).toBeCloseTo(6.8, 6)
  expect((siteBearing(pose, ship) + 180) % 360).toBeCloseTo(pose.heading)
  expect(ground(pose).hazard).toBe('')
  expect(pose.distance).toBe(0)
  map.dispose()
})

test('can use a shorter path when surrounded by a ledge', () => {
  const { map, exit } = inspect({
    height: (body, p) => (body.radius * Math.hypot(p.y, p.z) > 6 ? 1 : 0),
  })
  expect(siteDistance(moon.radius, ship, exit())).toBeCloseTo(5.6, 6)
  map.dispose()
})

test('refuses egress on water, at an unverified coast or without usable terrain', () => {
  const ocean = { ...moon, id: 'sea', kind: 'ocean' } as const
  for (const { map, exit } of [
    inspect({ height: () => 6 }, ocean),
    inspect({ height: () => 0 }, { ...ocean, id: 'earth' }),
    inspect({ height: () => NaN }),
    inspect({ height: () => 0 }, { ...moon, kind: 'lava' }),
  ]) {
    expect(exit).toThrow(/No safe ground/)
    map.dispose()
  }
})
