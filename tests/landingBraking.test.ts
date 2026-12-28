import { afterEach, expect, it, onTestFinished, vi } from 'vitest'
import { nearSurfaceStart } from '../src/flight/landingStart'
import { practiceGap } from '../src/flight/practiceWorlds'
import { landingRuntime } from '../src/physics/landingContact'
import { add, unit } from '../src/physics/vectors'
import { fuelAdvice, lowFuelCue, lowRateCue, panelDescentAdvice } from '../src/ui/landingRisk'
import { solarSystem } from '../src/universe'
import { openJourney } from './fixtures/journey'

const system = solarSystem()
afterEach(() => vi.unstubAllGlobals())

async function approach(bodyId: string, fuel: number) {
  await landingRuntime()
  const start = await nearSurfaceStart(
    system,
    1,
    { bodyId, site: null },
    undefined,
    new AbortController().signal,
  )
  const { ship } = start
  ship.position = add(ship.position, unit(ship.position), 5.5 - practiceGap)
  ship.fuel = fuel
  const { t, play, close } = openJourney(system, 1, 'sandbox', start)
  onTestFinished(close)
  const deck = t.landing!
  const rate = (vertical: number, east = 0) =>
    deck.command({ type: 'rate', vertical, east, north: 0 })
  function step(seconds = 0.5) {
    for (let i = 0; i < 60 * seconds; i++) play.step(1 / 60)
    return deck.view()!
  }
  function cue() {
    const display = deck.view()!
    const session = play.present(1, 0)
    const advice = panelDescentAdvice(display, session)
    return advice === fuelAdvice || (!advice && display.message.startsWith('Low fuel'))
      ? lowFuelCue(display, session.flight)
      : ''
  }
  return { ship, deck, play, rate, step, cue }
}

it.each([
  ['europa', 56, 1],
  ['ganymede', 61, 1],
  ['callisto', 52, 1],
  ['moon', 52, 2],
] as const)(
  'keeps Settle active through the braking turn on %s with %i kg and East %i m/s',
  async (bodyId, fuel, east) => {
    const { ship, deck, rate, step, cue } = await approach(bodyId, fuel)
    rate(0, east)
    step()
    for (let s = 0.5; s < 10 && !cue(); s += 0.5) step()
    if (east === 2) {
      step(1)
      expect(cue()).toContain('Zero rates')
      rate(0)
      step()
      expect(cue()).toContain('Stopping drift')
      for (let s = 0.5; s < 6 && cue().includes('Stopping drift'); s += 0.5) step()
      step(1)
    } else step(3)
    expect(cue()).toContain('Settle −0.5 now')
    rate(-0.5)
    let peakTilt = 0
    for (let s = 0; s < 20 && !ship.landed && ship.integrity > 0; s += 0.5) {
      const { phase, settling, reading } = step()
      if (phase === 'preparing') await new Promise<void>((resolve) => setImmediate(resolve))
      if (settling || (phase !== 'free' && phase !== 'contact')) continue
      peakTilt = Math.max(peakTilt, reading.tilt)
      expect(cue()).toBe('Low fuel · Settle −0.5 active')
    }
    expect(peakTilt).toBeGreaterThan(10)
    expect(deck.view()!.phase).toBe('supported')
    expect(ship.integrity).toBe(1)
    expect(ship.fuel).toBeGreaterThan(0)
  },
)

