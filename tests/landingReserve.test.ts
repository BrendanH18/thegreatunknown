import { readFileSync } from 'node:fs'
import { afterEach, expect, it, onTestFinished, vi } from 'vitest'
import type { Coordinates } from '../src/core/contracts'
import { createLocalPose } from '../src/core/localPose'
import { nearSurfaceStart } from '../src/flight/landingStart'
import { practiceGap } from '../src/flight/practiceWorlds'
import { flightWarning } from '../src/game/guide'
import { landingRuntime } from '../src/physics/landingContact'
import { add, unit, vec } from '../src/physics/vectors'
import {
  brakeAdvice,
  canBrake,
  canTryApproach,
  fuelAdvice,
  lowFuelCue,
  panelDescentAdvice,
} from '../src/ui/landingRisk'
import { solarSystem } from '../src/universe'
import { openJourney } from './fixtures/journey'

// Whole descents take a few seconds, and longer on a busy machine.
vi.setConfig({ testTimeout: 30_000 })

const system = solarSystem()
const roughMars = { latitude: -14.999999751731089, longitude: 145.00015976064276 }
const roughMoon = { latitude: 23.221735527505416, longitude: -79.31661128997803 }
afterEach(() => {
  vi.unstubAllGlobals()
})

async function flight(
  bodyId: string,
  gap: number,
  fuel: number,
  vertical: number,
  site?: Coordinates,
) {
  if (bodyId === 'earth')
    vi.stubGlobal('fetch', () =>
      Promise.resolve(new Response(new Uint8Array(readFileSync('public/approach.bin')))),
    )
  const start = await nearSurfaceStart(
    system,
    1,
    { bodyId, site: null },
    undefined,
    new AbortController().signal,
  )
  if (site) {
    // As in landingSite, a pilot can fly over ground a practice start would reject.
    const body = system.bodies.find((b) => b.id === bodyId)!
    const { height } = start.map.inspect(body, site)
    const lat = (site.latitude * Math.PI) / 180
    const lon = (site.longitude * Math.PI) / 180
    const direction = vec(
      Math.cos(lon) * Math.cos(lat),
      Math.sin(lon) * Math.cos(lat),
      Math.sin(lat),
    )
    const frame = { id: bodyId, parent: null, position: vec(), velocity: vec() }
    const bridge = createLocalPose(body, frame, 0, direction, height, start.time)
    bridge.toInertial(
      {
        position: vec(0, 0, 8 + gap),
        velocity: vec(),
        angularVelocity: vec(),
        attitude: { x: 0, y: 1, z: 0, w: 0 },
      },
      start.ship,
    )
  } else {
    const { position } = start.ship
    start.ship.position = add(position, unit(position), gap - practiceGap)
  }
  start.ship.fuel = fuel
  const { t, ship, play, close } = openJourney(system, 1, 'sandbox', start)
  onTestFinished(close)
  const deck = t.landing!
  function rate(speed: number, east = 0) {
    deck.command({ type: 'rate', vertical: speed, east, north: 0 })
  }
  rate(vertical)
  function step(seconds = 0.5) {
    for (let i = 0; i < 60 * seconds; i++) play.step(1 / 60)
    return deck.view()!
  }
  async function stepWithGear() {
    // Gear preparation suspends the simulation clock.
    if (step().phase === 'preparing') await new Promise<void>((resolve) => setImmediate(resolve))
  }
  function trim(mode: 'level' | 'manual') {
    const { hover } = step(3)
    const warned = !!fuelCue()
    deck.command({ type: 'mode', mode })
    expect(deck.view()).toMatchObject({ mode, throttle: hover })
    return warned
  }
  const session = () => play.present(1, 0)
  const advice = () => panelDescentAdvice(deck.view()!, session())
  function fuelCue() {
    const display = deck.view()!
    const { active, canFly, phase, settling, fuel, message } = display
    if (!active || !canFly || (phase !== 'free' && phase !== 'contact') || settling || fuel <= 0)
      return ''
    const current = session()
    const descent = panelDescentAdvice(display, current)
    return descent === fuelAdvice || (!descent && message.startsWith('Low fuel'))
      ? lowFuelCue(display, current.flight)
      : ''
  }
  const suggestsApproach = () => canTryApproach(session().flight, deck.view()!)
  function pausedRisk() {
    play.pause(true)
    const { flight } = session()
    const risk = !canBrake(flight, deck.view(), 'local') && !!flightWarning(flight, 'unpowered')
    play.pause(false)
    return risk
  }
  const status = () => `${ship.fuel.toFixed(1)} kg at ${deck.view()!.reading.gap.toFixed(1)} m`
  function waitForFuel(seconds: number, warned = () => advice() === fuelAdvice, interval = 0.5) {
    for (let s = 0; s < seconds && ship.fuel > 0 && ship.integrity > 0; s += interval) {
      const display = step(interval)
      if (warned()) return display
    }
    throw Error(`No fuel caution by ${status()}`)
  }
  // Sample the footprint at 10 Hz while the pilot reacts to the cue.
  function react(cue: string, seconds: number) {
    for (let i = 0; i < seconds * 10; i++) {
      expect(fuelCue(), status()).toContain(cue)
      step(0.1)
    }
    expect(fuelCue(), status()).toContain(cue)
  }
  function approach(mode: 'rate' | 'manual' | 'level' | 'paused', delay = 3) {
    const warnedBeforeTrim = (mode === 'manual' || mode === 'level') && trim(mode)
    const display = waitForFuel(350, mode === 'paused' ? pausedRisk : undefined)
    const alert = status()
    expect(display.active).toBe(true)
    expect(display.mode).toBe(mode === 'paused' ? 'rate' : mode)
    expect(display.reading.gap).toBeGreaterThan(40)
    expect(advice(), alert).toBe(fuelAdvice)
    expect(suggestsApproach(), alert).toBe(true)

    // After three seconds in an already warned hover, there may no longer
    // be time to recommend a mode change. Keep the caution as fuel runs down.
    if (mode === 'paused') step(3)
    else react(warnedBeforeTrim ? 'Low fuel' : 'Auto → Approach', delay)
    flyApproach()
  }

  function flyApproach() {
    const alert = status()
    deck.command({ type: 'mode', mode: 'approach' })
    let display = step()
    expect(display.mode, alert).toBe('approach')
    for (let s = 0.5; s < 240 && ship.fuel > 0; s += 0.5) {
      const { gap, vertical } = display.reading
      if (Math.abs(gap - 8) < 0.15 && Math.abs(vertical) < 0.08) break
      display = step()
    }
    expect(ship.fuel, alert).toBeGreaterThan(0)
    expect(display.reading.gap, alert).toBeCloseTo(8, 0)
    expect(Math.abs(display.reading.vertical), alert).toBeLessThan(0.08)
    expect(display.siteHazard, alert).toBe('')
  }

  async function flySettle(checkFuel?: () => void) {
    await landingRuntime()
    rate(-0.5)
    // The pads can still support the ship after the last powered tick.
    for (let s = 0; s < 90 && !ship.landed && ship.integrity > 0; s += 0.5) {
      await stepWithGear()
      if (ship.fuel > 0) checkFuel?.()
    }
  }
  async function settleAndLand(cue?: 'powered' | 'last chance') {
    const alert = status()
    expect(deck.view()!.mode, alert).toBe('rate')
    if (cue)
      expect(fuelCue(), alert).toMatch(
        cue === 'powered' ? /Low fuel.*Settle/ : /Impact risk.*Try Settle/,
      )
    await flySettle(() => {
      if (!cue) return
      const { phase, settling } = deck.view()!
      if ((phase === 'free' || phase === 'contact') && !settling)
        expect(fuelCue(), status()).toMatch(
          cue === 'powered' ? /Low fuel.*Settle.*active/ : /Settle.*active/,
        )
    })
    expect(deck.view()!.phase, alert).toBe('supported')
    expect(ship.integrity).toBe(1)
    if (cue !== 'last chance') expect(ship.fuel, alert).toBeGreaterThan(0)
  }
  async function selectRateAndLand() {
    // The panel reveals Settle after the pilot selects Rate.
    deck.command({ type: 'mode', mode: 'rate' })
    step()
    await settleAndLand()
  }
  return {
    deck,
    ship,
    step,
    stepWithGear,
    rate,
    trim,
    advice,
    fuelCue,
    pausedRisk,
    suggestsApproach,
    waitForFuel,
    react,
    approach,
    flyApproach,
    flySettle,
    settleAndLand,
    selectRateAndLand,
    status,
  }
}

