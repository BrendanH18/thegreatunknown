import { afterEach, expect, it, vi } from 'vitest'
import { createLocalPose } from '../src/core/localPose'
import { arrivalTime } from '../src/flight/arrival'
import { flightSurface } from '../src/flight/journeyOrbit'
import { vec } from '../src/physics/vectors'
import { createLandingMap } from '../src/planet/landingMap'
import { createShip } from '../src/ship'
import { solarSystem } from '../src/universe'
import { openJourney } from './fixtures/journey'

const system = solarSystem()
const moon = system.bodies.find((b) => b.id === 'moon')!
const unevenSite = [23.221735527505416, -79.31661128997803] as const
const cleanup: (() => void)[] = []
afterEach(() => {
  for (const close of cleanup.splice(0)) close()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

// A flying pilot can arrive over ground that a shared approach would reject.
function above(latitude: number, longitude: number, gap = 12) {
  const map = createLandingMap(flightSurface(1))
  const { height } = map.inspect(moon, { latitude, longitude })
  const lat = (latitude * Math.PI) / 180
  const lon = (longitude * Math.PI) / 180
  const direction = vec(Math.cos(lon) * Math.cos(lat), Math.sin(lon) * Math.cos(lat), Math.sin(lat))
  const frame = { id: moon.id, parent: null, position: vec(), velocity: vec() }
  const bridge = createLocalPose(moon, frame, 0, direction, height, arrivalTime)
  const pose = {
    position: vec(0, 0, 8 + gap),
    velocity: vec(),
    angularVelocity: vec(),
    attitude: { x: 0, y: 1, z: 0, w: 0 },
  }
  const ship = createShip(moon.id, pose)
  bridge.toInertial(pose, ship)
  ship.fuel = 7200
  const start = { ship, time: arrivalTime, map, practice: true }
  const { t, play, close } = openJourney(system, 1, 'sandbox', start)
  cleanup.push(close)
  const landing = t.landing!
  const deck = () => landing.view()!
  const rate = (east: number, vertical = 0) =>
    landing.command({ type: 'rate', east, north: 0, vertical })
  async function until(done: () => boolean) {
    for (let i = 0; i < 60 * 60 && !done() && !t.endCause; i++) {
      play.step(1 / 60)
      if (landing.local && t.stats().accepted === 0)
        await new Promise((resolve) => setTimeout(resolve, 2))
    }
    expect(done(), t.endCause || deck().message).toBe(true)
  }
  async function recover() {
    rate(0.3)
    await until(() => !deck().siteHazard)
    rate(0)
    await until(() => Math.abs(deck().reading.east) < 0.01)
    expect(deck().siteHazard).toBe('')
    const fuel = ship.fuel
    rate(0, -0.5)
    await until(() => ship.landed)
    expect(deck().phase).toBe('supported')
    expect(ship.integrity).toBe(1)
    expect(ship.fuel).toBeLessThan(fuel)
    expect(ship.fuel).toBeGreaterThan(0)
  }
  return { deck, rate, until, recover, landing, t, map, pose, ship, bridge }
}

it('warns at the 8 m hover before the ship tilts onto uneven ground and lets Rate find a landing', async () => {
  const { landing, deck, until, recover } = above(...unevenSite)
  landing.command({ type: 'mode', mode: 'approach' })
  await until(() => deck().message.startsWith('Hover ·'))
  expect(deck().reading.gap).toBeCloseTo(8, 0)
  expect(deck().reading.slope).toBeCloseTo(3.1, 1)
  expect(deck().reading.hazard).toBe('')
  expect(deck().siteHazard).toBe('Uneven ground')
  expect(deck().message).toContain('Rate')
  landing.command({ type: 'mode', mode: 'rate' })
  expect(deck().siteHazard).toBe('Uneven ground')
  await recover()
})

it('still lets the pilot descend and checks actual contact if the warning is ignored', async () => {
  const { deck, rate, until, landing, ship } = above(...unevenSite, 8)
  expect(deck().siteHazard).toBe('Uneven ground')
  rate(0, -0.5)
  await until(() => deck().phase === 'contact')
  expect(ship.integrity).toBe(1)
  await until(() => landing.crashed)
  expect(landing.failure).toBe('Uneven ground')
  expect(ship.integrity).toBe(0)
})

it('keeps the warning when Zero rates stops just past the first clear centre reading', async () => {
  const { deck, rate, until, recover, t } = above(0.895281622132626, -12.268037796020508, 8)
  expect(deck().reading.hazard).toBe('Slope too steep')
  rate(0.3)
  await until(() => !deck().reading.hazard)
  expect(deck().siteHazard).toBe('Slope too steep')
  rate(0)
  const stop = t.current().time + 10
  await until(() => t.current().time >= stop)
  expect(Math.abs(deck().reading.east)).toBeLessThan(0.01)
  expect(deck().reading.hazard).toBe('')
  expect(deck().siteHazard).toBe('Slope too steep')
  await recover()
})

it('hits a rising slope even while Rate is climbing away from the Moon', async () => {
  const { deck, rate, until, t, ship } = above(-54.13016327766158, -96.3026225566864, 4)
  expect(deck().reading.hazard).toBe('Slope too steep')
  rate(3, 0.1)
  await until(() => !!t.endCause || deck().reading.gap < -1)
  expect(deck().reading.vertical).toBeGreaterThan(0)
  expect(deck().reading.gap).toBeGreaterThan(-0.1)
  expect(t.endCause).toBe('Slope too steep')
  expect(ship.integrity).toBe(0)
  expect(ship.landed).toBe(false)
})

it('only surveys neighbouring footprints on a low, visible approach and reuses a stationary check', () => {
  const { map, deck, bridge, pose, ship, landing } = above(...unevenSite, 250)
  const inspect = vi.spyOn(map, 'inspect')
  expect(deck().siteHazard).toBe('')
  landing.command({ type: 'close' })
  pose.position.z = 8 + 25
  bridge.toInertial(pose, ship)
  deck()
  expect(inspect).not.toHaveBeenCalled()
  landing.command({ type: 'toggle' })
  expect(deck().siteHazard).toBe('Uneven ground')
  const calls = inspect.mock.calls.length
  expect(calls).toBeGreaterThan(1)
  for (let i = 0; i < 60; i++) deck()
  expect(inspect).toHaveBeenCalledTimes(calls)

  // Two positions less than the map's 12.5 cm cache distance apart.
  // The last few centimetres of drift put the settling area back at risk.
  pose.position.x = 0.52
  pose.velocity.x = -0.1
  bridge.toInertial(pose, ship)
  expect(deck().siteHazard).toBe('')
  pose.position.x = 0.4
  pose.velocity.x = 0
  bridge.toInertial(pose, ship)
  expect(deck().reading.hazard).toBe('')
  expect(deck().siteHazard).toBe('Uneven ground')
})
