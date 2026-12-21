import { readFileSync } from 'node:fs'
import { afterEach, expect, test, vi } from 'vitest'
import type { Body, Coordinates, Vec3 } from '../core/contracts'
import { bodyRotation, relativeState } from '../core/frames'
import { createLocalPose } from '../core/localPose'
import { arrivalTime } from '../flight/arrival'
import { flightSurface } from '../flight/journeyOrbit'
import { createEphemeris } from '../physics'
import { createEncounterReader, snapshot } from '../physics/encounter'
import { createShip } from '../ship'
import { rotate } from '../ship/attitude'
import { solarSystem } from '../universe/sol'
import { flightSeeds } from './flightGround'
import { padExclusions, preparePatch } from './ground/contact'
import { maskBytes } from './ground/earth'
import { createLandingMap } from './landingMap'

const system = solarSystem()
const tree = createEphemeris(system)
const bodyOf = (id: string) => system.bodies.find((body) => body.id === id)!
const moon = bodyOf('moon')
const mars = bodyOf('mars')
const earth = bodyOf('earth')
const terrain = flightSurface(1)
const rad = Math.PI / 180
const zero = { x: 0, y: 0, z: 0 }
const equator = { latitude: 0, longitude: 0 }

function direction({ latitude, longitude }: Coordinates) {
  const c = Math.cos(latitude * rad)
  return {
    x: c * Math.cos(longitude * rad),
    y: c * Math.sin(longitude * rad),
    z: Math.sin(latitude * rad),
  }
}

// Build a real inertial state through the same ENU bridge used by local contact.
function fixture(body: Body, site: Coordinates, height: number, tilt = 0, velocity = zero) {
  const parent = { id: body.id, parent: null, position: zero, velocity: zero }
  const patch = createLocalPose(body, parent, 0, direction(site), height, arrivalTime)
  const ship = createShip(body.id, parent)
  const half = ((180 - tilt) * rad) / 2
  const local = {
    position: { ...zero, z: 8 },
    velocity,
    attitude: { x: Math.sin(half), y: 0, z: 0, w: Math.cos(half) },
    angularVelocity: zero,
  }
  function at(time: number, gap: number) {
    patch.sample(time)
    local.position.z = 8 + gap
    patch.toInertial(local, ship)
    return ship
  }
  function components(axis: Readonly<Vec3>) {
    const result = { ...zero }
    patch.impulseToLocal(axis, result)
    return result
  }
  return { at, components }
}