it.each([
  ['rate', 'moon', 3500, 300, 0],
  ['rate', 'moon', 3500, 600, -10],
  ['rate', 'moon', 1500, 500, -3],
  ['rate', 'mercury', 3500, 700, -10],
  ['manual', 'moon', 3500, 300, 0],
  ['level', 'moon', 1000, 200, 0],
  ['level', 'mercury', 3500, 500, 0],
  ['level', 'mercury', 3500, 600, 0],
  ['paused', 'moon', 3500, 300, 0],
  // In thin air a long powered descent can consume the landing reserve
  // kilometres before the pilot enters the last 40 m.
  ['rate', 'mars', 3500, 2500, -5],
  ['rate', 'mars', 3500, 1500, -5],
  ['rate', 'mars', 2000, 921, -3],
  ['rate', 'mars', 1000, 900, 0],
  ['rate', 'mars', 150, 487, -1],
  ['rate', 'mars', 2000, 900, -10],
  ['rate', 'io', 2000, 543, -5],
  ['manual', 'mars', 2000, 480, 0],
  ['level', 'mars', 2000, 1100, 0],
  ['level', 'io', 2000, 543, 0],
  ['rate', 'venus', 2000, 1650, 0],
  ['rate', 'titan', 2000, 350, -3],
  ['rate', 'earth', 1000, 1700, -2],
  // The selected Rate fits the tank, but slowing to Settle at 40 m does not.
  ['rate', 'moon', 150, 190, -3],
  ['rate', 'moon', 150, 150, -5],
  ['rate', 'mercury', 150, 480, -3],
  ['rate', 'mercury', 150, 380, -5],
] as const)(
  'can land after the first %s caution on %s at %i m, %i kg, starting in Rate %i',
  async (mode, body, gap, fuel, vertical) => {
    const pilot = await flight(body, gap, fuel, vertical)
    pilot.approach(mode)
    await pilot.selectRateAndLand()
  },
)

