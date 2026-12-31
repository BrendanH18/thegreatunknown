import { afterEach, expect, it, onTestFinished, vi } from 'vitest'
import { createLocalPose } from '../src/core/localPose'
import { arrivalTime } from '../src/flight/arrival'
import { flightSurface } from '../src/flight/journeyOrbit'
import { landingRuntime } from '../src/physics/landingContact'
import { vec } from '../src/physics/vectors'
import { createLandingMap } from '../src/planet/landingMap'
import { createShip } from '../src/ship'
import { createLandingPanel } from '../src/ui/landing'
import { solarSystem } from '../src/universe'
import { openJourney } from './fixtures/journey'

// Keep the panel's own handlers, sampling and warning priority in the loop.
vi.mock('../src/ui/expedition', () => ({
  createExpedition: () => ({ update() {}, hide() {} }),
}))

class Control extends EventTarget {
  style = {}
  classList = { toggle() {} }
  textContent = ''
  valueAsNumber = 0
  hidden = false
  disabled = false
  onclick?: (event: Event) => void
  children = new Map<string, Control>()
  querySelector(key: string) {
    if (!this.children.has(key)) this.children.set(key, new Control())
    return this.children.get(key)!
  }
  querySelectorAll(key: string) {
    return [0, 1, 2].map((index) => this.querySelector(key + index))
  }
  click() {
    expect(this.hidden || this.disabled).toBe(false)
    this.onclick!(new Event('click'))
  }
  append() {}
  prepend() {}
  replaceChildren() {}
  remove() {}
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const system = solarSystem()
const steepIo = { id: 'io', latitude: 37.55770877908643, longitude: -137.8569636000006 }
const roughMoon = { id: 'moon', latitude: 23.221735527505416, longitude: -79.31661128997803 }

// Set up a pilot already over a footprint that a fresh approach would reject.
function approach(vertical: number, fuel = 203.04412061637, site = steepIo) {
  const body = system.bodies.find((body) => body.id === site.id)!
  const map = createLandingMap(flightSurface(1))
  const { height } = map.inspect(body, site)
  const lat = (site.latitude * Math.PI) / 180
  const lon = (site.longitude * Math.PI) / 180
  const up = vec(Math.cos(lon) * Math.cos(lat), Math.sin(lon) * Math.cos(lat), Math.sin(lat))
  const frame = { id: body.id, parent: null, position: vec(), velocity: vec() }
  const pose = {
    position: vec(0, 0, 8 + 8), // Pad offset plus 8 m of clearance.
    velocity: vec(),
    angularVelocity: vec(),
    attitude: { x: 0, y: 1, z: 0, w: 0 },
  }
  const ship = createShip(body.id, pose)
  createLocalPose(body, frame, 0, up, height, arrivalTime).toInertial(pose, ship)
  ship.fuel = fuel
  const start = { ship, time: arrivalTime, map, practice: true }
  const { t, play, close } = openJourney(system, 1, 'sandbox', start)
  onTestFinished(close)
  const deck = t.landing!
  const section = new Control()
  const page = {
    hidden: false,
    createElement: (tag: string) => (tag === 'section' ? section : new Control()),
  }
  vi.stubGlobal('document', Object.assign(new EventTarget(), page))
  vi.stubGlobal('window', Object.assign(new EventTarget(), { performance }))
  vi.stubGlobal('Text', class {})
  const panel = createLandingPanel(document.createElement('main'), (command) =>
    deck.command(command),
  )
  onTestFinished(panel.dispose)
  let now = 0
  vi.spyOn(performance, 'now').mockImplementation(() => now)
  const find = (name: string) => section.querySelector('.ld' + name)
  function trim(value: number) {
    const range = section.querySelector('input[type=range]')
    expect(find('Adjust').hidden).toBe(false)
    range.valueAsNumber = value
    range.dispatchEvent(new Event('input'))
  }
  function climb(speed: number) {
    trim(speed)
    let panel = step()
    for (let i = 0; panel.vertical <= 0 && i < 10; i++) panel = step()
    expect(panel.vertical).toBeGreaterThan(0)
    expect(panel.gap).toBeLessThan(5)
    return panel
  }
  function east() {
    find('Axes').querySelectorAll('button')[1]!.click()
    trim(1)
  }
  function read() {
    const display = deck.view()!
    panel.update(display, true, '', false, '', play.present(1, 0))
    const { gap, vertical, hazard } = display.reading
    const cue = find('Warn').textContent || find('Pilot').textContent
    return { cue, gap, vertical, hazard: display.siteHazard || hazard }
  }
  function step() {
    for (let i = 0; i < 6; i++) play.step(1 / 60)
    now += 100
    return read()
  }
  // Read at 10 Hz. The instruction must stay available while the pilot reacts.
  function respond(prompt: RegExp, seconds = 1) {
    let panel = step()
    for (let i = 0; !prompt.test(panel.cue) && i < 200; i++) panel = step()
    expect(panel.cue).toMatch(prompt)
    for (let i = 0; i < seconds * 10; i++) {
      panel = step()
      expect(panel.cue).toMatch(prompt)
    }
    return panel
  }
  async function land() {
    find('Settle').click()
    for (let i = 0; i < 350 && !ship.landed && ship.integrity > 0; i++) {
      if (deck.view()!.phase === 'preparing') await new Promise<void>((r) => setImmediate(r))
      step()
    }
    expect(ship.landed).toBe(true)
    for (let i = 0; i < 10; i++) step()
    expect(deck.view()!.phase).toBe('supported')
    expect(ship.integrity).toBe(1)
    expect(ship.fuel).toBeGreaterThan(0)
  }
  read()
  find('Rate').click()
  read()
  if (vertical === -0.5) find('Settle').click()
  else trim(vertical)
  expect(deck.view()!.vertical).toBe(vertical)
  return { deck, find, step, climb, east, respond, land }
}

// Start with 90 s of hover. Remaining on the climb target runs the tank dry.
it.each([
  [-0.2, 1, 1],
  [-0.5, 1, 1],
  [-0.5, 0.8, 2],
] as const)(
  'recovers from %f m/s on steep Io ground with a +%f m/s climb and %i s per action',
  async (descent, speed, delay) => {
    await landingRuntime()
    const { deck, find, step, climb, east, respond, land } = approach(descent)
    const low = respond(/Set Vertical to \+1 m\/s/, delay)
    expect(low.hazard).toBe('Slope too steep')
    expect(low.gap).toBeLessThanOrEqual(5)
    let panel = climb(speed)
    for (let i = 0; panel.gap < 7 && i < 80; i++) {
      expect(panel.cue).toContain('Zero rates at 7 m')
      panel = step()
    }
    expect(panel.gap).toBeGreaterThanOrEqual(7)
    expect(panel.cue).toContain('Zero rates to hover')
    for (let i = 0; i < delay * 10; i++) expect(step().cue).toContain('Zero rates to hover')
    find('Zero').click()

    const hover = respond(/Adjust East or North/, delay)
    expect(Math.abs(hover.vertical)).toBeLessThan(0.08)
    expect(hover.hazard).toBe('Slope too steep')
    east()
    expect(step().cue).toContain('Zero rates once clear')
    expect(respond(/Zero rates to stop/, delay).hazard).toBe('')
    find('Zero').click()
    expect(respond(/choose Settle −0.5/, delay).hazard).toBe('')
    await land()

    find('Launch').click()
    for (let i = 0; i < 50; i++) expect(step().cue).not.toContain('Zero rates')
    expect(deck.view()).toMatchObject({ phase: 'free', vertical: 3 })
    expect(deck.view()!.reading.gap).toBeGreaterThan(7)
  },
)

// After 7.5 s of Settle, the pilot chooses to climb with about 4.5 m left.
function manualClimb(speed: number, fuel?: number, site = steepIo) {
  const pilot = approach(-0.5, fuel, site)
  for (let i = 0; i < 75; i++) pilot.step()
  return { ...pilot, rising: pilot.climb(speed) }
}

it('stops a manual climb early enough to land on the Moon with a low fuel warning', async () => {
  await landingRuntime()
  const { step, respond, find, east, land, rising } = manualClimb(1, 63, roughMoon)
  let panel = rising
  for (let i = 0; panel.gap <= 5 && i < 30; i++) {
    expect(panel.cue).toBe('Low fuel · Uneven ground')
    panel = step()
  }
  expect(panel.gap).toBeGreaterThan(5)
  for (let i = 0; i <= 10; i++) {
    if (i) panel = step()
    expect(panel.cue).toBe('Low fuel · Zero rates to hover')
  }
  expect(panel.gap).toBeLessThan(7)
  find('Zero').click()
  respond(/Low fuel · Rough · Adjust East or North/)
  east()
  expect(step().cue).toBe('Low fuel · Zero rates once clear')
  expect(respond(/Low fuel · Settle −0.5 now/).hazard).toBe('')
  await land()
})

it.each([45, 60, 63])('protects the remaining descent fuel during an Io climb from %i kg', (kg) => {
  const { step, rising } = manualClimb(1, kg)
  const risk = 'Low fuel · Slope too steep'
  let panel = rising
  for (let i = 0; panel.gap <= 5 && i < 30; i++) {
    expect(panel.cue).toBe(risk)
    panel = step()
  }
  expect(panel.gap).toBeGreaterThan(5)
  // Only the two larger reserves still cover the move and stop here.
  expect(panel.cue).toBe(kg === 45 ? risk : 'Low fuel · Zero rates to hover')
  for (let i = 0; panel.gap < 7 && i < 30; i++) {
    expect(panel.cue).toMatch(/^Low fuel · /)
    if (kg === 45) expect(panel.cue).toBe(risk)
    panel = step()
  }
  expect(panel.gap).toBeGreaterThanOrEqual(7)
  expect(panel.cue).toBe(risk)
})

it('leaves a deliberate 3 m/s departure over the same slope alone', () => {
  const { step, rising } = manualClimb(3)
  expect(rising.cue).not.toContain('Zero rates')
  for (let i = 0; i < 50; i++) expect(step().cue).not.toContain('Zero rates')
  expect(step().gap).toBeGreaterThan(7)
})
