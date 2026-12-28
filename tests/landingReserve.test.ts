import { afterEach, expect, it, onTestFinished, vi } from 'vitest'
import { nearSurfaceStart } from '../src/flight/landingStart'
import { practiceGap } from '../src/flight/practiceWorlds'
import { add, unit } from '../src/physics/vectors'
import { fuelAdvice, panelDescentAdvice } from '../src/ui/landingRisk'
import { solarSystem } from '../src/universe'
import { openJourney } from './fixtures/journey'

const system = solarSystem()
const hz = 60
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
  Object.assign(position, add(position, unit(position), gap - practiceGap))
  start.ship.fuel = fuel
  const { t, ship, play, close } = openJourney(system, 1, 'sandbox', start)
  onTestFinished(close)
  const deck = t.landing!
  function rate(speed: number) {
    deck.command({ type: 'rate', vertical: speed, east: 0, north: 0 })
  }
  rate(vertical)
  function step() {
    for (let i = 0; i < hz / 2; i++) play.step(1 / hz)
    return deck.view()!
  }
  function advice() {
    const session = play.present(1, 0)
    return panelDescentAdvice(deck.view()!, session)
  }
  return { deck, ship, step, rate, advice }
}

it.each([
  ['moon', 3500, 300, 0],
  ['moon', 3500, 600, -10],
  ['moon', 1500, 500, -3],
  ['mercury', 3500, 700, -10],
] as const)(
  'leaves time to land after the first fuel caution on %s at %i m, %i kg, Rate %i',
  async (body, gap, fuel, vertical) => {
    const { deck, ship, step, rate, advice } = await flight(body, gap, fuel, vertical)
    let display = step()
    for (let i = 0; i < 700 && ship.fuel > 0 && advice() !== fuelAdvice; i++) display = step()
    expect(advice()).toBe(fuelAdvice)
    expect(display.reading.gap).toBeGreaterThan(40)
    const alert = `Warned with ${ship.fuel.toFixed(1)} kg at ${display.reading.gap.toFixed(1)} m`
    // Let the pilot read the warning and change modes.
    for (let i = 0; i < 6; i++) step()
    deck.command({ type: 'mode', mode: 'approach' })
    display = step()
    expect(display.mode, alert).toBe('approach')
    for (let i = 0; i < 300 && ship.fuel > 0; i++) {
      const { gap, vertical } = display.reading
      if (Math.abs(gap - 8) < 0.15 && Math.abs(vertical) < 0.08) break
      display = step()
    }
    expect(ship.fuel, alert).toBeGreaterThan(0)
    expect(display.reading.gap, alert).toBeCloseTo(8, 0)
    rate(-0.5)
    for (let i = 0; i < 60 && !ship.landed; i++) {
      display = step()
      if (display.phase === 'preparing') await new Promise((resolve) => setTimeout(resolve, 5))
    }
    expect(display.phase, alert).toBe('supported')
    expect(ship.integrity).toBe(1)
  },
)
