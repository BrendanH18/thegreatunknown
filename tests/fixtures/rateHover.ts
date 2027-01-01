import { afterEach, expect, onTestFinished, vi } from 'vitest'
import type { Coordinates } from '../../src/core/contracts'
import { createLocalPose } from '../../src/core/localPose'
import { arrivalTime } from '../../src/flight/arrival'
import { flightSurface } from '../../src/flight/journeyOrbit'
import { vec } from '../../src/physics/vectors'
import { createLandingMap } from '../../src/planet/landingMap'
import { createShip } from '../../src/ship'
import { engineExhaust } from '../../src/ship/burn'
import { createLandingPanel } from '../../src/ui/landing'
import { solarSystem } from '../../src/universe'
import { openJourney } from './journey'

// Use the panel's actual choice between the warning and the pilot line.
// Stand in for the DOM and unrelated field log in Node.
vi.mock('../../src/ui/expedition', () => ({
  createExpedition: () => ({ update() {}, hide() {} }),
}))

class Readout extends EventTarget {
  textContent = ''
  style = {}
  classList = { toggle() {} }
  children = new Map<string, Readout>()
  querySelector(key: string) {
    if (!this.children.has(key)) this.children.set(key, new Readout())
    return this.children.get(key)!
  }
  querySelectorAll() {
    // Three motion readings and three Rate axes.
    return [new Readout(), new Readout(), new Readout()]
  }
  append() {}
  prepend() {}
  replaceChildren() {}
  remove() {}
}

const system = solarSystem()

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

export function rateHover(id: string, site: Coordinates, gap: number, seconds: number) {
  const body = system.bodies.find((b) => b.id === id)!
  const map = createLandingMap(flightSurface(1))
  const { height } = map.inspect(body, site)
  const lat = (site.latitude * Math.PI) / 180
  const lon = (site.longitude * Math.PI) / 180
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
  const gravity = body.mu / (body.radius + height + 8 + gap) ** 2
  ship.fuel = ship.dryMass * Math.expm1((seconds * gravity) / engineExhaust(3))
  const start = { ship, time: arrivalTime, map, practice: true }
  const { t, play, close } = openJourney(system, 1, 'sandbox', start)
  onTestFinished(close)
  const deck = t.landing!
  const section = new Readout()
  const page = {
    hidden: false,
    createElement: (tag: string) => (tag === 'section' ? section : new Readout()),
  }
  vi.stubGlobal('document', Object.assign(new EventTarget(), page))
  vi.stubGlobal('window', Object.assign(new EventTarget(), { performance }))
  vi.stubGlobal('Text', class {})
  const panel = createLandingPanel(document.createElement('main'), (c) => deck.command(c))
  onTestFinished(panel.dispose)
  let now = 0
  vi.spyOn(performance, 'now').mockImplementation(() => now)
  function step() {
    // Refresh the cached site survey every physics tick. Read the panel at 10 Hz.
    for (let i = 0; i < 6; i++) {
      deck.view()
      play.step(1 / 60)
    }
    now += 100
    const display = deck.view()!
    const session = play.present(1, 0.1)
    panel.update(display, true, '', false, play.landingHint(), session)
    const cue =
      section.querySelector('.ldWarn').textContent || section.querySelector('.ldPilot').textContent
    const { reading, siteHazard } = display
    return {
      cue,
      reading,
      hazard: siteHazard || reading.hazard,
      deltaV: session.flight.ship.deltaV,
    }
  }
  function rate(vertical = 0, north = 0, east = 0) {
    deck.command({ type: 'rate', vertical, east, north })
  }
  async function settleAndLand() {
    rate(-0.5)
    for (let i = 0; i < 60 * 45 && !ship.landed && ship.integrity > 0; i++) {
      if (deck.view()!.phase === 'preparing') await new Promise<void>((r) => setImmediate(r))
      play.step(1 / 60)
    }
    expect(ship.landed).toBe(true)
    for (let i = 0; i < 30; i++) play.step(1 / 60)
    expect(deck.view()!.phase).toBe('supported')
    expect(ship.integrity).toBe(1)
  }
  rate()
  return { step, rate, ship, settleAndLand, dispatch: play.dispatch }
}
