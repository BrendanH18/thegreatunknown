import { afterEach, expect, it, onTestFinished, vi } from 'vitest'
import { nearSurfaceStart } from '../src/flight/landingStart'
import { panelDescentAdvice, turnAdvice } from '../src/ui/landingRisk'
import { solarSystem } from '../src/universe'
import { openJourney } from './fixtures/journey'

const dt = 1 / 60
afterEach(() => vi.unstubAllGlobals())

/** Pitch by hand from the 25 m hover, then choose Rate after a delay. */
async function tip(wait: number, mode: 'rate' | 'approach' = 'rate') {
  const system = solarSystem()
  const start = await nearSurfaceStart(
    system,
    1,
    { bodyId: 'moon', site: { latitude: 15, longitude: 112 } },
    undefined,
    new AbortController().signal,
  )
  const { t, play, controls, close } = openJourney(system, 1, 'sandbox', start)
  onTestFinished(close)
  const deck = t.landing!
  let pitch = 0
  controls.read.mockImplementation((out: { pitch: number }) => {
    out.pitch = pitch
  })
  const step = (seconds: number) => {
    for (let i = 0; i < seconds / dt; i++) play.step(dt)
  }
  step(2)
  pitch = 1
  step(1.75)
  pitch = 0
  step(wait)
  if (mode === 'rate') deck.command({ type: 'rate', vertical: 0, east: 0, north: 0 })
  else deck.command({ type: 'mode', mode })
  const seen: { advice: string; gap: number; off: boolean }[] = []
  for (let i = 0; i < 20 / dt && !t.endCause; i++) {
    play.step(dt)
    if (t.endCause) break
    const session = play.present(1, dt)
    const display = deck.view()!
    seen.push({
      advice: panelDescentAdvice(display, session),
      gap: display.reading.gap,
      off: display.message.startsWith('Turning upright'),
    })
  }
  return { end: t.endCause, seen }
}

it.each([3, 4, 5])(
  'warns that a ship tipped for another %s s cannot stop while it turns upright',
  async (wait) => {
    const { end, seen } = await tip(wait)
    expect(end).not.toBe('')
    const turning = seen.filter(({ off }) => off)
    expect(turning.length).toBeGreaterThan(30)
    // Never a target speed that the ship cannot reach.
    expect(turning.at(-1)!.advice).toBe(turnAdvice)
    const first = turning.findIndex(({ advice }) => advice === turnAdvice)
    expect(turning.slice(first).every(({ advice }) => advice === turnAdvice)).toBe(true)
  },
)

it('stays quiet when an early Rate can still arrest the fall', async () => {
  const { end, seen } = await tip(0.27)
  expect(end).toBe('')
  expect(seen.some(({ off }) => off)).toBe(true)
  expect(seen.some(({ advice }) => advice === turnAdvice)).toBe(false)
  expect(Math.min(...seen.map(({ gap }) => gap))).toBeGreaterThan(15)
})
