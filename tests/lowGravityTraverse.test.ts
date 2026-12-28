import { afterEach, expect, it, onTestFinished, vi } from 'vitest'
import { createLocalPose } from '../src/core/localPose'
import { arrivalTime } from '../src/flight/arrival'
import { flightSurface } from '../src/flight/journeyOrbit'
import { landingRuntime } from '../src/physics/landingContact'
import { vec } from '../src/physics/vectors'
import { createLandingMap } from '../src/planet/landingMap'
import { createShip } from '../src/ship'
import { engineExhaust } from '../src/ship/burn'
import { createLandingPanel } from '../src/ui/landing'
import { solarSystem } from '../src/universe'
import { openJourney } from './fixtures/journey'

// Use the panel's actual choice between the warning and the pilot line.
// Stand in for the DOM and unrelated field log in Node.
vi.mock('../src/ui/expedition', () => ({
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
const sites = {
  mimas: { latitude: -15.150428901765366, longitude: 171.97114229999443 },
  dione: { latitude: 52.51569126083599, longitude: -88.80301080000208 },
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function hover(id: keyof typeof sites, gap: number, seconds: number) {
  const body = system.bodies.find((b) => b.id === id)!
  const map = createLandingMap(flightSurface(1))
  const { height } = map.inspect(body, sites[id])
  const lat = (sites[id].latitude * Math.PI) / 180
  const lon = (sites[id].longitude * Math.PI) / 180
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
  vi.stubGlobal('document', {
    hidden: false,
    createElement: (tag: string) => (tag === 'section' ? section : new Readout()),
  })
  vi.stubGlobal('window', Object.assign(new EventTarget(), { performance }))
  vi.stubGlobal('Text', class {})
  const panel = createLandingPanel(document.createElement('main'), (c) => deck.command(c))
  onTestFinished(panel.dispose)
  let now = 0
  vi.spyOn(performance, 'now').mockImplementation(() => now)
  function step() {
    for (let i = 0; i < 6; i++) play.step(1 / 60)
    now += 100
    const display = deck.view()!
    panel.update(display, true, '', false, '', play.present(1, 0))
    const cue =
      section.querySelector('.ldWarn').textContent || section.querySelector('.ldPilot').textContent
    const { reading, siteHazard } = display
    return { cue, reading, hazard: siteHazard || reading.hazard }
  }
  function rate(vertical = 0, north = 0, east = 0) {
    deck.command({ type: 'rate', vertical, east, north })
  }
  rate()
  return { step, rate, ship, play, deck }
}

it.each([
  ['mimas', 8],
  ['dione', 8],
  // The low sidestep prompt starts at 5.2 m, still above the 5 m climb warning.
  ['mimas', 5.1],
  ['dione', 5.1],
] as const)(
  'keeps crossing uneven ground on %s from %f m through the Rate lean and lands after braking',
  async (id, gap) => {
    await landingRuntime()
    const { step, rate, ship, play, deck } = hover(id, gap, 300)
    // Read at 10 Hz and give the pilot a full second for each tap.
    for (let i = 0; i <= 10; i++) expect(step().cue).toContain('East or North')
    rate(0, 1)
    let panel = step()
    let peak = 0
    for (let i = 0; panel.hazard && i < 400; i++) {
      expect(panel.hazard).toBe('Uneven ground')
      expect(panel.cue).toBe('Zero rates once clear')
      peak = Math.max(peak, panel.reading.tilt)
      panel = step()
    }
    expect(peak).toBeGreaterThan(25)
    for (let i = 0; i <= 10; i++) {
      if (i) panel = step()
      expect(panel.hazard).toBe('')
      expect(panel.cue).toContain('Zero rates to stop')
    }
    rate()
    panel = step()
    for (let i = 0; !panel.cue.includes('Settle') && i < 300; i++) {
      expect(panel.cue).not.toContain('Zero rates')
      panel = step()
    }
    for (let i = 0; i <= 10; i++) {
      if (i) panel = step()
      expect(panel.cue).toContain('choose Settle −0.5')
      expect(panel.hazard).toBe('')
      expect(panel.reading.tilt).toBeLessThan(5)
      expect(Math.hypot(panel.reading.east, panel.reading.north)).toBeLessThan(0.08)
    }
    rate(-0.5)
    for (let i = 0; i < 60 * 45 && !ship.landed && ship.integrity > 0; i++) {
      if (deck.view()!.phase === 'preparing') await new Promise<void>((r) => setImmediate(r))
      play.step(1 / 60)
    }
    expect(ship.landed).toBe(true)
    for (let i = 0; i < 30; i++) play.step(1 / 60)
    expect(deck.view()!.phase).toBe('supported')
    expect(ship.integrity).toBe(1)
    expect(ship.fuel).toBeGreaterThan(0)
  },
)

it('interrupts the turn as rising ground on Dione brings the gap below 5 m', () => {
  const { step, rate } = hover('dione', 5.1, 300)
  for (let i = 0; i <= 10; i++) expect(step().cue).toContain('East or North')
  rate(0, 0, 1)
  let panel = step()
  for (let i = 0; panel.reading.gap > 5 && i < 100; i++) {
    expect(panel.cue).toBe('Zero rates once clear')
    panel = step()
  }
  expect(panel.reading.gap).toBeLessThanOrEqual(5)
  expect(panel.reading.tilt).toBeGreaterThan(25)
  for (let i = 0; i <= 10; i++) {
    if (i) panel = step()
    expect(panel.cue).toBe('Low gap · Zero rates, then climb')
  }
  rate()
  expect(step().cue).toBe('Low gap · Raise Vertical to climb')
})

it.each([
  [300, 'Low gap · Zero rates, then climb'],
  [30, 'Low fuel · Zero rates to stop'],
] as const)('still stops the lean just above the gear with %i s of hover fuel', (seconds, cue) => {
  const { step, rate } = hover('dione', 3.1, seconds)
  for (let i = 0; i <= 10; i++) expect(step().cue).toContain('East or North ±1 m/s')
  rate(0, 1)
  let panel = step()
  expect(panel.cue).toContain('Zero rates once clear')
  for (let i = 0; panel.reading.tilt < 10 && i < 20; i++) panel = step()
  expect(panel.reading.tilt).toBeGreaterThanOrEqual(10)
  expect(panel.reading.gap).toBeGreaterThan(3)
  expect(panel.reading.gap).toBeLessThan(3.2)
  expect(panel.cue).toBe(cue)
})