// Level inherits hover throttle, so an unattended ship rises as fuel burns.
// The 5 km ceiling applies while Approach coasts to the peak too.
it.each([
  ['earth', 2000, 3500],
  ['earth', 2200, 3500],
  ['mars', 3500, 1350],
  ['io', 4450, 720],
  ['mercury', 4800, 1100],
  ['mercury', 4800, 975],
] as const)(
  'leaves five seconds to choose Approach on rising %s trim at %i m with %i kg',
  async (body, gap, fuel) => {
    const p = await flight(body, gap, fuel, 0)
    p.approach('level', 5)
    await p.selectRateAndLand()
  },
)

it.each([
  ['earth', 2200, 3500, false],
  ['io', 4450, 720, true],
  ['mercury', 4800, 1100, true],
] as const)(
  'recovers with Cut after missing the first Approach cue on %s',
  async (body, gap, fuel, crossesLimit) => {
    const p = await flight(body, gap, fuel, 0)
    p.trim('level')
    const missed = p.waitForFuel(200, () => p.fuelCue().includes('Cut'), 0.1)
    expect(missed.reading.gap).toBeLessThan(5000)
    expect(p.suggestsApproach()).toBe(false)
    expect(p.fuelCue()).toContain('Approach on descent')
    p.step(5)
    p.deck.command({ type: 'cut' })
    let crossed = false
    for (let i = 0; i < 300; i++) {
      const { reading } = p.step(0.1)
      if (reading.gap > 5000) {
        crossed = true
        expect(p.fuelCue(), p.status()).toBe('Low fuel · Coast to 5 km')
      } else if (reading.vertical < 0) break
    }
    expect(crossed).toBe(crossesLimit)
    expect(p.deck.view()!.reading.vertical).toBeLessThan(0)
    p.react('Auto → Approach', 3)
    p.flyApproach()
    await p.selectRateAndLand()
  },
)

