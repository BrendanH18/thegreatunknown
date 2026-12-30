import { afterEach, expect, it, vi } from 'vitest'
import type { Ship } from '../src/core/contracts'
import { arrivalTime, circularStart } from '../src/flight/arrival'
import { nearSurfaceStart } from '../src/flight/landingStart'
import { createFlightAlert } from '../src/ui'
import { solarSystem } from '../src/universe'
import { openJourney } from './fixtures/journey'

const system = solarSystem()
const moon = system.bodies.find((b) => b.id === 'moon')!
const dt = 1 / 60
const cleanup: (() => void)[] = []
afterEach(() => {
  for (const close of cleanup.splice(0)) close()
  vi.unstubAllGlobals()
})

function fly(start: { ship: Ship; time: number }) {
  const { t, play, ship, close } = openJourney(system, 1, 'sandbox', start)
  cleanup.push(close)
  const deck = t.landing!
  const alert = createFlightAlert()
  function tick() {
    play.step(dt)
    const session = play.present(1, dt)
    return alert(session, deck.active, deck.active ? null : deck.instruments())
  }
  for (let i = 0; i < 5; i++) tick()
  return { t, play, ship, deck, tick }
}

function fromOrbit(panel: boolean) {
  const run = fly({ ship: circularStart(moon, arrivalTime, 30_000, 0, 0, 90), time: arrivalTime })
  if (panel) run.play.dispatch({ type: 'engage', request: { program: 'descend', clearance: 250 } })
  else run.deck.command({ type: 'mode', mode: 'approach' })
  run.deck.command({ type: 'close' })
  expect(run.t.autopilot?.engaged).toBe(true)
  return run
}

it.each(['Approach', 'Descend'])(
  '%s can coast and brake sideways into a lunar hover with the deck closed',
  (action) => {
    const panel = action === 'Descend'
    const { t, ship, deck, tick, play } = fromOrbit(panel)
    let coast = 0
    let burn = 0
    let hover = false
    let warnings = 0
    for (let i = 0; i < 360 / dt && !t.endCause; i++) {
      const hud = tick()
      const auto = t.autopilot!.display
      if (deck.active) throw Error('The deck reopened during descent')
      if (hud.critical || (!hud.message && hud.warning?.match(/^(Impact|Terrain)/))) warnings++
      const ground = deck.instruments()?.reading
      if (auto.engaged && (ground?.gap ?? auto.steering?.clearance ?? Infinity) < 5000) {
        if (hud.throttle === 0) coast++
        if (hud.throttle > 0) burn++
      }
      if (
        panel
          ? auto.steering?.phase.startsWith('Hover')
          : !auto.engaged && ground && ground.gap < 12 && Math.abs(ground.vertical) < 0.1
      ) {
        hover = true
        break
      }
    }
    expect(t.endCause).toBe('')
    expect(hover).toBe(true)
    expect(coast * dt).toBeGreaterThan(10)
    expect(burn * dt).toBeGreaterThan(120)
    expect(warnings).toBe(0)
    expect(ship.integrity).toBe(1)
    play.dispatch({ type: 'disengage' })
    for (let i = 0; i < 12 / dt && !t.endCause; i++) {
      const hud = tick()
      if (hud.critical && !hud.message && hud.warning?.startsWith('Impact risk')) return
    }
    throw Error('No impact warning after releasing hover')
  },
  30_000,
)

function braking() {
  const run = fromOrbit(false)
  const { t, deck, tick } = run
  for (let i = 0; i < 300 / dt && deck.instruments()!.reading.gap > 500; i++) tick()
  expect(t.autopilot?.display.phase).toBe('steering')
  expect(deck.instruments()!.reading.gap).toBeLessThanOrEqual(500)
  return run
}

it('restores the warning when a pilot cancels Approach during sideways braking', () => {
  const { t, play, deck, tick } = braking()
  expect(tick().critical).toBe(false)
  play.dispatch({ type: 'disengage' })
  expect(t.autopilot?.engaged).toBe(false)
  expect(deck.instruments()).toBeNull()
  for (let i = 0; i < 12 / dt; i++) {
    const hud = tick()
    if (hud.critical && !hud.message && hud.warning === 'Impact risk · Thrust off') return
  }
  throw Error('No thrust warning during the fall')
}, 30_000)

it('warns when the ship cannot brake in time and after the orbital controller runs dry', () => {
  const { t, ship, deck, tick } = braking()
  const { up } = deck.instruments()!.reading
  // Disturb the real flight while the computer is still steering.
  for (const axis of ['x', 'y', 'z'] as const) ship.velocity[axis] -= 150 * up[axis]
  expect(tick()).toMatchObject({
    critical: true,
    message: '',
    warning: expect.stringMatching(/^Impact risk/),
  })
  expect(t.autopilot?.engaged).toBe(true)
  ship.fuel = 0
  expect(tick()).toMatchObject({ critical: true, message: '', warning: 'Impact risk · Thrust off' })
  expect(t.autopilot?.engaged).toBe(false)
  expect(tick()).toMatchObject({ critical: true, message: '', warning: 'Impact risk · Thrust off' })
  expect(deck.instruments()).toBeNull()
}, 30_000)

async function nearMoon(vertical: number) {
  const start = await nearSurfaceStart(
    system,
    1,
    { bodyId: 'moon', site: null },
    undefined,
    new AbortController().signal,
  )
  const run = fly(start)
  run.deck.command({ type: 'rate', vertical, east: 0, north: 0 })
  run.deck.command({ type: 'close' })
  return run
}

it.each([-0.7, -0.8, -2, -3])(
  'warns about the requested Rate of %s m/s, even while coasting',
  async (vertical) => {
    const { tick, deck } = await nearMoon(vertical)
    for (let i = 0; i < 3 / dt; i++) {
      const hud = tick()
      if (vertical < -0.7)
        expect(hud).toMatchObject({
          critical: true,
          message: '',
          warning: 'Slow descent to 0.5 m/s',
        })
      else expect(hud.critical).toBe(false)
    }
    deck.command({ type: 'cut' })
    expect(tick()).toMatchObject({ critical: true, warning: 'Impact risk · Thrust off' })
  },
)

it('keeps a Cut above the pads distinct from a Cut while the gear settles', async () => {
  const { t, tick, ship, deck } = await nearMoon(-0.5)
  for (let i = 0; i < 65 / dt && !deck.view()?.settling; i++) {
    tick()
    if (t.stats().accepted === 0 && deck.local)
      await new Promise((resolve) => setTimeout(resolve, 2))
  }
  expect(deck.view()?.settling).toBe(true)
  const { fuel } = ship
  deck.command({ type: 'cut' })
  expect(deck.assisted).toBe(false)
  let settling = 0
  for (let i = 0; i < 10 / dt && !ship.landed; i++) {
    const hud = tick()
    if (!ship.landed) {
      settling++
      expect(hud).toMatchObject({
        critical: false,
        warning: undefined,
        throttle: 0,
        message: 'Gear settling',
      })
    }
  }
  expect(settling * dt).toBeGreaterThan(1)
  expect(ship.landed).toBe(true)
  expect(ship.fuel).toBe(fuel)
})
