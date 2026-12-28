import { afterEach, expect, it, vi } from 'vitest'
import { arrivalTime, circularStart } from '../src/flight/arrival'
import { inner, norm } from '../src/physics/vectors'
import { createFlightAlert } from '../src/ui'
import { panelDescentAdvice } from '../src/ui/landingRisk'
import { solarSystem } from '../src/universe'
import { openJourney } from './fixtures/journey'

const system = solarSystem()
const hz = 60
const brake = 'Fast descent · Rate to brake'
afterEach(() => vi.unstubAllGlobals())

function orbit(id: string, height: number) {
  const body = system.bodies.find((b) => b.id === id)!
  const ship = circularStart(body, arrivalTime, height, 0, 0, 90)
  const { t, play, close } = openJourney(system, 1, 'sandbox', { ship, time: arrivalTime })
  const deck = t.landing!
  function tick() {
    play.step(1 / hz)
    return play.present(1, 1 / hz)
  }
  return { ship, t, play, deck, tick, close }
}

it.each([
  ['mars', 60_000, 'after deorbit'],
  ['mars', 104_000, 'on warning'],
  ['moon', 60_000, 'after deorbit'],
  ['moon', 100_000, 'on warning'],
] as const)(
  'Rate arrests a fall from %s at %i m with landing controls opened %s',
  (id, height, when) => {
    const { ship, t, play, deck, tick, close } = orbit(id, height)
    const hud = createFlightAlert()
    const throttle = (value: number) => play.dispatch({ type: 'control', axis: 'throttle', value })
    try {
      play.dispatch({ type: 'hold', hold: 'retrograde' })
      for (let i = 0; i < 30 * hz; i++) tick()
      throttle(1)
      // Burn down to roughly the surface rotation speed and release thrust.
      const limit = id === 'mars' ? 230 : 30
      for (let i = 0; i < 300 * hz; i++) {
        tick()
        const down = -inner(ship.position, ship.velocity) / norm(ship.position)
        if (inner(ship.velocity, ship.velocity) - down * down < limit ** 2) break
      }
      throttle(0)
      if (id === 'moon') deck.command({ type: 'mode', mode: 'level' })
      if (when === 'after deorbit') deck.command({ type: 'toggle' })
      expect(deck.active).toBe(when === 'after deorbit')
      let warned = false
      for (let i = 0; i < 500 * hz && !t.endCause; i++) {
        const session = tick()
        if (!deck.active) {
          const alert = hud(session, false, deck.instruments())
          if (!alert.critical || alert.message) continue
          expect(alert.warning).toMatch(/^Impact risk/)
          deck.command({ type: 'toggle' })
          const advice = panelDescentAdvice(deck.view()!, session)
          // The lunar forecast precedes the actual braking window.
          if (id === 'moon') expect(advice).toMatch(/^Impact risk/)
          else expect(advice).toBe(brake)
        }
        const display = deck.view()!
        if (panelDescentAdvice(display, session) !== brake) continue
        expect(display.reading.gap).toBeGreaterThan(5000)
        expect(display.reading.vertical).toBeLessThan(-200)
        expect(display.mode).toBe(id === 'mars' ? 'manual' : 'level')
        expect(display.throttle).toBe(0)
        warned = true
        break
      }
      expect(warned).toBe(true)
      for (let i = 0; i < 3 * hz; i++) {
        const session = tick()
        expect(panelDescentAdvice(deck.view()!, session)).toBe(brake)
      }
      deck.command({ type: 'mode', mode: 'rate' })
      for (let i = 0; i < 60 * hz && !t.endCause; i++) {
        const session = tick()
        const display = deck.view()!
        if (display.reading.vertical > -1) {
          expect(display.reading.gap).toBeGreaterThan(1000)
          expect(display.mode).toBe('rate')
          expect(panelDescentAdvice(display, session)).toBe('')
          expect(t.endCause).toBe('')
          return
        }
      }
      throw Error(t.endCause || 'Rate did not arrest the fall')
    } finally {
      close()
    }
  },
  30_000,
)

it.each(['Approach', 'Descend'])(
  'an open deck stays quiet on a healthy lunar %s through hover',
  (program) => {
    const { t, play, deck, tick, close } = orbit('moon', 30_000)
    try {
      for (let i = 0; i < 5; i++) tick()
      if (program === 'Approach') deck.command({ type: 'mode', mode: 'approach' })
      else play.dispatch({ type: 'engage', request: { program: 'descend', clearance: 250 } })
      expect(t.autopilot?.engaged).toBe(true)
      deck.command({ type: 'toggle' })
      let braking = 0
      for (let i = 0; i < 360 * hz && !t.endCause; i++) {
        const session = tick()
        const display = deck.view()!
        const advice = panelDescentAdvice(display, session)
        if (advice) throw Error(advice + ' at ' + display.reading.gap + ' m')
        const auto = session.autopilot!
        if (auto.engaged && display.reading.gap < 5000 && display.throttle > 0) braking++
        if (
          program === 'Descend'
            ? auto.steering?.phase.startsWith('Hover')
            : !auto.engaged && display.reading.gap < 12 && Math.abs(display.reading.vertical) < 0.1
        ) {
          expect(braking).toBeGreaterThan(120 * hz)
          expect(display.active).toBe(true)
          expect(t.endCause).toBe('')
          return
        }
      }
      throw Error(t.endCause || 'No hover reached')
    } finally {
      close()
    }
  },
  30_000,
)
