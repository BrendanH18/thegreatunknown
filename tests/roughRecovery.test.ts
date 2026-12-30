import { afterEach, expect, it, onTestFinished, vi } from 'vitest'
import { createLocalPose } from '../src/core/localPose'
import { arrivalTime } from '../src/flight/arrival'
import { flightSurface } from '../src/flight/journeyOrbit'
import { landingRuntime } from '../src/physics/landingContact'
import { vec } from '../src/physics/vectors'
import { createLandingMap } from '../src/planet/landingMap'
import { createShip } from '../src/ship'
import { fuelAdvice, lowFuelCue, lowRateCue, panelDescentAdvice } from '../src/ui/landingRisk'
import { solarSystem } from '../src/universe'
import { openJourney } from './fixtures/journey'

const system = solarSystem()
afterEach(() => {
  vi.unstubAllGlobals()
})

// A pilot can fly over footprints that a fresh approach would reject.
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
  const { t, play, close } = openJourney(system, 1, 'sandbox', start)
  onTestFinished(close)
  const deck = t.landing!
  const rate = (vertical: number, east = 0, north = 0) =>
    deck.command({ type: 'rate', vertical, east, north })
  let warned = false
  function step() {
    for (let i = 0; i < 6; i++) play.step(1 / 60)
    const display = deck.view()!
    expect(display).toMatchObject({ active: true, canFly: true, mode: 'rate', phase: 'free' })
    const session = play.present(1, 0)
    const advice = panelDescentAdvice(display, session)
    const alert = advice === fuelAdvice || (!advice && display.message.startsWith('Low fuel'))
    const cue = alert ? lowFuelCue(display, session.flight) : ''
    if (warned) {
      const gap = display.reading.gap.toFixed(2)
      expect(cue, `lost the fuel cue at ${gap} m with ${ship.fuel.toFixed(1)} kg`).not.toBe('')
    }
    if (cue) warned = true
    const instruction = alert ? cue : advice || lowRateCue(display)
    return { cue, instruction, hazard: display.siteHazard || display.reading.hazard, display }
  }
  // Start on clear ground. Give the pilot the full reaction time to stop.
  function brake(north: number, seconds: number) {
    rate(0, 0, north)
    let panel = step()
    for (let i = 0; !panel.cue && i < 50; i++) panel = step()
    for (let i = 0; i <= seconds * 10; i++) {
      if (i) panel = step()
      expect(panel.hazard).toBe('')
      expect(panel.cue).toContain('Zero rates to stop')
    }
    expect(panel.display.reading.north * north).toBeGreaterThan(0.5)
    rate(0)
  }

  async function recover(east: number, north: number, seconds: number) {
    // Read the panel at 10 Hz. A changed instruction cancels the pending tap.
    let pending = ''
    let since = 0
    let lastChance = false
    const initial = deck.view()!
    let moved = !!(initial.east || initial.north)
    let stopped = false
    let lostClearance = false
    for (let tick = 1; tick <= 450; tick++) {
      const { cue, hazard, display } = step()
      // Only initial readings can be blank. step() fails on any later gap.
      if (!warned) continue
      let action: 'move' | 'stop' | 'settle'
      if (cue === 'Low fuel · Stopping drift') {
        expect(hazard).toBe('')
        expect(display).toMatchObject({ east: 0, north: 0, vertical: 0 })
        pending = ''
        continue
      } else if (!moved) {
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
      } else if (action === 'stop') {
        const { reading } = display
        expect(reading.east * east + reading.north * north).toBeGreaterThan(0.5)
        rate(0)
        stopped = true
      } else {
        lastChance = cue.includes('Try Settle')
        rate(-0.5)
        break
      }
      pending = ''
    }
    expect(deck.view()!.vertical).toBe(-0.5)
    for (let i = 0; i < 60 * 30 && !ship.landed && ship.integrity > 0; i++) {
      if (deck.view()!.phase === 'preparing') await new Promise<void>((r) => setImmediate(r))
      play.step(1 / 60)
    }
    expect(ship.landed).toBe(true)
    for (let i = 0; i < 30; i++) play.step(1 / 60)
    expect(ship.landed).toBe(true)
    expect(deck.view()!.phase).toBe('supported')
    expect(ship.integrity).toBe(1)
    return { lostClearance, lastChance, stopped }
  }
  return { ship, rate, step, brake, recover }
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
    const pilot = hover(body, latitude, longitude, gap, fuel)
    pilot.rate(0)
    const { lostClearance } = await pilot.recover(east, north, seconds)
    if (body === 'mercury') expect(lostClearance).toBe(true)
    expect(pilot.ship.fuel).toBeGreaterThan(0)
  },
)