it('prioritises braking over a fuel cue when returning too fast above 5 km', async () => {
  const p = await flight('mars', 5400, 500, 0)
  p.deck.command({ type: 'cut' })
  p.ship.velocity = add(p.ship.velocity, unit(p.ship.position), -400)
  const display = p.step(1 / 60)
  expect(display.reading.gap).toBeGreaterThan(5000)
  expect(display.reading.vertical).toBeLessThan(-390)
  expect(p.advice()).toBe(brakeAdvice)
  expect(p.fuelCue()).toBe('')
})

it('leaves a well-fuelled climb through the Approach ceiling alone', async () => {
  const p = await flight('earth', 4800, 18000, 0)
  p.trim('level')
  for (let i = 0; i < 180; i++) {
    if (p.step().reading.gap > 5050) break
    expect(p.fuelCue()).toBe('')
  }
  expect(p.deck.view()!.reading.gap).toBeGreaterThan(5000)
  expect(p.fuelCue()).toBe('')
})

it.each([
  ['venus', 'rate', 2900],
  ['titan', 'rate', 485],
  ['venus', 'approach', 800],
  ['titan', 'approach', 145],
] as const)(
  'allows for drag on %s during a powered %s descent with %i kg',
  async (body, mode, fuel) => {
    const pilot = await flight(body, 2000, fuel, -10)
    if (mode === 'approach') pilot.deck.command({ type: 'mode', mode })
    for (let s = 0; s < 250; s += 0.5) {
      const display = pilot.step()
      expect(display.mode).toBe(mode)
      expect(pilot.fuelCue(), pilot.status()).toBe('')
      if (mode === 'rate' ? display.reading.gap <= 40 : display.reading.gap <= 8.15) break
    }
    expect(pilot.deck.view()!.reading.gap).toBeLessThanOrEqual(mode === 'rate' ? 40 : 8.15)
    await pilot.selectRateAndLand()
  },
)

it.each([
  ['moon', 'rate', 300, 20],
  ['mercury', 'level', 500, 15],
] as const)(
  'warns in the 8 m hover on %s in time to choose Settle',
  async (body, mode, fuel, deadline) => {
    const pilot = await flight(body, 3500, fuel, 0)
    pilot.approach(mode)
    const display = pilot.waitForFuel(deadline)
    expect(display.mode).toBe('approach')
    expect(display.reading.gap).toBeCloseTo(8, 0)
    pilot.step(3)
    expect(pilot.advice(), pilot.status()).toBe(fuelAdvice)
    await pilot.selectRateAndLand()
  },
)

it.each([
  ['moon', 56],
  ['moon', 90],
  ['mercury', 130],
] as const)(
  'Settle arrests sideways Rate from 8 m on %s with %i kg after the fuel caution',
  async (body, fuel) => {
    const { rate, waitForFuel, step, advice, settleAndLand } = await flight(body, 8, fuel, 0)
    rate(0, 1)
    expect(waitForFuel(20)).toMatchObject({ phase: 'free', east: 1, vertical: 0, siteHazard: '' })
    const { reading, siteHazard } = step(3)
    expect(advice()).toBe(fuelAdvice)
    expect(siteHazard).toBe('')
    expect(reading.east).toBeGreaterThan(0.5)
    // Settle clears East and North as it commands the descent.
    await settleAndLand()
  },
)