it('allows the braking lean only during a powered Settle with room to level', async () => {
  const { rate, step, play } = await approach('callisto', 52)
  rate(0, 1)
  step(9)
  rate(-0.5)
  const display = step(2)
  const { reading } = display
  const { flight } = play.present(1, 0)
  expect(reading.tilt).toBeGreaterThan(10)
  expect(lowFuelCue(display, flight)).toContain('Settle −0.5 active')
  expect(lowFuelCue({ ...display, throttle: 0 }, flight)).toBe(fuelAdvice)
  for (const change of [{ gap: 2 }, { tilt: 18 }, { east: 2 }, { vertical: -1 }]) {
    expect(lowFuelCue({ ...display, reading: { ...reading, ...change } }, flight)).toBe(fuelAdvice)
  }
  const hover = {
    ...display,
    vertical: 0,
    reading: { ...reading, gap: 5.5, east: 0.4, vertical: 0 },
  }
  expect(lowFuelCue(hover, flight)).toContain('Stopping drift')
  expect(lowFuelCue({ ...hover, east: 1 }, flight)).toContain('Zero rates')
  expect(lowFuelCue({ ...hover, siteHazard: 'Uneven ground' }, flight)).toContain('Uneven ground')
  const depleted = { ...flight, ship: { ...flight.ship, deltaV: 1 } }
  expect(lowFuelCue(hover, depleted)).toBe(fuelAdvice)
  expect(lowFuelCue(display, depleted)).toBe(fuelAdvice)
})

it('waits for drift to stop only while the usual landing reserve is intact', async () => {
  const { rate, step, play } = await approach('moon', 60)
  rate(0)
  const display = step()
  const reading = { ...display.reading, gap: 4, north: -0.6 }
  const braking = { ...display, reading }
  const { flight } = play.present(1, 0)
  // Eight seconds to descend, plus drift and the ordinary 15 s reserve.
  const budget = (seconds: number) => ({
    ...flight,
    ship: { ...flight.ship, deltaV: seconds * reading.gravity },
  })
  expect(lowFuelCue(braking, budget(25))).toBe('Low fuel · Stopping drift')
  expect(lowFuelCue(braking, budget(23))).toBe('Low fuel · Settle −0.5 now')
  expect(lowFuelCue(braking, budget(8))).toBe('Impact risk · Try Settle −0.5')
  expect(lowFuelCue({ ...braking, north: -1 }, budget(25))).toContain('Zero rates to stop')
  expect(lowFuelCue({ ...braking, reading: { ...reading, north: -0.05 } }, budget(25))).toContain(
    'Settle −0.5 now',
  )
})

it('keeps the extra fuel warning if Settle is pressed before the stop', async () => {
  const { rate, step, play } = await approach('moon', 60)
  rate(0)
  const display = step()
  const reading = { ...display.reading, gap: 4, east: 0.6 }
  const session = play.present(1, 0)
  const flight = {
    ...session.flight,
    ship: { ...session.flight.ship, deltaV: 27 * reading.gravity },
  }
  const settling = { ...display, reading, vertical: -0.5 }
  const stopped = { ...settling, reading: { ...reading, east: 0 } }
  const rough = { ...stopped, siteHazard: 'Uneven ground' }
  const advice = (view: typeof display) => panelDescentAdvice(view, { ...session, flight })
  expect(advice({ ...display, reading })).toBe(fuelAdvice)
  expect(advice(settling)).toBe(fuelAdvice)
  expect(lowFuelCue(settling, flight)).toBe('Low fuel · Settle −0.5 active')
  expect(advice(rough)).toBe(fuelAdvice)
  expect(lowFuelCue(rough, flight)).toBe('Low fuel · Rough · Zero rates')
  // Too low to interrupt Settle, still too little fuel for a climb.
  const lower = { ...rough, reading: { ...rough.reading, gap: 3.2 } }
  expect(advice(lower)).toBe(fuelAdvice)
  expect(lowFuelCue(lower, flight)).toBe('Low fuel · Uneven ground')
  expect(advice(stopped)).toBe('')
  expect(advice({ ...settling, vertical: 1 })).toBe('')
})

