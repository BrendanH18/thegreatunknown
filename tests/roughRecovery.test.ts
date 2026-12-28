import { afterEach, expect, it, onTestFinished, vi } from 'vitest'
import { createLocalPose } from '../src/core/localPose'
import { arrivalTime } from '../src/flight/arrival'
import { flightSurface } from '../src/flight/journeyOrbit'
import { landingRuntime } from '../src/physics/landingContact'
import { vec } from '../src/physics/vectors'
import { createLandingMap } from '../src/planet/landingMap'
import { createShip } from '../src/ship'
import { fuelAdvice, lowFuelCue, panelDescentAdvice } from '../src/ui/landingRisk'
import { solarSystem } from '../src/universe'
import { openJourney } from './fixtures/journey'

const system = solarSystem()
afterEach(() => {
  vi.unstubAllGlobals()
})

// Arrive in a hover above a real footprint that a fresh approach would reject.
function hover(id: string, latitude: number, longitude: number, gap: number, fuel: number) {
  const body = system.bodies.find((b) => b.id === id)!
  const map = createLandingMap(flightSurface(1))
  const { height } = map.inspect(body, { latitude, longitude })
  const lat = (latitude * Math.PI) / 180
  const lon = (longitude * Math.PI) / 180
  const up = vec(Math.cos(lon) * Math.cos(lat), Math.sin(lon) * Math.cos(lat), Math.sin(lat))
  const frame = { id, parent: null, position: vec(), velocity: vec() }
  const pose = {
    position: vec(0, 0, 8 + gap),
    velocity: vec(),
    angularVelocity: vec(),
    attitude: { x: 0, y: 1, z: 0, w: 0 },
  }
  const ship = createShip(id, pose)
  createLocalPose(body, frame, 0, up, height, arrivalTime).toInertial(pose, ship)
  ship.fuel = fuel
  const start = { ship, time: arrivalTime, map, practice: true }
  const journey = openJourney(system, 1, 'sandbox', start)
  onTestFinished(journey.close)
  return journey
}

it.each([
  // A quick crossing while the ship is still accelerating.
  ['mars', -6.834905346312986, -143.14791562182268, 4.5, 165, 0, 1, 2],
  // A long traverse over falling ground.
  ['io', 54.53730426474348, 30.64249029878644, 4.4, 85, 0, 1, 3],
  // The first clear patch lasts only a second. Keep going until the next one.
  ['mercury', -55.58767620268635, 141.84606038119927, 4.8, 172, 1, 0, 3],
] as const)(
  'can follow the fuel cues across uneven ground on %s with time to react',
  async (body, latitude, longitude, gap, fuel, east, north, seconds) => {
    await landingRuntime()
    const { t, play, ship } = hover(body, latitude, longitude, gap, fuel)
    const deck = t.landing!
    const rate = (vertical: number, e = 0, n = 0) =>
      deck.command({ type: 'rate', vertical, east: e, north: n })
    rate(0)

    // Read the panel at 10 Hz. A changed instruction cancels the pending tap.
    let pending = ''
    let since = 0
    let warned = false
    let moved = false
    let lostClearance = false
    for (let tick = 1; tick <= 450; tick++) {
      for (let i = 0; i < 6; i++) play.step(1 / 60)
      const display = deck.view()!
      const session = play.present(1, 0)
      const advice = panelDescentAdvice(display, session)
      const alert = advice === fuelAdvice || (!advice && display.message.startsWith('Low fuel'))
      if (!warned && !alert) continue
      expect(alert, `lost the fuel cue at ${tick / 10} s`).toBe(true)
      warned = true
      const cue = lowFuelCue(display, session.flight)
      const hazard = display.siteHazard || display.reading.hazard
      let action: 'move' | 'stop' | 'settle'
      if (!moved) {
        expect(hazard).toBe('Uneven ground')
        expect(cue).toContain('East or North ±1 m/s')
        action = 'move'
      } else if (hazard) {
        expect(cue).toMatch(/Zero rates once clear|Move until clear/)
        if (pending) lostClearance = true
        pending = ''
        continue
      } else if (cue.includes('Zero rates to stop')) {
        action = 'stop'
      } else {
        // A change to Try Settle still calls for the same tap.
        expect(cue).toMatch(/Settle −0.5 now|Try Settle −0.5/)
        action = 'settle'
      }
      if (pending !== action) {
        pending = action
        since = tick
      }
      if (tick - since < seconds * 10) continue
      if (action === 'move') {
        rate(0, east, north)
        moved = true
      } else if (action === 'stop') rate(0)
      else {
        rate(-0.5)
        break
      }
      pending = ''
    }
    expect(deck.view()!.vertical).toBe(-0.5)
    if (body === 'mercury') expect(lostClearance).toBe(true)
    for (let i = 0; i < 60 * 30 && !ship.landed && ship.integrity > 0; i++) {
      if (deck.view()!.phase === 'preparing') await new Promise<void>((r) => setImmediate(r))
      play.step(1 / 60)
    }
    expect(deck.view()!.phase).toBe('supported')
    expect(ship.integrity).toBe(1)
    expect(ship.fuel).toBeGreaterThan(0)
  },
)
