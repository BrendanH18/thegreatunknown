import { readFileSync } from 'node:fs'
import { afterEach, expect, test, vi } from 'vitest'
import type {
  Body,
  Coordinates,
  FieldSample,
  FieldSite,
  Surface,
  Traverse,
} from '../core/contracts'
import { boardingRadius, sampleKinds, samplingRadius } from '../core/field'
import { createExpedition } from '../flight/expedition'
import { practiceApproach } from '../flight/practiceApproach'
import { createTraverse } from '../physics/traverse'
import { createWalkGround, findEgress } from '../physics/walkGround'
import { flightGround } from '../planet/flightGround'
import { offsetPoint, siteBearing, siteDistance } from '../planet/footing'
import { createLandingMap } from '../planet/landingMap'
import { solarSystem } from '../universe/sol'
import { createFieldSites, createFieldStakes } from './fieldSites'

const system = solarSystem()
const bodyOf = (id: string) => system.bodies.find((body) => body.id === id)!
const moon = bodyOf('moon')
const flat = { height: () => 0 }
const origin = { latitude: 0, longitude: 0, altitude: 8, bodyId: moon.id }
const maps: ReturnType<typeof createLandingMap>[] = []

function terrain(surface: Surface) {
  const map = createLandingMap(surface)
  maps.push(map)
  return map
}

afterEach(() => {
  for (const map of maps.splice(0)) map.dispose()
  vi.unstubAllGlobals()
})

function move(body: Body, from: Coordinates, bearing: number, metres: number) {
  return offsetPoint(body.radius, from, bearing, metres, { latitude: 0, longitude: 0 })
}

function collect(
  { latitude, longitude, altitude, kind }: FieldSite,
  bodyId = moon.id,
  time = 100,
): FieldSample {
  return { bodyId, latitude, longitude, altitude, kind, time }
}

function walk(body: Body, walker: Traverse, to: Coordinates, reach: number) {
  const input = { forward: 1, turn: 0, strafe: 0, brisk: true }
  for (let tick = 0; tick < 180 * 60; tick++) {
    if (siteDistance(body.radius, walker.pose, to) <= reach) return tick / 60
    walker.step(1 / 60, input)
    if (walker.blocked) throw Error(walker.blocked)
  }
  throw Error('Walk did not reach the target')
}

test.each([
  ['moon', 1, /lunar|glass|basalt|impact|molten|grains/i],
  ['moon', 596, /lunar|glass|basalt|impact|molten|grains/i],
  ['mars', 1, /sand|dust|rust/i],
  ['europa', 1, /ice|frost/i],
  ['io', 1, /ash|cinder|lava|vent/i],
  ['deimos', 1, /stone|rock|grit|grains/i],
  ['earth', 1, /pebble|water|sand|current/i],
] as const)('seeded walks from the sunlit %s approach, seed %i', async (id, seed, theme) => {
  const body = bodyOf(id)
  if (id === 'earth')
    vi.stubGlobal('fetch', async () => new Response(readFileSync('public/approach.bin')))
  const surface = flightGround(seed)
  const map = terrain(surface)
  const start = await practiceApproach(
    system,
    { bodyId: id, site: null },
    map,
    new AbortController().signal,
  )
  const { latitude, longitude } = map.read(body, start.ship, start.time)
  const altitude = map.inspect(body, { latitude, longitude }).height + 8
  const ship = { bodyId: id, latitude, longitude, altitude }
  let walker = createTraverse(body, surface, map, ship)
  const exit = walker.pose
  const sites = createFieldSites(seed, body, surface, map, ship, [])
  expect(new Set(sites.map((site) => site.kind))).toEqual(new Set(sampleKinds))
  expect(new Set(sites.map((site) => site.name)).size).toBe(4)
  expect(new Set(sites.map((site) => site.finding)).size).toBe(4)
  expect(sites.map((site) => site.finding).join(' ')).toMatch(theme)
  const first = sites[0]!
  expect(siteBearing(ship, first)).toBeCloseTo(90, 5)
  expect(siteDistance(body.radius, ship, first)).toBeGreaterThanOrEqual(15)
  expect(siteDistance(body.radius, ship, first)).toBeLessThanOrEqual(19)
  expect(siteDistance(body.radius, exit, first)).toBeLessThanOrEqual(12.2)
  expect(siteBearing(exit, first)).toBeCloseTo(exit.heading, 5)

  // Walk straight from the exit, then turn just once per guided leg.
  let time = start.time
  const samples: FieldSample[] = []
  let lastRange = 0
  for (const site of sites) {
    const range = siteDistance(body.radius, ship, site)
    expect(range).toBeGreaterThan(lastRange + 2 * samplingRadius)
    lastRange = range
    expect(site.sampled).toBe(false)
    expect(site.finding.length).toBeLessThanOrEqual(72)
    expect(site.altitude).toBe(map.inspect(body, site).height)
    if (site !== first) walker.face(siteBearing(walker.pose, site))
    time += walk(body, walker, site, samplingRadius)
    samples.push(collect(site, id, time))
    if (site === first) {
      const saved = structuredClone(walker.pose)
      walker.dispose()
      walker = createTraverse(body, surface, map, ship, saved)
      const next = createFieldSites(seed, body, surface, map, ship, structuredClone(samples))
      expect(next).toEqual(sites.map((s) => ({ ...s, sampled: s === first })))
    }
  }
  walker.face(walker.shipBearing)
  walk(body, walker, ship, boardingRadius)
  expect(walker.canBoard).toBe(true)
  walker.dispose()
  const moved = { ...ship, ...move(body, ship, 240, 0.15) }
  const restored = createFieldSites(seed, body, surface, map, moved, samples)
  expect(restored).toEqual(sites.map((site) => ({ ...site, sampled: true })))
})

