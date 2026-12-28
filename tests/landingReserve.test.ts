import { afterEach, expect, it, onTestFinished, vi } from 'vitest'
import { nearSurfaceStart } from '../src/flight/landingStart'
import { practiceGap } from '../src/flight/practiceWorlds'
import { flightWarning } from '../src/game/guide'
import { landingRuntime } from '../src/physics/landingContact'
import { add, unit } from '../src/physics/vectors'
import { canBrake, canTryApproach, fuelAdvice, panelDescentAdvice } from '../src/ui/landingRisk'
import { solarSystem } from '../src/universe'
import { openJourney } from './fixtures/journey'

const system = solarSystem()
afterEach(() => {
  vi.unstubAllGlobals()
})

async function flight(bodyId: string, gap: number, fuel: number, vertical: number) {
  const start = await nearSurfaceStart(
    system,
    1,
    { bodyId, site: null },
    undefined,
    new AbortController().signal,
  )
  const { position } = start.ship
  start.ship.position = add(position, unit(position), gap - practiceGap)
  start.ship.fuel = fuel
  const { t, ship, play, close } = openJourney(system, 1, 'sandbox', start)
  onTestFinished(close)
  const deck = t.landing!
  function rate(speed: number) {
    deck.command({ type: 'rate', vertical: speed, east: 0, north: 0 })
  }
  rate(vertical)
  function step(seconds = 0.5) {
    for (let i = 0; i < 60 * seconds; i++) play.step(1 / 60)
    return deck.view()!
  }
  function trim(mode: 'level' | 'manual') {
    const { hover } = step(3)
    deck.command({ type: 'mode', mode })
    expect(deck.view()).toMatchObject({ mode, throttle: hover })
  }
  const session = () => play.present(1, 0)
  const advice = () => panelDescentAdvice(deck.view()!, session())
  const suggestsApproach = () => canTryApproach(session().flight, deck.view()!)
  function pausedRisk() {
    play.pause(true)
    const { flight } = session()
    const risk = !canBrake(flight, deck.view(), 'local') && !!flightWarning(flight, 'unpowered')
    play.pause(false)
    return risk
  }
  return { deck, ship, step, rate, trim, advice, pausedRisk, suggestsApproach }
}

it.each([
  ['rate', 'moon', 3500, 300, 0],
  ['rate', 'moon', 3500, 600, -10],
  ['rate', 'moon', 1500, 500, -3],
  ['rate', 'mercury', 3500, 700, -10],
  ['manual', 'moon', 3500, 300, 0],
  ['level', 'moon', 1000, 200, 0],
  ['level', 'mercury', 3500, 500, 0],
  ['paused', 'moon', 3500, 300, 0],
] as const)(
  'can land after the first %s caution on %s at %i m, %i kg, starting in Rate %i',
  async (mode, body, gap, fuel, vertical) => {
    const { deck, ship, step, rate, trim, advice, pausedRisk, suggestsApproach } = await flight(
      body,
      gap,
      fuel,
      vertical,
    )
    if (mode === 'manual' || mode === 'level') trim(mode)
    const warned = mode === 'paused' ? pausedRisk : () => advice() === fuelAdvice
    // Read twice a second while the real pilot flies at 60 Hz.
    let display = step()
    let caution = warned()
    for (let s = 0.5; s < 350 && ship.fuel > 0 && !caution; s += 0.5) {
      display = step()
      caution = warned()
    }
    const alert = `${ship.fuel.toFixed(1)} kg at ${display.reading.gap.toFixed(1)} m`
    expect(caution, alert).toBe(true)
    expect(display.active).toBe(true)
    expect(display.mode).toBe(mode === 'paused' ? 'rate' : mode)
    expect(display.reading.gap).toBeGreaterThan(40)
    expect(advice(), alert).toBe(fuelAdvice)
    expect(suggestsApproach(), alert).toBe(true)

    // Allow three seconds to react, then hold Approach down to its 8 m hover.
    step(3)
    deck.command({ type: 'mode', mode: 'approach' })
    display = step()
    expect(display.mode, alert).toBe('approach')
    for (let s = 0.5; s < 150 && ship.fuel > 0; s += 0.5) {
      const { gap, vertical } = display.reading
      if (Math.abs(gap - 8) < 0.15 && Math.abs(vertical) < 0.08) break
      display = step()
    }
    expect(ship.fuel, alert).toBeGreaterThan(0)
    expect(display.reading.gap, alert).toBeCloseTo(8, 0)
    expect(Math.abs(display.reading.vertical), alert).toBeLessThan(0.08)
    expect(display.siteHazard, alert).toBe('')

    // Settle from hover. Gear preparation suspends the simulation clock.
    await landingRuntime()
    rate(-0.5)
    for (let s = 0; s < 30 && !ship.landed; s += 0.5) {
      display = step()
      if (display.phase === 'preparing') await new Promise<void>((resolve) => setImmediate(resolve))
    }
    expect(display.phase, alert).toBe('supported')
    expect(ship.integrity).toBe(1)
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