it('keeps crossing uneven ground above 5.2 m until a clear patch lasts long enough on Mars', async () => {
  await landingRuntime()
  const pilot = hover('mars', -6.834905346312986, -143.14791562182268, 6, 168.25) // 36 s of hover
  pilot.rate(-0.5)
  let panel = pilot.step()
  for (let i = 0; !panel.instruction && i < 20; i++) panel = pilot.step()
  // Stop Settle promptly, then allow two seconds per tap after reaching hover.
  expect(panel.instruction).toBe('Rough · Zero rates')
  for (let i = 0; i < 3; i++) expect(pilot.step().instruction).toBe('Rough · Zero rates')
  pilot.rate(0)
  panel = pilot.step()
  for (let i = 0; Math.abs(panel.display.reading.vertical) >= 0.08 && i < 20; i++) {
    panel = pilot.step()
  }
  expect(Math.abs(panel.display.reading.vertical)).toBeLessThan(0.08)
  for (let i = 0; i < 20; i++) expect(pilot.step().hazard).toBe('Uneven ground')
  pilot.rate(0, 0, -1)

  // A premature stop here costs the fuel needed to reach the second clear patch.
  let crossing = 0
  for (; crossing < 60; crossing++) {
    panel = pilot.step()
    expect(panel.hazard).toBe('Uneven ground')
    expect(panel.display.reading.gap).toBeGreaterThan(5.2)
    if (panel.cue) break
    expect(panel.instruction).toBe('Zero rates once clear')
  }
  expect(crossing).toBeGreaterThanOrEqual(20)
  expect(panel.cue).toBe('Low fuel · Zero rates once clear')
  const { lostClearance } = await pilot.recover(0, -1, 2)
  expect(lostClearance).toBe(true)
  expect(pilot.ship.fuel).toBeGreaterThan(0)
})

it('keeps moving east over a steep slope on Io after seven stops leave little fuel', async () => {
  await landingRuntime()
  const pilot = hover('io', 37.55770877908643, -137.8569636000006, 8, 203.04412061637) // 90 s
  pilot.rate(0)
  // Replay the old taps even though the ordinary cue now avoids these stops.
  // East at 1.1 s, Zero rates 1.1 s later, then 6.2 s to brake and tap East again.
  for (let attempt = 0; attempt < 7; attempt++) {
    const wait = attempt === 0 ? 11 : 62
    for (let i = 0; i < wait; i++) pilot.step()
    pilot.rate(0, 1)
    for (let i = 0; i < 11; i++) pilot.step()
    pilot.rate(0)
  }
  let panel = pilot.step()
  const move = 'Low fuel · Rough · Adjust East or North'
  for (let i = 0; i < 60 && panel.cue !== move; i++) panel = pilot.step()
  for (let i = 0; i <= 10; i++) {
    if (i) panel = pilot.step()
    expect(panel.hazard).toBe('Slope too steep')
    expect(panel.cue).toBe(move)
  }
  pilot.rate(0, 1)
  // Another stop here costs the fuel needed for touchdown.
  expect(pilot.step().cue).toBe('Low fuel · Zero rates once clear')
  const { stopped } = await pilot.recover(1, 0, 1)
  expect(stopped).toBe(false)
  expect(pilot.ship.fuel).toBeGreaterThan(0)
})

it.each([
  ['mercury', 44.80372813856996, 105.39956585504115, 3.9733383138664067, 160.8, 2, 1],
  ['moon', -36.912379805009785, 71.62307468242943, 4.0061883011832835, 68.17, 3, -1],
] as const)(
  'waits out northward drift into uneven ground on %s before suggesting Settle',
  async (body, latitude, longitude, gap, fuel, seconds, north) => {
    await landingRuntime()
    const pilot = hover(body, latitude, longitude, gap, fuel)
    pilot.brake(1, seconds)
    // The first clear footprint lasts long enough to take a premature Settle cue.
    expect(pilot.step().cue).toBe('Low fuel · Stopping drift')
    await pilot.recover(0, north, seconds)
    expect(pilot.ship.fuel).toBeGreaterThan(0)
  },
)

