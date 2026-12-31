import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { Quaternion, Vector3 } from 'three/webgpu'
import { expect, it, vi } from 'vitest'
import { bodyRotation, relativeState } from '../src/core'
import type { Body, Coordinates, LandingMap, StepResult } from '../src/core/contracts'
import { readLaunch } from '../src/core/flightStart'
import { parseSpot } from '../src/core/spot'
import { practiceApproach, PracticeError } from '../src/flight/practiceApproach'
import { practiceWorld } from '../src/flight/practiceWorlds'
import { translation } from '../src/flight/telemetry'
import { createEphemeris, createOrbitStepper } from '../src/physics'
import { flightGround } from '../src/planet/flightGround'
import { createLandingMap } from '../src/planet/landingMap'
import { earthGround } from '../src/planet/ground/earth'
import { solarSystem } from '../src/universe'

const system = solarSystem()
const signal = new AbortController().signal
const surface = flightGround(596)
const earth = earthGround(gunzipSync(readFileSync('public/approach.bin')), 596)

it('opens the homepage landing over clear, sunlit ground and returns to the Earth start', async () => {
  const spot = parseSpot('/play', '?seed=1&body=moon&lat=15&lon=112')
  if (!spot || !('site' in spot) || !spot.site) throw new Error('Missing landing site')
  const body = system.bodies.find((body) => body.id === spot.body)!
  const map = createLandingMap(flightGround(spot.seed))
  try {
    const { ship, time } = await practiceApproach(
      system,
      { bodyId: spot.body, site: spot.site },
      map,
      signal,
    )
    expect(map.read(body, ship, time)).toMatchObject({
      hazard: '',
      eligible: true,
      gap: expect.closeTo(25, 3),
    })
    const tree = createEphemeris(system)
    tree.sample(time)
    const light = translation()
    relativeState(tree.frame('sun'), tree.frame(spot.body), light)
    expect(new Vector3().copy(ship.position).dot(light.position)).toBeGreaterThan(0)
  } finally {
    map.dispose()
  }
  expect(readLaunch(new URLSearchParams('intro=1'))).toEqual({ mode: 'sol', seed: 1 })
})

it('finds a real sunlit footprint on every offered world with the flight map', async () => {
  vi.stubGlobal('fetch', () =>
    Promise.resolve(new Response(new Uint8Array(readFileSync('public/approach.bin')))),
  )
  const map = createLandingMap(surface)
  try {
    const offered = system.bodies.filter(practiceWorld)
    expect(offered).toHaveLength(27)
    for (const body of offered) {
      const { ship, time } = await practiceApproach(
        system,
        { bodyId: body.id, site: null },
        map,
        signal,
      )
      const ground = map.read(body, ship, time)
      expect(ground.hazard, body.name).toBe('')
      expect(ground.eligible, body.name).toBe(true)
      expect(ground.gap, body.name).toBeCloseTo(25, 3)
    }
  } finally {
    map.dispose()
    vi.unstubAllGlobals()
  }
})
const rad = Math.PI / 180

function direction({ latitude, longitude }: Coordinates) {
  return new Vector3(1, 0, 0)
    .applyAxisAngle(new Vector3(0, 1, 0), -latitude * rad)
    .applyAxisAngle(new Vector3(0, 0, 1), longitude * rad)
}

// Test the real reference heights and dry mask independently of the landing map.
function fixture(
  inspect: LandingMap['inspect'] = (body, site) => {
    const up = direction(site)
    const hazard = body.id === 'earth' && !earth.dry(up.x, up.y, up.z) ? 'Water' : ''
    return { height: surface.height(body, up), slope: 0, hazard }
  },
) {
  let ready: Body | undefined
  return {
    prepare: vi.fn(async (body: Body) => {
      ready = body
    }),
    inspect: vi.fn((body: Body, site: Coordinates) => {
      expect(ready).toBe(body)
      return inspect(body, site)
    }),
    read: vi.fn(() => {
      throw Error('No committed tick')
    }),
    stats: () => ({}),
    dispose: vi.fn(),
  } satisfies LandingMap
}

it.each(system.bodies.filter(practiceWorld))(
  'starts above sunlit ground in the $name frame',
  async (body) => {
    const map = fixture()
    const request = { bodyId: body.id, site: null }
    const { ship, time } = await practiceApproach(system, request, map, signal)
    expect(map.prepare).toHaveBeenCalledOnce()
    expect(map.read).not.toHaveBeenCalled()
    expect(map.dispose).not.toHaveBeenCalled()
    expect(await practiceApproach(system, request, fixture(), signal)).toEqual({ ship, time })
    const tree = createEphemeris(system)
    tree.sample(time)
    const light = translation()
    relativeState(tree.frame('sun'), tree.frame(body.id), light)
    const position = new Vector3().copy(ship.position)
    const up = position.clone().normalize()
    expect(up.dot(new Vector3().copy(light.position).normalize())).toBeGreaterThan(0.49)
    const rotation = new Quaternion()
    bodyRotation(body, time, rotation)
    const fixed = up.clone().applyQuaternion(rotation.invert())
    if (body.id === 'earth') expect(earth.dry(fixed.x, fixed.y, fixed.z)).toBe(true)
    expect(position.length() - body.radius - surface.height(body, fixed) - 8).toBeCloseTo(25, 6)
    const attitude = new Quaternion().copy(ship.attitude)
    expect(new Vector3(0, 0, -1).applyQuaternion(attitude).distanceTo(up)).toBeLessThan(1e-12)
    const spin = new Vector3().copy(body.pole).multiplyScalar(body.spinRate)
    expect(
      new Vector3().copy(ship.angularVelocity).applyQuaternion(attitude).distanceTo(spin),
    ).toBeLessThan(1e-12)
    expect(spin.cross(position).distanceTo(ship.velocity)).toBeLessThan(1e-9)
    expect(ship.fuel).toBe(body.id === 'earth' ? 16_000 : body.id === 'venus' ? 9000 : 18000)
    expect(ship.deltaV).toBeCloseTo(495 * 9.80665 * Math.log1p(ship.fuel / ship.dryMass))
    expect(ship.landed).toBe(false)
    expect(ship.frameId).toBe(body.id)

    const stepper = createOrbitStepper(system, surface)
    const result: StepResult = { reason: 'normal', frameId: '', seconds: 0, rails: false }
    const coast = { active: false, accelerationAt() {} }
    stepper.advance(ship, ship.frameId, coast, time, 1 / 60, false, result)
    expect(result).toMatchObject({ frameId: body.id, seconds: 1 / 60, reason: 'normal' })
    stepper.dispose()
  },
)