it.each([
  ['clear', 56, undefined],
  ['uneven', 60, roughMoon],
] as const)(
  'keeps Settle available on the last fuel after crossing %s lunar ground',
  async (_, fuel, site) => {
    const pilot = await flight('moon', 8, fuel, 0, site)
    const { deck, rate, step, fuelCue, status } = pilot
    if (site) {
      deck.command({ type: 'mode', mode: 'approach' })
      expect(step(3).siteHazard).toBe('Uneven ground')
      deck.command({ type: 'mode', mode: 'rate' })
      step(3)
      expect(fuelCue()).toContain('East')
      rate(0, 0.3)
      step(4.5)
    } else {
      rate(0, 1)
      step(8)
    }
    expect(deck.view()!.siteHazard).toBe('')
    expect(fuelCue()).toContain('Settle')
    // During a three-second reaction, Zero rates would spend the last fuel hovering.
    for (let i = 0; i < 6; i++) {
      step()
      expect(fuelCue(), status()).toContain('Settle')
    }
    await pilot.settleAndLand('last chance')
  },
)

it('keeps Settle active while levelling through 5 m on the Moon', async () => {
  const pilot = await flight('moon', 5.5, 60, 0)
  pilot.rate(0, 1)
  pilot.waitForFuel(10)
  expect(pilot.step(3).reading.east).toBeGreaterThan(0.5)
  await pilot.settleAndLand('powered')
})

it.each([0, 1])(
  'can still land from a 3 m lunar hover with the gear active and East set to %i m/s',
  async (east) => {
    const pilot = await flight('moon', 3, 50, 0)
    await landingRuntime()
    pilot.rate(0, east)
    await pilot.stepWithGear()
    expect(pilot.waitForFuel(10)).toMatchObject({
      phase: 'contact',
      settling: false,
      east,
      vertical: 0,
    })
    const display = pilot.step(3)
    expect(pilot.advice()).toBe(fuelAdvice)
    expect(display.siteHazard).toBe('')
    expect(display.reading.gap).toBeCloseTo(3, 0)
    if (east) {
      expect(display.reading.east).toBeGreaterThan(0.5)
      // Zero rates first. Allow the ship to brake before asking it to descend.
      pilot.rate(0)
      const { reading } = pilot.step(6)
      expect(Math.abs(reading.east)).toBeLessThan(0.5)
      expect(reading.tilt).toBeLessThan(5)
      expect(pilot.advice()).toBe(fuelAdvice)
    }
    await pilot.settleAndLand()
  },
)

it.each([
  ['mars', 130],
  ['io', 65],
] as const)('warns in a 3 m Rate hover on %s despite the gear message', async (body, fuel) => {
  const pilot = await flight(body, 3, fuel, 0)
  await landingRuntime()
  await pilot.stepWithGear()
  expect(pilot.step().phase).toBe('contact')
  expect(pilot.fuelCue()).toBe('')
  expect(pilot.waitForFuel(15)).toMatchObject({
    phase: 'contact',
    settling: false,
    message: 'Gear down · fly to touchdown',
    siteHazard: '',
  })
  for (let i = 0; i < 6; i++) {
    expect(pilot.fuelCue(), pilot.status()).toContain('Settle')
    pilot.step()
  }
  await pilot.settleAndLand('powered')
})

it('keeps the pilot’s fuel warning through gear handover on Mars', async () => {
  const pilot = await flight('mars', 4.5, 60, 0)
  expect(pilot.step()).toMatchObject({ phase: 'free', message: expect.stringMatching(/^Low fuel/) })
  expect(pilot.advice()).toBe(fuelAdvice)
  await pilot.settleAndLand('powered')
})

it.each([
  ['mars', 'rate', 170],
  ['io', 'rate', 90],
  ['mars', 'approach', 250],
  ['io', 'approach', 130],
] as const)('leaves time to land from the 8 m hover on %s in %s', async (body, mode, fuel) => {
  const pilot = await flight(body, mode === 'approach' ? practiceGap : 8, fuel, 0)
  if (mode === 'approach') pilot.deck.command({ type: 'mode', mode })
  pilot.step()
  expect(pilot.fuelCue()).toBe('')
  const display = pilot.waitForFuel(40, () => !!pilot.fuelCue())
  expect(display).toMatchObject({ mode, phase: 'free', siteHazard: '' })
  expect(display.reading.gap).toBeCloseTo(8, 0)
  expect(display.message).not.toContain('Low fuel')
  // Give the pilot three seconds for each control, including the handover.
  if (mode === 'approach') {
    expect(pilot.fuelCue()).toContain('Rate → Settle')
    pilot.step(3)
    pilot.deck.command({ type: 'mode', mode: 'rate' })
  }
  expect(pilot.fuelCue()).toContain('Settle −0.5 now')
  pilot.step(3)
  await pilot.settleAndLand('powered')
})