it('allows three seconds to stop a Settle before reaching the descent limit', async () => {
  const { rate, step, play } = await approach('io', 80)
  rate(-0.5)
  // Fly the real Rate response with an uneven footprint reported by the deck.
  let display = step(0.1)
  for (let i = 0; i < 25 && display.reading.gap > 5.2; i++) display = step(0.1)
  expect(display.reading.gap).toBeGreaterThan(5)
  expect(panelDescentAdvice(display, play.present(1, 0))).toBe('')
  for (let i = 0; i <= 30; i++) {
    if (i) display = step(0.1)
    const rough = { ...display, siteHazard: 'Uneven ground' }
    const session = play.present(1, 0)
    expect(lowRateCue(rough)).toBe('Rough · Zero rates')
    expect(panelDescentAdvice(rough, session)).toBe(fuelAdvice)
    expect(lowFuelCue(rough, session.flight)).toBe('Low fuel · Rough · Zero rates')
  }
  expect(display.reading.gap).toBeGreaterThan(3.5)
  rate(0)
  const stopped = step(3)
  expect(stopped.reading.gap).toBeGreaterThan(3.2)
  expect(stopped.reading.gap).toBeLessThan(3.5)
  expect(
    lowFuelCue({ ...stopped, siteHazard: 'Uneven ground' }, play.present(1, 0).flight),
  ).toContain('East or North ±1 m/s')
})

it('keeps the same manoeuvre as the fuel warning changes during a low sidestep', async () => {
  const { rate, step, play } = await approach('io', 70)
  rate(0)
  const display = step()
  const session = play.present(1, 0)
  const { gravity } = display.reading
  const budget = (seconds: number) => ({
    ...session.flight,
    ship: { ...session.flight.ship, deltaV: seconds * gravity },
  })
  const ample = budget(45)
  const short = budget(27)
  function check(view: typeof display, cue: string) {
    expect(panelDescentAdvice(view, { ...session, flight: ample })).toBe('')
    expect(lowRateCue(view)).toBe(cue)
    expect(panelDescentAdvice(view, { ...session, flight: short })).toBe(fuelAdvice)
    expect(lowFuelCue(view, short)).toBe('Low fuel · ' + cue)
  }
  const rough = { ...display, siteHazard: 'Uneven ground' }
  for (const gap of [5.2, 4.96, 3.5]) {
    const reading = { ...display.reading, gap, vertical: -0.5 }
    check({ ...rough, reading, vertical: -0.5 }, 'Rough · Zero rates')
  }
  // At 5.7 m only the ordinary descent reserve applies. The fuel
  // threshold falls between 26 and 27 s, with the same action either way.
  const falling = { ...display.reading, gap: 5.7, vertical: -0.5 }
  const early = { ...rough, reading: falling, vertical: -0.5 }
  expect(panelDescentAdvice(early, { ...session, flight: short })).toBe('')
  expect(lowRateCue(early)).toBe('Rough · Zero rates')
  expect(panelDescentAdvice(early, { ...session, flight: budget(26) })).toBe(fuelAdvice)
  expect(lowFuelCue(early, budget(26))).toBe('Low fuel · Rough · Zero rates')
  // Crossing can continue here, but neither the low hover prompt nor
  // its extra fuel allowance should start above 5.2 m.
  const higher = { ...rough, reading: { ...display.reading, gap: 5.5 }, north: -1 }
  expect(lowRateCue(higher)).toBe('Zero rates once clear')
  expect(lowRateCue({ ...higher, north: 0 })).toBe('')
  expect(panelDescentAdvice(higher, { ...session, flight: budget(36) })).toBe('')
  // A slower descent on the sliders can also be interrupted with Zero rates.
  const sliding = { ...display.reading, gap: 4.96, vertical: -0.3, east: 0.4 }
  check({ ...rough, reading: sliding, vertical: -0.3, east: 0.5 }, 'Rough · Zero rates')
  for (const [gap, vertical] of [
    [3.67, -0.43],
    [3.49, -0.15],
    [3.4, -0.01],
    [3.2, 0],
    [3.1, -0.04],
    [3.1, 0],
  ] as const) {
    const reading = { ...display.reading, gap, vertical }
    const braking = { ...rough, reading }
    check(braking, 'Rough · East or North ±1 m/s')
    check({ ...braking, north: 1 }, 'Zero rates once clear')
  }
  const reading = { ...display.reading, gap: 3.1, north: 0.6 }
  const clear = { ...display, reading }
  check({ ...clear, north: 1 }, 'Zero rates to stop')
  check(clear, 'Stopping drift')
  const stopped = { ...clear, reading: { ...reading, north: 0 } }
  expect(lowRateCue(stopped)).toBe('')
  expect(panelDescentAdvice(stopped, { ...session, flight: short })).toBe('')
})