test('the route between coastal markers clears the gear when the east walk ends at water', async () => {
  vi.stubGlobal('fetch', async () => new Response(readFileSync('public/approach.bin')))
  const earth = bodyOf('earth')
  const surface = flightGround(42)
  const map = terrain(surface)
  await map.prepare(earth)
  // Seven metres inland on the registered Earth mask.
  const ship = { bodyId: earth.id, latitude: 35, longitude: -76.86043, altitude: 8 }
  expect(map.inspect(earth, move(earth, ship, 90, 10)).hazard).toMatch(/Water/)
  const walker = createTraverse(earth, surface, map, ship)
  const sites = createFieldSites(42, earth, surface, map, ship, [])
  expect(sites.length).toBeGreaterThanOrEqual(3)
  for (const site of sites) {
    walker.face(siteBearing(walker.pose, site))
    walk(earth, walker, site, samplingRadius)
  }
  walker.face(walker.shipBearing)
  walk(earth, walker, ship, boardingRadius)
  expect(walker.canBoard).toBe(true)
  walker.dispose()
})

test('two icy moons leave distinct material in their cores', () => {
  const map = terrain(flat)
  function core(bodyId: string) {
    const body = bodyOf(bodyId)
    const sites = createFieldSites(1, body, flat, map, { ...origin, bodyId }, [])
    return sites.find((site) => site.kind === 'core')!.finding
  }
  expect(core('titan')).toMatch(/hydrocarbon/i)
  expect(core('enceladus')).toMatch(/salt/i)
})

test('the seed varies the route and observations without depending on call order', () => {
  const map = terrain(flat)
  const sites = (seed: number) => createFieldSites(seed, moon, flat, map, origin, [])
  const a = sites(1)
  const b = sites(42)
  expect(a.map((s) => s.longitude)).not.toEqual(b.map((s) => s.longitude))
  expect(a.map((s) => s.finding).sort()).not.toEqual(b.map((s) => s.finding).sort())
  expect(sites(1)).toEqual(a)
})

test.each([90, -90, 89.99999, -89.99999, 0])(
  'logged sites retain their exact places after drift at latitude %d near the date line',
  (latitude) => {
    const ship = { ...origin, latitude, longitude: 179.999999 }
    const sites = createFieldSites(1, moon, flat, terrain(flat), ship, [])
    expect(sites).toHaveLength(4)
    expect(siteBearing(ship, sites[0]!)).toBeCloseTo(90, 5)
    for (const site of sites) {
      expect(Math.abs(site.latitude)).toBeLessThanOrEqual(90)
      expect(Math.abs(site.longitude)).toBeLessThanOrEqual(180)
    }
    const saved = structuredClone(sites.map((site) => collect(site)))
    const moved = { ...ship, ...move(moon, ship, 75, 0.15) }
    const restored = createFieldSites(1, moon, flat, terrain(flat), moved, saved)
    expect(restored).toEqual(sites.map((site) => ({ ...site, sampled: true })))
    const partial = createFieldSites(1, moon, flat, terrain(flat), moved, [saved[2]!])
    expect(partial.filter((site) => site.sampled)).toEqual([restored[2]])
  },
)

test('a 6 m relanding keeps the previous stake and all four new survey slots', () => {
  const map = terrain(flat)
  const first = collect(createFieldSites(1, moon, flat, map, origin, [])[0]!)
  const field = createExpedition(flat, map, { expedition: { walker: null, samples: [first] } })
  field.open(moon, origin)
  expect(field.display!.sites[0]!.sampled).toBe(true)
  expect(field.display!.stakes).toEqual([])
  field.command({ type: 'board' }, 101)
  const ship = { ...origin, ...move(moon, origin, 270, 6) }
  field.open(moon, ship)
  const outside = field.display!
  expect(outside.stakes).toEqual([first])
  expect(outside.sites).toHaveLength(4)
  for (const site of outside.sites) {
    expect(site.sampled).toBe(false)
    expect(siteDistance(moon.radius, first, site)).toBeGreaterThan(2 * samplingRadius)
  }
  field.command({ type: 'walk', forward: 1, strafe: 0, turn: 0, brisk: false }, 102)
  for (let i = 0; i < 600 && siteDistance(moon.radius, outside.walker, first) > 0.1; i++) {
    field.step(1 / 60)
  }
  expect(siteDistance(moon.radius, outside.walker, first)).toBeLessThan(0.2)
  expect(outside.stakes).toEqual([first])
  expect(outside.canSample).toBe(false)
  field.command({ type: 'guide', index: outside.sites.length }, 112)
  field.command({ type: 'sample' }, 113)
  expect(field.samples).toEqual([first])
  field.dispose()
})