function moveUntilClear(pilot: Awaited<ReturnType<typeof flight>>, east: number, delay: number) {
  const { deck, step, fuelCue, rate, status, react } = pilot
  react('East or North ±1 m/s', delay)
  rate(0, east)
  for (let i = 0; i < 200 && deck.view()!.siteHazard; i++) {
    expect(fuelCue(), status()).toMatch(/^Low fuel · (Zero rates once clear|Move until clear)$/)
    step(0.1)
  }
  expect(deck.view()!.siteHazard).toBe('')
}

async function stopAndLand(pilot: Awaited<ReturnType<typeof flight>>, delay: number) {
  pilot.react('Zero rates to stop', delay)
  pilot.rate(0)
  pilot.step(0.1)
  for (let i = 0; i < 70 && pilot.fuelCue().includes('Stopping drift'); i++) pilot.step(0.1)
  pilot.react('Settle −0.5 now', delay)
  await pilot.settleAndLand()
}

it.each([
  ['mars', 4.5, 132, 1, roughMars],
  ['mars', 4.9, 160, -1, roughMars],
  ['moon', 4, 58, 1, roughMoon],
] as const)(
  'can move clear of uneven ground and land on %s at %f m with %i kg and East %i m/s',
  async (body, gap, fuel, east, site) => {
    const pilot = await flight(body, gap, fuel, 0, site)
    const display = pilot.waitForFuel(15, () => !!pilot.fuelCue(), 0.1)
    expect(display.siteHazard).toBe('Uneven ground')
    moveUntilClear(pilot, east, 3)
    await stopAndLand(pilot, 3)
  },
)

it('warns early enough to cross the long uneven lunar site and stop before Settle', async () => {
  const pilot = await flight('moon', 4, 70, 0, roughMoon)
  expect(pilot.step().siteHazard).toBe('Uneven ground')
  expect(pilot.fuelCue()).toBe('')
  pilot.waitForFuel(4, () => !!pilot.fuelCue(), 0.1)
  moveUntilClear(pilot, -1, 3)
  expect(pilot.deck.view()!.reading.east).toBeLessThan(-0.9)
  await stopAndLand(pilot, 3)
})

it('brakes during Settle when there is only one tap left after crossing the lunar site', async () => {
  const pilot = await flight('moon', 4, 58, 0, roughMoon)
  pilot.step(0.1)
  moveUntilClear(pilot, -1, 3)
  pilot.react('Settle −0.5', 3)
  await pilot.settleAndLand('last chance')
})

it.each([
  [4.5, 154],
  [4.8, 154],
  [4.8, 160],
])('warns while still clear of rough Mars ground at %f m with %i kg', async (gap, fuel) => {
  const pilot = await flight('mars', gap, fuel, 0)
  pilot.rate(0, 1)
  expect(pilot.waitForFuel(2, () => !!pilot.fuelCue(), 0.1).siteHazard).toBe('')
  pilot.react('Zero rates to stop', 2)
  pilot.rate(0)
  let display = pilot.step(0.1)
  expect(display.reading.east).toBeGreaterThan(0.3)
  // The ordinary reserve is enough here. Keep the stop visible until the
  // deck can offer its normal clear-hover instruction to choose Settle.
  for (let i = 0; i < 70 && display.reading.east >= 0.08; i++) {
    expect(pilot.fuelCue(), pilot.status()).toBe('Low fuel · Stopping drift')
    display = pilot.step(0.1)
  }
  expect(display.siteHazard).toBe('')
  expect(Math.hypot(display.reading.east, display.reading.north)).toBeLessThan(0.08)
  expect(display.reading.tilt).toBeLessThan(5)
  expect(pilot.fuelCue()).toBe('')
  pilot.step(2)
  expect(pilot.fuelCue()).toContain('Settle −0.5 now')
  await pilot.settleAndLand()
})