it('keeps a slow Rate crossing active only over known uneven ground through 40 m', async () => {
  const { rate, step, play } = await approach('moon', 60)
  rate(0, 0.3)
  const display = step()
  const { flight } = play.present(1, 0)
  const budget = (seconds: number) => ({
    ...flight,
    ship: { ...flight.ship, deltaV: seconds * display.reading.gravity },
  })
  for (const gap of [5.2, 5.21, 8, 15.9, 40]) {
    const reading = { ...display.reading, gap, hazard: '', east: 0.3, north: 0, vertical: 0 }
    const clear = { ...display, reading, siteHazard: '' }
    const margin = { ...clear, siteHazard: 'Uneven ground' }
    const centre = { ...clear, reading: { ...reading, hazard: 'Uneven ground' } }
    const low = budget(2 * gap + 8)
    for (const crossing of [margin, centre]) {
      expect(lowRateCue(crossing)).toBe('Zero rates once clear')
      expect(lowFuelCue(crossing, low)).toBe('Low fuel · Zero rates once clear')
      expect(lowFuelCue(crossing, budget(2 * gap + 2))).toBe('Low fuel · Move until clear')
    }
    // Approach is available again at 40 m once the footprint clears.
    expect(lowRateCue(clear)).toBe('')
    expect(lowFuelCue(clear, low)).toBe(
      gap === 40 ? 'Low fuel · Try Auto → Approach' : 'Low fuel · Settle −0.5 now',
    )
  }
  const high = { ...display, siteHazard: 'Uneven ground' }
  const above = { ...high, reading: { ...display.reading, gap: 40.01 } }
  expect(lowRateCue(above)).toBe('')
  expect(lowFuelCue(above, budget(90))).toBe(fuelAdvice)
  const descent = { ...high, reading: { ...display.reading, gap: 5.71 }, vertical: -0.5 }
  expect(lowRateCue(descent)).toBe('')
})

it('keeps the same steep crossing as the fuel warning appears', async () => {
  const { rate, step, play } = await approach('io', 80)
  rate(0, 1)
  const display = step()
  const session = play.present(1, 0)
  const { flight } = session
  const reading = { ...display.reading, gap: 8, vertical: 0, east: 1, north: 0, hazard: '' }
  const budget = (seconds: number) => ({
    ...flight,
    ship: { ...flight.ship, deltaV: seconds * reading.gravity },
  })
  const clear = { ...display, reading, siteHazard: '' }
  const steep = 'Slope too steep'
  for (const crossing of [
    { ...clear, siteHazard: steep },
    { ...clear, reading: { ...reading, hazard: steep } },
  ]) {
    expect(panelDescentAdvice(crossing, { ...session, flight: budget(90) })).toBe('')
    expect(lowRateCue(crossing)).toBe('Zero rates once clear')
    expect(panelDescentAdvice(crossing, { ...session, flight: budget(25) })).toBe(fuelAdvice)
    expect(lowFuelCue(crossing, budget(25))).toBe('Low fuel · Zero rates once clear')
    expect(lowFuelCue(crossing, budget(18))).toBe('Low fuel · Move until clear')
  }
  expect(lowRateCue(clear)).toBe('')
  expect(lowFuelCue(clear, budget(25))).toBe('Low fuel · Settle −0.5 now')

  // The steep-site move is offered as soon as the gap exceeds 5 m.
  const edge = { ...clear, siteHazard: steep, reading: { ...reading, gap: 5.1, east: 0, tilt: 0 } }
  expect(lowFuelCue({ ...edge, east: 0 }, budget(25))).toContain('Adjust East or North')
  expect(lowRateCue(edge)).toBe('Zero rates once clear')
  expect(lowFuelCue(edge, budget(25))).toBe('Low fuel · Zero rates once clear')
  const low = { ...edge, reading: { ...edge.reading, gap: 5 } }
  expect(lowRateCue(low)).toBe('')
  expect(lowFuelCue(low, budget(25))).toBe('Low fuel · Zero rates to stop')
})