it.each([
  { latitude: -15.25, longitude: -173.49 },
  { latitude: 90, longitude: -180 },
  { latitude: -90, longitude: 180 },
  { latitude: 0, longitude: 0 },
])('keeps the exact requested coordinates $latitude, $longitude', async (site) => {
  const body = system.bodies.find((body) => body.id === 'moon')!
  const map = fixture()
  const { ship, time } = await practiceApproach(system, { bodyId: body.id, site }, map, signal)
  expect(map.inspect).toHaveBeenCalledExactlyOnceWith(body, site)
  const rotation = new Quaternion()
  bodyRotation(body, time, rotation)
  const up = direction(site).applyQuaternion(rotation)
  expect(new Vector3().copy(ship.position).normalize().distanceTo(up)).toBeLessThan(1e-12)
  expect(
    new Vector3(0, 0, -1).applyQuaternion(new Quaternion().copy(ship.attitude)).distanceTo(up),
  ).toBeLessThan(1e-12)
})

it('skips hazards and prefers a gentle recommendation, but never moves an explicit site', async () => {
  const request = { bodyId: 'earth', site: null }
  const map = fixture()
  map.inspect
    .mockReturnValueOnce({ height: 0, slope: 0, hazard: 'Water' })
    .mockReturnValueOnce({ height: 0, slope: 4, hazard: '' })
    .mockReturnValueOnce({ height: 0, slope: 0.2, hazard: '' })
  const { ship, time } = await practiceApproach(system, request, map, signal)
  expect(map.inspect).toHaveBeenCalledTimes(3)
  const [earth, gentle] = map.inspect.mock.calls[2]!
  const rotation = new Quaternion()
  bodyRotation(earth, time, rotation)
  const up = direction(gentle).applyQuaternion(rotation)
  expect(new Vector3().copy(ship.position).normalize().distanceTo(up)).toBeLessThan(1e-12)
  const wet = fixture()
  await expect(
    practiceApproach(
      system,
      { bodyId: 'earth', site: { latitude: 0, longitude: -150 } },
      wet,
      signal,
    ),
  ).rejects.toMatchObject({ name: 'PracticeError', message: expect.stringContaining('Water') })
  expect(wet.inspect).toHaveBeenCalledOnce()
  const unsafe = fixture(() => ({ height: 0, slope: 45, hazard: 'Too steep' }))
  await expect(practiceApproach(system, request, unsafe, signal)).rejects.toThrow(/No suitable/)
})

it('refuses unsupported worlds and bad coordinates before loading any map', async () => {
  const map = fixture()
  for (const bodyId of ['phobos', 'sun', 'jupiter', 'unknown'])
    await expect(practiceApproach(system, { bodyId, site: null }, map, signal)).rejects.toThrow(
      PracticeError,
    )
  for (const [latitude, longitude] of [
    [91, 0],
    [0, -180.1],
    [NaN, 0],
    [0, Infinity],
  ] as const)
    await expect(
      practiceApproach(system, { bodyId: 'moon', site: { latitude, longitude } }, map, signal),
    ).rejects.toThrow(PracticeError)
  const other = { ...system, star: { ...system.star, id: 'other' } }
  await expect(
    practiceApproach(other, { bodyId: 'earth', site: null }, map, signal),
  ).rejects.toThrow(PracticeError)
  expect(map.prepare).not.toHaveBeenCalled()
})

it('rejects a missing map and respects cancellation during preparation', async () => {
  const map = fixture()
  const request = { bodyId: 'earth', site: null }
  map.prepare.mockRejectedValueOnce(Error('fetch failed'))
  await expect(practiceApproach(system, request, map, signal)).rejects.toMatchObject({
    name: 'PracticeError',
  })
  const controller = new AbortController()
  map.prepare.mockReturnValueOnce(new Promise(() => {}))
  const launch = practiceApproach(system, request, map, controller.signal)
  controller.abort()
  await expect(launch).rejects.toBe(controller.signal.reason)
  await expect(practiceApproach(system, request, map, controller.signal)).rejects.toBe(
    controller.signal.reason,
  )
  expect(map.prepare).toHaveBeenCalledTimes(2)
  expect(map.inspect).not.toHaveBeenCalled()
})