it.each([4.5, 4.8])(
  'recovers when braking carries the ship onto rough Mars ground from %f m',
  async (gap) => {
    const pilot = await flight('mars', gap, 154, 0)
    const { rate, step, fuelCue, react } = pilot
    rate(0, 1)
    // A late response at the old warning position still needs to work.
    expect(step(gap === 4.8 ? 8 : 8.7).siteHazard).toBe('')
    react('Zero rates to stop', 2)
    rate(0)
    step(0.1)
    expect(fuelCue()).toContain('Settle −0.5 now')
    // At 4.8 m the footprint changes just after the two seconds to select Settle.
    if (gap === 4.8) {
      react('Settle −0.5 now', 2)
      rate(-0.5)
    }
    let crossing = step(0.1)
    for (let i = 1; i < 20 && !crossing.siteHazard; i++) crossing = step(0.1)
    expect(crossing.siteHazard).toBe('Uneven ground')
    expect(crossing.reading.east).toBeGreaterThan(0.5)
    if (gap === 4.8) {
      react('Rough · Zero rates', 2)
      rate(0)
      step(0.1)
    }
    moveUntilClear(pilot, -1, 2)
    await stopAndLand(pilot, 2)
  },
)

it('keeps the fuel warning when braking brings the pads over uneven Mars ground', async () => {
  const pilot = await flight('mars', 3, 130, 0)
  await landingRuntime()
  pilot.rate(0, 1)
  await pilot.stepWithGear()
  // The point where we stop depends on when we first see Zero rates.
  for (let i = 0; i < 100 && !pilot.fuelCue(); i++) pilot.step(0.1)
  expect(pilot.fuelCue()).toContain('Zero rates')
  pilot.step(3)
  pilot.rate(0)
  expect(pilot.fuelCue()).toContain('Settle')
  expect(pilot.step(3)).toMatchObject({ phase: 'contact', siteHazard: 'Uneven ground' })
  for (let i = 0; i < 6; i++) {
    expect(pilot.fuelCue(), pilot.status()).toBe('Low fuel · Uneven ground')
    pilot.step()
  }
  expect(pilot.deck.view()!.reading.hazard).toBe('Uneven ground')
  // Backtrack to clear ground. A climb would spend the landing reserve.
  pilot.rate(0, -1)
  expect(pilot.fuelCue()).toBe('Low fuel · Zero rates to stop')
  expect(pilot.step(3).siteHazard).toBe('')
  pilot.rate(0)
  await pilot.settleAndLand('powered')
})

it('keeps gear preparation, a climb and urgent braking clear of the Mars fuel cue', async () => {
  const pilot = await flight('mars', 3, 70, 0)
  await landingRuntime()
  expect(pilot.step().phase).toBe('preparing')
  expect(pilot.advice()).toBe('')
  await pilot.stepWithGear()
  expect(pilot.step().phase).toBe('contact')
  expect(pilot.advice()).toBe(fuelAdvice)
  pilot.rate(1)
  expect(pilot.step().reading.vertical).toBeGreaterThan(0)
  expect(pilot.advice()).toBe('')
  pilot.rate(-3)
  expect(pilot.step().reading.vertical).toBeLessThan(-0.7)
  pilot.rate(0)
  expect(pilot.advice()).toBe('Slow descent to 0.5 m/s')
})

it.each([
  [1, 47],
  [1, 65],
  [3, 47],
  [3, 65],
] as const)('can stop and settle on Io at East %i m/s with %i kg', async (east, fuel) => {
  const pilot = await flight('io', 3, fuel, 0)
  await landingRuntime()
  pilot.rate(0, east)
  await pilot.stepWithGear()
  expect(pilot.waitForFuel(15).phase).toBe('contact')
  pilot.step(3)
  expect(pilot.fuelCue()).toContain('Zero rates')
  pilot.rate(0)
  // Allow three seconds to respond to each command while the gear is down.
  for (let s = 0; s < 10; s += 0.5) {
    pilot.step()
    expect(pilot.advice(), pilot.status()).toBe(fuelAdvice)
    if (pilot.fuelCue().includes('Settle')) break
  }
  expect(pilot.fuelCue()).toContain('Settle')
  pilot.step(3)
  const cue = pilot.fuelCue()
  await pilot.settleAndLand(cue.startsWith('Impact risk') ? 'last chance' : 'powered')
})