function noon(body: Body) {
  tree.sample(arrivalTime)
  const light = { position: { ...zero }, velocity: { ...zero } }
  relativeState(tree.frame('sun'), tree.frame(body.id), light)
  const q = { ...zero, w: 1 }
  bodyRotation(body, arrivalTime, q)
  const ray = { ...zero }
  rotate(q, light.position, ray, -1)
  return {
    latitude: Math.atan2(ray.z, Math.hypot(ray.x, ray.y)) / rad,
    longitude: Math.atan2(ray.y, ray.x) / rad,
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

test.each([moon, mars, bodyOf('venus'), bodyOf('triton')])(
  '$name recovers signed drift, inertial axes and tilt at different epochs',
  (body) => {
    const map = createLandingMap(terrain)
    const site = { latitude: -38.5, longitude: 142.8 }
    const motion = fixture(body, site, terrain.height(body, direction(site)), 16.25, {
      x: -1.7,
      y: 0.9,
      z: -0.42,
    })
    for (const time of [0, arrivalTime, 123_456_789]) {
      const ship = motion.at(time, 2.75)
      const reading = map.read(body, ship, time)
      expect(reading).toMatchObject({ bodyId: body.id, name: body.name, eligible: true })
      expect(reading.latitude).toBeCloseTo(site.latitude, 10)
      expect(reading.longitude).toBeCloseTo(site.longitude, 10)
      expect(reading.gap).toBeCloseTo(2.75, 7)
      expect(reading.east).toBeCloseTo(-1.7, 10)
      expect(reading.north).toBeCloseTo(0.9, 10)
      expect(reading.vertical).toBeCloseTo(-0.42, 10)
      expect(reading.tilt).toBeCloseTo(16.25, 10)
      expect(motion.components(reading.eastAxis).x).toBeCloseTo(1, 12)
      expect(motion.components(reading.northAxis).y).toBeCloseTo(1, 12)
      expect(motion.components(reading.up).z).toBeCloseTo(1, 12)
      const p = ship.position
      expect(reading.gravity).toBeCloseTo(body.mu / Math.hypot(p.x, p.y, p.z) ** 2, 12)
    }
    map.dispose()
  },
)

test.each([moon, mars])(
  '$name has safe sunlit support with the exact live terrain clearance',
  (body) => {
    const map = createLandingMap(terrain)
    const site = noon(body)
    const ground = map.inspect(body, site)
    expect(ground.hazard).toBe('')
    expect(ground.slope).toBeLessThan(5)
    // Independently verify all four pad disks on the existing quarter-metre mesh.
    const job = preparePatch(body.kind, body.radius, flightSeeds(1)(body), direction(site))
    let patch
    do patch = job.advance(128)
    while (!patch)
    expect(patch.height).toBeCloseTo(ground.height, 8)
    for (const x of [-3, 3]) for (const y of [-3, 3]) expect(padExclusions(patch, x, y)).toBe(0)
    const pose = fixture(body, site, ground.height)
    const measure = createEncounterReader(terrain)
    const actual = snapshot()
    const source = tree.sources.find((item) => item.body.id === body.id)!
    for (const gap of [30, 3, 0, -0.02, 4.1]) {
      const ship = pose.at(arrivalTime, gap)
      measure(source, source, ship, arrivalTime, actual)
      const reading = map.read(body, ship, arrivalTime)
      expect(reading.gap).toBeCloseTo(gap, 7)
      expect(reading.gap).toBeCloseTo(actual.clearance - 8, 9)
      expect(reading.slope).toBeCloseTo(ground.slope, 6)
      expect(reading.hazard).toBe('')
      expect(reading.tilt).toBeCloseTo(0, 9)
      expect(Math.hypot(reading.east, reading.north, reading.vertical)).toBeLessThan(1e-9)
    }
    // Flying fast and upside down changes the instruments, never the terrain.
    const unsafe = fixture(body, site, ground.height, 180, { x: 150, y: 70, z: -95 })
    const reading = map.read(body, unsafe.at(arrivalTime, 3), arrivalTime)
    expect(reading.tilt).toBeCloseTo(180, 10)
    expect(reading.hazard).toBe('')
    map.dispose()
  },
)

test('polar axes and the antimeridian match the contact frame without a longitude singularity', () => {
  const map = createLandingMap(terrain)
  const target = bodyOf('triton')
  for (const latitude of [90, -90, 89.9999999, -89.9999999, 0]) {
    expect(map.inspect(target, { latitude, longitude: -180 })).toEqual(
      map.inspect(target, { latitude, longitude: 180 }),
    )
    for (const longitude of [-179.999, 85, 179.999]) {
      const site = { latitude, longitude }
      const ground = map.inspect(target, site)
      const pose = fixture(target, site, ground.height, 0, { x: 3, y: -2, z: 0.1 })
      const reading = map.read(target, pose.at(arrivalTime, 1), arrivalTime)
      expect(reading.latitude).toBeCloseTo(latitude, 9)
      expect(reading.longitude).toBeCloseTo(Math.abs(latitude) === 90 ? 0 : longitude, 4)
      expect(reading.gap).toBeCloseTo(1, 7)
      expect(reading.east).toBeCloseTo(3, 8)
      expect(reading.north).toBeCloseTo(-2, 8)
      expect(reading.vertical).toBeCloseTo(0.1, 8)
      expect(reading.hazard).toBe(ground.hazard)
      expect(reading.slope).toBeCloseTo(ground.slope, 5)
    }
  }
  for (const value of [NaN, Infinity, -181, 181]) {
    expect(map.inspect(moon, { latitude: 0, longitude: value }).hazard).toMatch(/coordinates/)
    expect(map.inspect(moon, { latitude: value / 2, longitude: 0 }).hazard).toMatch(/coordinates/)
  }
  map.dispose()
})

test('measures compound grades in degrees, rejects a rough pad even with level average grade', () => {
  for (const angle of [0, 4.9, 5.1, 12]) {
    const map = createLandingMap({
      height: (body, p) => body.radius * (0.6 * p.y - 0.8 * p.z) * Math.tan(angle * rad),
    })
    const result = map.inspect(moon, equator)
    expect(result.slope).toBeCloseTo(angle, 6)
    expect(result.hazard).toBe(angle < 5 ? '' : 'Slope too steep')
    map.dispose()
  }
  const rough = createLandingMap({
    height: (body, p) => (Math.abs(body.radius * p.y) > 2.9 ? 0.2 : 0),
  })
  const result = rough.inspect(moon, equator)
  expect(result.slope).toBeCloseTo(0, 10)
  expect(result.hazard).toBe('Uneven ground')
  rough.dispose()
})

test.each([moon, mars])(
  '$name has widely distributed suitable sites across terrain seeds',
  (body) => {
    for (const seed of [1, 42, 596, 0xffffffff]) {
      const map = createLandingMap(flightSurface(seed))
      let allowed = 0,
        total = 0
      for (let latitude = -75; latitude <= 75; latitude += 15) {
        for (let longitude = -180; longitude < 180; longitude += 15) {
          const result = map.inspect(body, { latitude, longitude })
          if (!result.hazard) allowed++
          total++
        }
      }
      expect(allowed).toBeGreaterThan(total / 2)
      expect(allowed).toBeLessThan(total)
      map.dispose()
    }
  },
)

test('solid terrain includes ice, volcanic rock, low ground and dry islands, with actual liquid exclusions', () => {
  const map = createLandingMap(terrain)
  const ocean = { ...earth, id: 'ocean' }
  const site = { latitude: -80, longitude: -180 }
  for (const body of [bodyOf('europa'), bodyOf('io'), bodyOf('phobos'), ocean]) {
    const ground = map.inspect(body, site)
    expect(ground.hazard).toBe('')
    if (body.id === 'europa' || body.id === 'io') expect(ground.height).toBeLessThan(0)
  }
  const sea = { latitude: -80, longitude: -120 }
  expect(map.inspect(ocean, sea)).toMatchObject({ height: 0, hazard: 'Water or shoreline' })
  const ship = fixture(ocean, sea, 0).at(0, 0)
  expect(map.read(ocean, ship, 0)).toMatchObject({ eligible: true, hazard: 'Water or shoreline' })
  expect(map.inspect(moon, { latitude: -40, longitude: 80 }).hazard).toMatch(/steep/)
  expect(map.inspect(moon, { latitude: -80, longitude: 110 }).hazard).toMatch(/Uneven/)
  for (const kind of [
    'star',
    'white-dwarf',
    'neutron-star',
    'black-hole',
    'gas',
    'lava',
  ] as const) {
    const body = { ...moon, kind }
    const ground = map.inspect(body, equator)
    const ship = fixture(body, equator, ground.height).at(0, 2)
    const reading = map.read(body, ship, 0)
    expect(reading.eligible).toBe(false)
    expect(reading.hazard).toMatch(kind === 'lava' ? /Lava/ : /solid/)
    expect(reading.hazard).toBe(ground.hazard)
    expect(reading.gap).toBeCloseTo(2, 7)
  }
  map.dispose()
})

test('reuses the borrowed reading and footprint, independently inspecting a marker and resampling at handoff', () => {
  const map = createLandingMap(terrain)
  const site = noon(moon)
  const pose = fixture(moon, site, terrain.height(moon, direction(site)))
  const first = map.read(moon, pose.at(arrivalTime, 10), arrivalTime)
  const up = first.up
  const saved = structuredClone(first)
  const marker = map.inspect(mars, { latitude: -80, longitude: -140 })
  expect(marker.hazard).toMatch(/steep/)
  expect(first).toEqual(saved)
  for (let i = 1; i <= 120; i++) {
    const time = arrivalTime + i / 60
    const reading = map.read(moon, pose.at(time, 10 - i / 20), time)
    expect(reading).toBe(first)
    expect(reading.up).toBe(up)
    expect(reading.hazard).toBe('')
  }
  expect(map.stats()).toMatchObject({ samples: 138, footprints: 2 })
  const reading = map.read(moon, pose.at(arrivalTime + 3, 2.99), arrivalTime + 3)
  expect(reading.gap).toBeCloseTo(2.99, 7)
  expect(map.stats().footprints).toBe(3)
  expect(marker.hazard).toMatch(/steep/)
  map.dispose()
})

test('inspect reuses an optional result and clears earlier terrain even on invalid input', () => {
  const map = createLandingMap(terrain)
  const steep = { latitude: -40, longitude: 80 }
  const saved = map.inspect(moon, steep)
  const out = { height: 0, slope: 0, hazard: '' }
  expect(map.inspect(moon, steep, out)).toBe(out)
  expect(out).toEqual(saved)
  expect(map.inspect(moon, { latitude: NaN, longitude: 0 }, out)).toBe(out)
  expect(out).toEqual({ height: 0, slope: 0, hazard: 'Invalid coordinates' })
  expect(map.inspect(earth, equator, out)).toBe(out)
  expect(out).toEqual({ height: 0, slope: 0, hazard: 'Coast map unavailable' })
  expect(saved.hazard).toMatch(/steep/)
  map.dispose()
})

test('rechecks the full footprint on a small lateral correction at contact', () => {
  const ocean = { ...earth, id: 'ocean' }
  const map = createLandingMap({
    height: (body, p) => (body.radius * p.y > 4.28 ? 0 : 7),
  })
  const start = fixture(ocean, equator, 7)
  const across = fixture(ocean, { latitude: 0, longitude: 0.08 / ocean.radius / rad }, 7)
  expect(map.read(ocean, start.at(0, 2.5), 0).hazard).toBe('')
  expect(map.read(ocean, across.at(0, 2.5), 0).hazard).toMatch(/Water/)
  expect(map.read(ocean, start.at(0, 2.5), 0).hazard).toBe('')
  map.dispose()
})

const packed = () => new Uint8Array(readFileSync('public/approach.bin'))

test('prepares the real coast once, keeps the Earth sphere and checks dry land, polar caps and wrapping', async () => {
  const fetch = vi.fn(async () => new Response(packed()))
  vi.stubGlobal('fetch', fetch)
  const map = createLandingMap(terrain)
  const site = noon(earth)
  const pose = fixture(earth, site, 0)
  await map.prepare(mars)
  expect(map.inspect(earth, site).hazard).toMatch(/unavailable/)
  expect(map.read(earth, pose.at(arrivalTime, 2), arrivalTime).hazard).toMatch(/unavailable/)
  expect(fetch).not.toHaveBeenCalled()
  const pending = map.prepare(earth)
  expect(map.prepare(earth)).toBe(pending)
  expect(map.inspect(earth, site).hazard).toMatch(/Checking/)
  await pending
  await map.prepare(earth)
  expect(fetch).toHaveBeenCalledOnce()
  expect(fetch).toHaveBeenCalledWith(
    '/approach.bin',
    expect.objectContaining({ credentials: 'omit' }),
  )
  expect(map.stats()).toMatchObject({ coast: 'ready', coastBytes: maskBytes, samples: 0 })
  for (const dry of [site, { latitude: 35, longitude: -79 }, { latitude: -90, longitude: 135 }]) {
    expect(map.inspect(earth, dry)).toEqual({ height: 0, slope: 0, hazard: '' })
  }
  for (const sea of [equator, { latitude: 90, longitude: -35 }, { latitude: 0, longitude: -140 }]) {
    expect(map.inspect(earth, sea)).toEqual({ height: 0, slope: 0, hazard: 'Water or shoreline' })
    const ship = fixture(earth, sea, 0).at(arrivalTime, 3)
    const reading = map.read(earth, ship, arrivalTime)
    expect(reading).toMatchObject({ eligible: true, hazard: 'Water or shoreline' })
    expect(reading.gap).toBeCloseTo(3, 7)
  }
  for (const longitude of [-180, 180]) {
    expect(map.inspect(earth, { latitude: 0, longitude }).hazard).toMatch(/Water/)
    expect(map.inspect(earth, { latitude: 68, longitude }).hazard).toBe('')
  }
  for (const time of [0, arrivalTime, arrivalTime + 43_000]) {
    const reading = map.read(earth, pose.at(time, 0), time)
    expect(reading).toMatchObject({ eligible: true, slope: 0, hazard: '' })
    expect(reading.gap).toBeCloseTo(0, 7)
    expect(reading.east).toBeCloseTo(0, 9)
    expect(reading.north).toBeCloseTo(0, 9)
  }
  map.dispose()
  map.dispose()
  expect(map.stats()).toMatchObject({ coast: 'disposed', coastBytes: 0 })
  await expect(map.prepare(earth)).rejects.toMatchObject({ name: 'AbortError' })
})

test('missing, truncated or altered coast bytes block only Earth and allow a fresh request', async () => {
  const changed = packed()
  changed[10] = changed[10]! ^ 1
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 404 }))
    .mockResolvedValueOnce(new Response(changed.subarray(0, 128)))
    .mockResolvedValueOnce(new Response(changed))
    .mockResolvedValueOnce(new Response(packed()))
  vi.stubGlobal('fetch', fetch)
  const map = createLandingMap(terrain)
  for (let i = 0; i < 3; i++) {
    await expect(map.prepare(earth)).rejects.toThrow()
    expect(map.stats()).toMatchObject({ coast: 'unavailable', coastBytes: 0 })
    expect(map.inspect(earth, noon(earth)).hazard).toMatch(/unavailable/)
    expect(map.inspect(moon, noon(moon)).hazard).toBe('')
  }
  await map.prepare(earth)
  expect(map.inspect(earth, noon(earth)).hazard).toBe('')
  map.dispose()
})

test.each(['headers', 'body'])(
  'disposal during stalled %s drains late arrivals without adopting a mask',
  async (stage) => {
    let send!: (response: Response) => void
    const waiting = new Promise<Response>((resolve) => {
      send = resolve
    })
    const cancel = vi.fn()
    const response = new Response(new ReadableStream({ cancel }))
    vi.stubGlobal('fetch', () => waiting)
    const map = createLandingMap(terrain)
    const pending = map.prepare(earth)
    if (stage === 'body') send(response)
    await Promise.resolve()
    map.dispose()
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    if (stage === 'headers') send(response)
    await Promise.resolve()
    expect(cancel).toHaveBeenCalledOnce()
    expect(map.stats()).toMatchObject({ coast: 'disposed', coastBytes: 0 })
    expect(map.inspect(earth, noon(earth)).hazard).toBeTruthy()
  },
)