test('the nearest stakes follow the walker across the date line and clear the gear', () => {
  const ship = { ...origin, longitude: 179.999 }
  const previous = Array.from({ length: 18 }, (_, i) => ({
    ...ship,
    ...move(moon, ship, 90, 240 - i * 6),
    altitude: 0,
    kind: 'ridge' as const,
    time: i,
  }))
  const stakes = createFieldStakes(
    moon.radius,
    ship,
    [],
    [...previous, { ...previous[0]!, bodyId: 'mars' }, { ...previous[0]!, ...ship }],
  )
  const walker = { ...ship, ...move(moon, ship, 90, 7), altitude: 0, distance: 0, heading: 90 }
  expect(stakes(walker)).toEqual([])
  const near = { ...walker, ...move(moon, ship, 90, 138), distance: 131 }
  expect(stakes(near)).toEqual(previous.slice(-12).reverse())
  const far = { ...walker, ...move(moon, ship, 90, 240), distance: 233 }
  expect(stakes(far)).toEqual(previous.slice(0, 12))
  expect(stakes({ ...walker, distance: 466 })).toEqual([])
})

test('a stale neighbour cannot award another sample or replace a closer log entry', () => {
  const map = terrain(flat)
  const sites = createFieldSites(1, moon, flat, map, origin, [])
  const first = collect(sites[0]!)
  const second = collect(sites[1]!)
  const near = { ...first, ...move(moon, first, 170, 0.75), time: 101 }
  const otherWorld = { ...second, bodyId: 'mars' }
  const log = [first, near, otherWorld]
  const restored = createFieldSites(1, moon, flat, map, origin, log)
  expect(restored).toEqual(sites.map((site, i) => ({ ...site, sampled: i === 0 })))
  const stale = { ...first, kind: second.kind }
  const next = createFieldSites(1, moon, flat, map, origin, [stale])
  expect(next).toHaveLength(4)
  for (const site of next) {
    expect(site.sampled).toBe(false)
    expect(siteDistance(moon.radius, stale, site)).toBeGreaterThan(2 * samplingRadius)
  }
})

test('a different safe exit on reload leaves all four logged features in place', () => {
  // A small outcrop just beyond the original boots changes the exit by
  // one bearing after the gear shifts. One old marker now lies behind it.
  const surface: Surface = {
    height: (body, p) => (Math.hypot(body.radius * p.y - 7.4, body.radius * p.z) < 0.25 ? 1 : 0),
  }
  const map = terrain(surface)
  const ground = createWalkGround(moon, surface, map)
  const moved = { ...origin, ...move(moon, origin, 90, 0.24) }
  expect(siteBearing(origin, findEgress(moon, origin, ground))).toBeCloseTo(90)
  expect(siteBearing(moved, findEgress(moon, moved, ground))).toBeCloseTo(112.5)
  const before = createFieldSites(1, moon, surface, map, origin, [])
  expect(before).toHaveLength(4)
  const after = createFieldSites(
    1,
    moon,
    surface,
    map,
    moved,
    before.map((site) => collect(site)),
  )
  expect(after).toEqual(before.map((site) => ({ ...site, sampled: true })))
})

test('a steep step between safe endpoints moves the first marker off the east path', () => {
  const surface: Surface = { height: (body, p) => (body.radius * p.y > 11 ? 2 : 0) }
  const map = terrain(surface)
  const east = move(moon, origin, 90, 17)
  expect(map.inspect(moon, east).hazard).toBe('')
  const sites = createFieldSites(1, moon, surface, map, origin, [])
  expect(sites.length).toBeGreaterThanOrEqual(3)
  for (const site of sites) expect(site.altitude).toBe(0)
})

test('a ring of water blocks the walk to dry features beyond it', () => {
  const sea: Body = { ...moon, id: 'sea', kind: 'ocean' }
  const island: Surface = {
    height: (body, p) => {
      const distance = body.radius * Math.hypot(p.y, p.z)
      return distance > 13 && distance < 16 ? 0 : 10
    },
  }
  const ship = { ...origin, altitude: 18, bodyId: sea.id }
  const map = terrain(island)
  expect(map.inspect(sea, move(sea, ship, 90, 35)).hazard).toBe('')
  expect(findEgress(sea, ship, createWalkGround(sea, island, map))).toBeDefined()
  expect(createFieldSites(1, sea, island, map, ship, [])).toEqual([])
  expect(createFieldSites(1, sea, flat, terrain(flat), ship, [])).toEqual([])
  expect(createFieldSites(1, moon, flat, terrain(flat), ship, [])).toEqual([])
})
