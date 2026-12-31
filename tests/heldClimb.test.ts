import { expect, it, onTestFinished } from 'vitest'
import { createLocalPose } from '../src/core/localPose'
import { arrivalTime } from '../src/flight/arrival'
import { flightSurface } from '../src/flight/journeyOrbit'
import { vec } from '../src/physics/vectors'
import { createLandingMap } from '../src/planet/landingMap'
import { createShip } from '../src/ship'
import { solarSystem } from '../src/universe'
import { openJourney } from './fixtures/journey'

// Deimos pulls so weakly that a fast touch throws the ship off the ground for
// a minute without ever landing it. Thrust held through that is a go-around.
it('climbs away on held thrust when the ship bounces off without landing', async () => {
  const system = solarSystem()
  const body = system.bodies.find(({ id }) => id === 'deimos')!
  const map = createLandingMap(flightSurface(1))
  const { height } = map.inspect(body, { latitude: 15, longitude: 10 })
  const lat = (15 * Math.PI) / 180
  const lon = (10 * Math.PI) / 180
  const up = vec(Math.cos(lon) * Math.cos(lat), Math.sin(lon) * Math.cos(lat), Math.sin(lat))
  const frame = { id: body.id, parent: null, position: vec(), velocity: vec() }
  const pose = {
    position: vec(0, 0, 8 + 0.34),
    velocity: vec(0, 0, -1.9),
    angularVelocity: vec(),
    attitude: { x: 0, y: 1, z: 0, w: 0 },
  }
  const ship = createShip(body.id, pose)
  createLocalPose(body, frame, 0, up, height, arrivalTime).toInertial(pose, ship)
  const start = { ship, time: arrivalTime, map, practice: true }
  const { t, play, close } = openJourney(system, 1, 'sandbox', start)
  onTestFinished(close)
  const deck = t.landing!
  deck.command({ type: 'mode', mode: 'manual' })
  let held = false
  let touched = false
  let bounced = false
  let gap = 0
  for (let i = 0; i < 12_000 && gap < 50 && ship.integrity > 0; i++) {
    play.step(1 / 60)
    const view = deck.view()
    if (view?.phase === 'preparing') await new Promise<void>((r) => setImmediate(r))
    gap = view?.reading.gap ?? 50
    if (!held && gap < 0.15) {
      held = true
      play.dispatch({ type: 'control', axis: 'throttle', value: 1 })
    }
    if (view?.phase === 'contact' && held && gap < 0.1) touched = true
    if (touched && view?.phase === 'free') bounced = true
    expect(ship.landed).toBe(false)
  }
  expect(touched && bounced).toBe(true)
  expect(ship.integrity).toBe(1)
  expect(gap).toBeGreaterThanOrEqual(50)
}, 30_000)