it('keeps the fuel warning if the pilot selects Settle early while braking on Io', async () => {
  await landingRuntime()
  const pilot = hover('io', 39.915123186921484, -43.25968103483319, 4.714139010733925, 84.63)
  pilot.brake(-1, 2)
  // Commit to the first clear site while still braking, as in the original flight.
  for (let i = 0; i <= 20; i++) expect(pilot.step().hazard).toBe('')
  pilot.rate(-0.5)
  let panel = pilot.step()
  for (let i = 0; !panel.hazard && i < 20; i++) {
    expect(panel.cue).toContain('Settle −0.5 active')
    panel = pilot.step()
  }
  for (let i = 0; i <= 20; i++) {
    if (i) panel = pilot.step()
    expect(panel.hazard).toBe('Uneven ground')
    expect(panel.cue).toBe('Low fuel · Rough · Zero rates')
  }
  pilot.rate(0)
  await pilot.recover(0, -1, 2)
  expect(pilot.ship.fuel).toBeGreaterThan(0)
})

async function settleOnIo(fuel: number, noticeGap = 5.2) {
  await landingRuntime()
  const pilot = hover('io', -15.787230748683214, -35.80138555727899, 8, fuel)
  pilot.rate(0, 0, 1)
  let panel = pilot.step()
  function react(start: typeof panel, seconds: number, instruction = '', hazard = '') {
    let current = start
    for (let i = 0; i <= seconds * 10; i++) {
      if (i) current = pilot.step()
      expect(current.hazard).toBe(hazard)
      expect(current.instruction).toBe(instruction)
    }
    return current
  }
  // Allow 2.5 s each for the ordinary Zero rates and clear-hover Settle hints.
  panel = react(panel, 2.5)
  expect(panel.display.reading.north).toBeGreaterThan(0.4)
  pilot.rate(0)
  const drift = () => Math.hypot(panel.display.reading.east, panel.display.reading.north)
  for (let i = 0; i < 100 && drift() >= 0.08; i++) panel = pilot.step()
  expect(drift()).toBeLessThan(0.08)
  expect(panel.display.reading.gap).toBeCloseTo(8.16, 1)
  panel = react(panel, 2.5)
  pilot.rate(-0.5)

  for (let i = 0; i < 100 && !panel.instruction; i++) panel = pilot.step()
  // Replay the original taps from 5.2 m unless the pilot sees the earlier warning.
  for (let i = 0; i < 20 && panel.display.reading.gap > noticeGap; i++) {
    expect(panel.instruction).toBe('Rough · Zero rates')
    panel = pilot.step()
  }
  expect(panel.hazard).toBe('Uneven ground')
  expect(panel.display.reading.gap).toBeLessThanOrEqual(noticeGap)
  expect(panel.display.reading.gap).toBeGreaterThan(4.9)
  return { pilot, panel, react }
}

it('gives four seconds to stop above the gear as the Io fuel warning appears', async () => {
  const { pilot, panel } = await settleOnIo(120.26, 5.7)
  const stop = 'Rough · Zero rates'
  expect(panel.instruction).toBe(stop)
  let next = panel
  for (let i = 0; i < 40; i++) {
    next = pilot.step()
    expect(next.instruction).toBe(next.cue ? 'Low fuel · ' + stop : stop)
  }
  expect(next.cue).toBe('Low fuel · ' + stop)
  expect(next.display.reading.gap).toBeGreaterThan(3.5)
  pilot.rate(0)
  const { stopped } = await pilot.recover(0, 1, 2.5)
  expect(stopped).toBe(true)
  expect(pilot.ship.fuel).toBeGreaterThan(0)
})