it('allows the Rate lean only while crossing rough ground above 5 m', async () => {
  const { rate, step, play } = await approach('moon', 60)
  rate(0, 1)
  const display = step()
  const { flight } = play.present(1, 0)
  const reading = { ...display.reading, gap: 8, vertical: 0, east: 0.2, north: 0, hazard: '' }
  for (const siteHazard of ['Uneven ground', 'Slope too steep']) {
    for (const tilt of [11.6, (Math.atan(0.5) * 180) / Math.PI]) {
      const crossing = { ...display, siteHazard, reading: { ...reading, tilt } }
      expect(lowRateCue(crossing)).toBe('Zero rates once clear')
      expect(lowFuelCue(crossing, flight)).toBe('Low fuel · Zero rates once clear')
      const near = { ...crossing, reading: { ...reading, tilt, gap: 5.1 } }
      expect(lowRateCue(near)).toBe('Zero rates once clear')
      expect(lowFuelCue(near, flight)).toBe('Low fuel · Zero rates once clear')
      for (const change of [
        { siteHazard: '' },
        { reading: { ...reading, tilt, gap: 5 } },
        { reading: { ...reading, tilt, gap: 40.01 } },
        { vertical: -0.5 },
        { east: 0 },
      ]) {
        const outside = { ...crossing, ...change }
        expect(lowRateCue(outside)).toBe('')
        expect(lowFuelCue(outside, flight)).not.toContain('once clear')
      }
    }
  }
})

it('withholds the crossing cue when an 8 m sidestep is unsafe or unpowered', async () => {
  const { rate, step, play } = await approach('moon', 60)
  rate(0, 1)
  const display = step()
  const { flight } = play.present(1, 0)
  const reading = { ...display.reading, gap: 8, vertical: 0, north: 0, east: 1.1, tilt: 9 }
  const moving = { ...display, reading, siteHazard: 'Uneven ground' }
  expect(lowRateCue(moving)).toBe('Zero rates once clear')
  for (const change of [
    { north: 0.1 },
    { reading: { ...reading, east: 1.11 } },
    { reading: { ...reading, tilt: 27 } },
    { reading: { ...reading, tilt: 26 }, hover: 0.95 },
    { phase: 'contact' },
    { settling: true },
    { canFly: false },
    { throttle: 0 },
    { fuel: 0 },
  ] as const) {
    const unsafe = { ...moving, ...change }
    expect(lowRateCue(unsafe)).toBe('')
    expect(lowFuelCue(unsafe, flight)).toBe('Low fuel · Zero rates to stop')
  }
  for (const change of [
    { hover: 1 },
    { reading: { ...reading, eligible: false } },
    { reading: { ...reading, vertical: -0.5 } },
    { vertical: -0.5 },
  ]) {
    const unsafe = { ...moving, ...change }
    expect(lowRateCue(unsafe)).toBe('')
    expect(lowFuelCue(unsafe, flight)).toBe('Low fuel · Uneven ground')
  }
})

