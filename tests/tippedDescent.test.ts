import { afterEach, expect, it, onTestFinished, vi } from 'vitest'
import { nearSurfaceStart } from '../src/flight/landingStart'
import { brakeAdvice, panelDescentAdvice, turnAdvice } from '../src/ui/landingRisk'
import { solarSystem } from '../src/universe'
import { openJourney } from './fixtures/journey'

const dt = 1 / 60
afterEach(() => vi.unstubAllGlobals())

/** Pitch by hand from the 25 m hover. Choose Rate after a delay, or as soon
 * as the deck asks for it. */
async function tip(
  wait: number | 'cue',
  mode: 'rate' | 'approach' = 'rate',
  { bodyId = 'moon', before = 2, push = 1.75, after = 0 } = {},
) {
  const system = solarSystem()
  const start = await nearSurfaceStart(
    system,
    1,
    { bodyId, site: { latitude: 15, longitude: 112 } },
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
  step(before)
  pitch = 1
  step(push)
  pitch = 0
  if (wait === 'cue') {
    for (let i = 0; i < 10 / dt; i++) {
      step(dt)
      if (panelDescentAdvice(deck.view()!, play.present(1, dt)) === brakeAdvice) break
    }
    step(after)
  } else step(wait)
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

it.each(['rate', 'approach'] as const)(
  'warns about %s chosen at the first cue while the ship still tips away',
  async (mode) => {
    const { end, seen } = await tip('cue', mode)
    expect(end).not.toBe('')
    expect(seen[0]!.gap).toBeGreaterThan(23)
    // Well before the ground, and never a target speed after that.
    const first = seen.findIndex(({ advice }) => advice.startsWith('Impact risk'))
    expect(first).toBeGreaterThanOrEqual(0)
    expect((seen.length - first) * dt).toBeGreaterThan(3)
    for (const { advice, gap } of seen.slice(first))
      if (gap > 1) expect(advice).toMatch(/^Impact risk/)
  },
)

it('tells falls that end in a crash from those that Rate can still arrest', async () => {
  for (let wait = 0; wait <= 1.5; wait += 0.1) {
    const { end, seen } = await tip(wait)
    const warned = seen.some(({ advice }) => advice === turnAdvice)
    // It crashes from 1.4 s on: at 1.4 s it stops 0.9 m up and drifts off.
    const fell = wait > 1.35
    expect(warned, `${wait.toFixed(1)} s · ${end || 'recovered'}`).toBe(fell)
  }
}, 30_000)

it.each([
  ['rate', 180, 28],
  ['approach', 180, 28],
  ['rate', 160, 10],
  ['approach', 160, 10],
] as const)(
  'stays quiet when %s turns a ship pitched for %i ticks on through upside down',
  async (mode, push, after) => {
    const { end, seen } = await tip('cue', mode, {
      bodyId: 'rhea',
      before: 30 * dt,
      push: push * dt,
      after: after * dt,
    })
    expect(end).toBe('')
    expect(Math.min(...seen.map(({ gap }) => gap))).toBeGreaterThan(4)
    expect(seen.filter(({ advice }) => advice === turnAdvice).length).toBe(0)
  },
)