it.each([
  [1, 50],
  [3, 75],
] as const)(
  'follows Zero rates and the first Settle cue from 3 m at East %i m/s',
  async (east, fuel) => {
    const pilot = await flight('moon', 3, fuel, 0)
    await landingRuntime()
    pilot.rate(0, east)
    await pilot.stepWithGear()
    expect(pilot.waitForFuel(20).phase).toBe('contact')
    pilot.step(3)
    expect(pilot.fuelCue()).toContain('Zero rates')
    pilot.rate(0)
    pilot.step()
    if (east === 3) expect(pilot.fuelCue()).toContain('Stopping drift')
    for (let s = 0.5; s < 15 && pilot.fuelCue().includes('Stopping drift'); s += 0.5) pilot.step()
    await pilot.settleAndLand('powered')
  },
)

it.each([
  ['moon', 'manual', 120],
  ['mercury', 'level', 180],
] as const)(
  'can still settle after the warning at 15 m on %s with inherited %s trim',
  async (body, mode, fuel) => {
    const pilot = await flight(body, 15, fuel, 0)
    pilot.trim(mode)
    pilot.waitForFuel(60)
    const { reading } = pilot.step(3)
    expect(reading.vertical).toBeGreaterThan(0)
    expect(pilot.advice(), pilot.status()).toBe(fuelAdvice)
    await pilot.selectRateAndLand()
  },
)

it.each([
  [90, true],
  [400, false],
] as const)(
  'checks fuel throughout the final 40 m and Settle with %i kg on the Moon',
  async (fuel, short) => {
    const { ship, step, flySettle, advice, status } = await flight('moon', 150, fuel, -5)
    const checkFuel = () => expect(advice() === fuelAdvice, status()).toBe(short)
    let display = step()
    checkFuel()
    for (let s = 0; s < 35 && display.reading.gap >= 40; s += 0.5) display = step()
    expect(display.reading.gap).toBeLessThan(40)
    checkFuel()
    // Follow the usual slowdown after one second, even if warned.
    step(1)
    await flySettle(checkFuel)
    expect(ship.fuel > 0).toBe(!short)
    expect(ship.landed).toBe(!short)
  },
)

it.each(['manual', 'level'] as const)(
  'keeps warning through the slow upward drift on inherited %s trim',
  async (mode) => {
    const { deck, ship, trim, step, advice, suggestsApproach } = await flight('moon', 3500, 100, 0)
    trim(mode)
    for (let s = 0.5; s <= 20; s += 0.5) {
      const { reading } = step()
      expect(advice(), `${ship.fuel.toFixed(1)} kg at ${reading.vertical.toFixed(3)} m/s`).toBe(
        fuelAdvice,
      )
      expect(suggestsApproach()).toBe(false)
    }
    expect(deck.view()!.reading.vertical).toBeGreaterThan(0.08)
  },
)

it('keeps a healthy lunar descent, hover, climb and Approach clear', async () => {
  const { deck, rate, trim, step, advice, pausedRisk } = await flight('moon', 3500, 18000, -10)
  for (const command of [-10, 0, 'manual', 'level', 3, 'approach'] as const) {
    if (command === 'approach') deck.command({ type: 'mode', mode: command })
    else if (typeof command === 'number') rate(command)
    else {
      rate(0)
      trim(command)
    }
    for (let s = 0.5; s <= 12; s += 0.5) {
      const { mode } = step()
      expect(advice()).toBe('')
      if (mode === 'rate' || mode === 'approach') expect(pausedRisk()).toBe(false)
    }
  }
})