it('stops over rough Io terrain before the fuel warning and keeps the same sidestep through it', async () => {
  // 57 s of hover. A climb here exhausts the tank on the northbound route.
  const { pilot, panel, react } = await settleOnIo(127.97)
  react(panel, 2.5, 'Rough · Zero rates', 'Uneven ground')
  pilot.rate(0)
  const move = 'Rough · East or North ±1 m/s'
  let next = pilot.step()
  expect(next.instruction).toBe(move)
  for (let i = 0; i < 25; i++) {
    next = pilot.step()
    expect(next.hazard).toBe('Uneven ground')
    // Adding the fuel prefix does not restart the pilot's response time.
    expect(next.instruction).toBe(next.cue ? 'Low fuel · ' + move : move)
  }
  expect(next.cue).toBe('Low fuel · ' + move)
  pilot.rate(0, 0, 1)
  const { stopped } = await pilot.recover(0, 1, 2.5)
  expect(stopped).toBe(true)
  expect(pilot.ship.fuel).toBeGreaterThan(0)
})

it('keeps a westward escape from a powered hover below 3.2 m after a 3.4 s delay on Io', async () => {
  const { pilot, panel, react } = await settleOnIo(120.26) // 53.6 s of hover
  // The pilot commits to Zero rates, tapping just after the 3.5 m descent limit.
  react(panel, 3.3, 'Low fuel · Rough · Zero rates', 'Uneven ground')
  const late = pilot.step()
  expect(late.display.reading.gap).toBeLessThan(3.5)
  expect(late.cue).toBe('Low fuel · Uneven ground')
  pilot.rate(0)
  const move = 'Low fuel · Rough · East or North ±1 m/s'
  const { display } = react(pilot.step(), 2.5, move, 'Uneven ground')
  expect(display.throttle).toBeGreaterThan(0)
  expect(display.reading.gap).toBeGreaterThan(3)
  expect(display.reading.gap).toBeLessThan(3.2)
  pilot.rate(0, -1)
  const { stopped } = await pilot.recover(-1, 0, 2.5)
  expect(stopped).toBe(true)
  expect(pilot.ship.fuel).toBeGreaterThan(0)
})

it.each([
  // A 53.6 s hover budget leaves 119.9 kg at the first reading, six ticks in.
  ['prompt', 1, 120.2, 2.5],
  ['late', 1, 120.2, 2.5],
  // Take three seconds per warning and reverse onto a closer patch.
  ['slower', -1, 119.9, 3],
] as const)(
  'keeps the sidestep cue after a %s stop on Io and lands after choosing North %i m/s',
  async (timing, north, fuel, seconds) => {
    const flight = await settleOnIo(fuel)
    const { pilot, react } = flight
    let panel = flight.panel

    // The late pilot notices the warning at 5 m as in the original flight,
    // tapping Zero rates at 20.2 s. The others respond to the fuel warning.
    const stopCue = 'Low fuel · Rough · Zero rates'
    if (timing === 'late') {
      for (let i = 0; i < 10 && panel.display.reading.gap > 5; i++) {
        expect(panel.cue).toBe(stopCue)
        panel = pilot.step()
      }
      expect(panel.display.reading.gap).toBeLessThanOrEqual(5)
    }
    expect(panel.display.reading.gap).toBeGreaterThan(4.9)
    react(panel, seconds, stopCue, 'Uneven ground')
    pilot.rate(0)
    // The ship keeps sinking while braking. A climb here costs the landing reserve.
    panel = pilot.step()
    expect(panel.display.reading.gap).toBeGreaterThan(3.5)
    panel = react(panel, seconds, 'Low fuel · Rough · East or North ±1 m/s', 'Uneven ground')
    if (timing === 'late') expect(panel.display.reading.gap).toBeLessThan(3.5)
    pilot.rate(0, 0, north)
    const { stopped } = await pilot.recover(0, north, seconds)
    expect(stopped).toBe(true)
    expect(pilot.ship.fuel).toBeGreaterThan(0)
  },
)

it('allows a last-chance Settle while braking eastward drift on Mercury', async () => {
  await landingRuntime()
  const pilot = hover('mercury', -47.57701312486102, -0.7766180562566997, 4.139949252596125, 144.04)
  // The first clear patch passes before the pilot can stop. On the second
  // patch, waiting for drift to stop would spend the last landing fuel.
  pilot.rate(0, 1)
  const result = await pilot.recover(1, 0, 3)
  expect(result).toEqual({ lostClearance: true, stopped: true, lastChance: true })
  expect(pilot.ship.fuel).toBe(0)
})