it('keeps the hazard without directing a turn into the gear handover', async () => {
  const { rate, step, play } = await approach('moon', 60)
  rate(0)
  const display = step()
  const session = play.present(1, 0)
  const reading = { ...display.reading, gap: 3.4, hazard: 'Uneven ground' }
  const rough = { ...display, reading }
  const flight = {
    ...session.flight,
    ship: { ...session.flight.ship, deltaV: 27 * reading.gravity },
  }
  for (const view of [
    { ...rough, vertical: -0.5 },
    { ...rough, throttle: 0 },
    { ...rough, reading: { ...reading, gap: 3 } },
    { ...rough, reading: { ...reading, gap: 3.1, vertical: -0.2 } },
    // After Zero rates, a 0.45 m/s fall still needs about 0.3 m to stop.
    { ...rough, reading: { ...reading, gap: 3.25, vertical: -0.45 } },
  ]) {
    expect(lowRateCue(view)).toBe('')
    expect(panelDescentAdvice(view, { ...session, flight })).toBe(fuelAdvice)
    expect(lowFuelCue(view, flight)).toBe('Low fuel · Uneven ground')
  }
  expect(lowRateCue({ ...rough, phase: 'contact' })).toBe('')
  expect(lowRateCue({ ...rough, siteHazard: 'Slope too steep' })).toBe('')
  expect(lowFuelCue({ ...rough, phase: 'contact' }, flight)).toBe('Low fuel · Uneven ground')
  expect(lowFuelCue({ ...rough, siteHazard: 'Slope too steep' }, flight)).toBe(
    'Low fuel · Slope too steep',
  )
})

it('keeps a low sidestep within the slow Rate and clearance limits', async () => {
  const { rate, step, play } = await approach('moon', 40)
  rate(0)
  const display = step()
  const { flight } = play.present(1, 0)
  const reading = { ...display.reading, gap: 4, hazard: 'Uneven ground' }
  const hover = { ...display, reading }
  const moving = { ...hover, north: -1 }
  expect(lowRateCue(moving)).toBe('Zero rates once clear')
  expect(lowRateCue({ ...moving, east: 1 })).toBe('')
  expect(lowFuelCue(moving, flight)).toContain('Zero rates once clear')
  expect(lowFuelCue(moving, flight, true, true)).toContain('Back to Modes')
  expect(lowFuelCue({ ...moving, east: 1 }, flight)).toContain('Zero rates to stop')
  for (const change of [{ gap: 3 }, { tilt: 10 }, { north: 1.2 }, { hazard: 'Slope too steep' }]) {
    const ground = { ...reading, ...change }
    expect(lowRateCue({ ...moving, reading: ground })).toBe('')
    expect(lowFuelCue({ ...moving, reading: ground }, flight)).toContain('Zero rates to stop')
    expect(lowFuelCue({ ...hover, reading: ground }, flight)).toBe('Low fuel · ' + ground.hazard)
  }
  // Enough to settle 4 m but short of the time for two controls.
  const short = { ...flight, ship: { ...flight.ship, deltaV: 12 * reading.gravity } }
  expect(lowFuelCue(hover, short)).toBe('Low fuel · Uneven ground')
  expect(lowFuelCue(moving, short)).toContain('Zero rates once clear')
  // With less than three seconds to spare, wait for a clear footprint,
  // then use Settle itself to brake a slow traverse.
  const last = { ...flight, ship: { ...flight.ship, deltaV: 9 * reading.gravity } }
  const clear = { ...moving, reading: { ...reading, hazard: '', north: -1 } }
  expect(lowFuelCue(moving, last)).toBe('Low fuel · Move until clear')
  expect(lowFuelCue(clear, last)).toContain('Settle −0.5 now')
  expect(lowFuelCue({ ...clear, phase: 'contact' }, last)).toContain('Zero rates to stop')
  expect(lowFuelCue({ ...clear, east: 1 }, last)).toContain('Zero rates to stop')
  for (const change of [{ gap: 3.4 }, { tilt: 10 }, { north: -1.2 }]) {
    expect(lowFuelCue({ ...clear, reading: { ...clear.reading, ...change } }, last)).toContain(
      'Zero rates to stop',
    )
  }
})
