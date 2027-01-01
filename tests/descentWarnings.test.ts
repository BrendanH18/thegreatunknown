import { afterEach, expect, it, vi } from 'vitest'
import type { Ship } from '../src/core/contracts'
import { arrivalTime, arrive, circularStart } from '../src/flight/arrival'
import { nearSurfaceStart } from '../src/flight/landingStart'
import { flightWarning } from '../src/game/guide'
import { planMeeting } from '../src/physics/meeting'
import { makePort } from '../src/physics/ports'
import { createFlightAlert } from '../src/ui'
import { solarSystem } from '../src/universe'
import { cockpit } from './autopilot/flight'
import { openJourney } from './fixtures/journey'

const system = solarSystem()
const earth = system.bodies.find((b) => b.id === 'earth')!
const moon = system.bodies.find((b) => b.id === 'moon')!
const dt = 1 / 60
const cleanup: (() => void)[] = []
afterEach(() => {
  for (const close of cleanup.splice(0)) close()
  vi.unstubAllGlobals()
})

it.each([
  { body: earth, target: 'earth', fuel: 18000, tow: true, react: 2 },
  // The game itself suggests this target after the first survey.
  { body: earth, target: 'moon', fuel: 18000, tow: true, react: 1 },
  { body: moon, target: 'moon', fuel: 4178, tow: false, react: 2 },
  { body: moon, target: 'moon', fuel: 1600, tow: true, react: 2 },
])(
  'gives a manual pilot at $body.name for $target with $fuel kg time to cut thrust and get a station quote',
  ({ body, target, fuel, tow, react }) => {
    const start =
      body === earth
        ? arrive(body, false)
        : { ship: circularStart(body, arrivalTime, 108_000, 0, 0, 90), time: arrivalTime }
    start.ship.fuel = fuel
    const { t, play, ship, close } = openJourney(system, 1, 'sol', start)
    cleanup.push(close)
    const alert = createFlightAlert()
    play.dispatch({ type: 'target', id: target })
    play.dispatch({ type: 'hold', hold: 'prograde' })
    for (let i = 0; i < 16 / dt; i++) play.step(dt)
    play.dispatch({ type: 'control', axis: 'throttle', value: 1 })
    let warned = 0
    for (let i = 1; i <= 250 / dt; i++) {
      play.step(dt)
      const hud = alert(play.present(1, dt), false, null)
      const f = t.current()
      if (f.orbit.apoapsis === null || f.orbit.apoapsis >= f.primary.soi) break
      if (!warned && hud.warning === `Leaving ${body.name} · Cut engine`) {
        // A routine orbit raise (including the lesson's first 10 m/s) is safe.
        expect(i * dt).toBeGreaterThan(body === earth ? 200 : 10)
        expect(hud.message).toBe('')
        expect(hud.critical).toBe(true)
        // A path that only just reaches the Moon is still the pilot's business.
        if (target !== body.id) expect(f.orbit.apoapsis).toBeGreaterThan(420e6)
        warned = i
      }
      if (warned && i === warned + react / dt) {
        play.dispatch({ type: 'control', axis: 'throttle', value: 0 })
        play.step(dt)
        expect(alert(play.present(1, dt), false, null).warning).toBeUndefined()
        const port = makePort(system, body.id)!
        const quote = planMeeting(system, port, ship, t.current().time, 0)
        if (!quote.ok) throw Error(quote.message)
        expect(!!quote.trip.tow).toBe(tow)
        return
      }
    }
    throw Error('Left tow range without time to react')
  },
  30_000,
)

it('warns until the engine stops, not only until the tow is lost', () => {
  const { t, play, close } = openJourney(system, 1, 'sol', arrive(earth, false))
  cleanup.push(close)
  const alert = createFlightAlert()
  const read = (deck = false) => alert(play.present(1, dt), deck, null).warning
  const thrust = (value: number) => {
    play.dispatch({ type: 'control', axis: 'throttle', value })
    play.step(dt)
  }
  const leaving = 'Leaving Earth · Cut engine'
  play.dispatch({ type: 'target', id: 'moon' })
  play.dispatch({ type: 'hold', hold: 'prograde' })
  for (let i = 0; i < 16 / dt; i++) play.step(dt)
  thrust(1)
  for (let i = 0; i < 250 / dt && read() !== leaving; i++) play.step(dt)
  for (let i = 0; i < 20 / dt; i++) {
    play.step(dt)
    expect(read()).toBe(leaving)
  }
  expect(t.current().orbit.apoapsis).toBeNull()
  // The landing deck has its own warnings.
  expect(read(true)).toBeUndefined()
  expect(read()).toBe(leaving)
  // A pause cuts the engine, and the flight goes on before the next press.
  play.dispatch({ type: 'pause' })
  expect(read()).toBeUndefined()
  play.dispatch({ type: 'pause' })
  play.step(dt)
  expect(read()).toBeUndefined()
  thrust(1)
  expect(read()).toBe(leaving)
  thrust(0)
  expect(read()).toBeUndefined()
}, 30_000)

it('raises no false impact alarm on the Autopilot trip to the Moon', () => {
  const c = cockpit()
  const alert = createFlightAlert()
  c.engage({ program: 'transfer', targetId: 'moon' })
  let falling = 0
  for (let i = 0; i < 90_000 && c.display().engaged; i++) {
    if (i % 60 === 0) c.dispatch({ type: 'warp', factor: 100_000 })
    c.step()
    const session = c.play.read()
    if (!c.display().engaged) break
    // Close to the Moon the orbit around Earth alone would hit the ground.
    if (flightWarning(session.flight)?.startsWith('Impact risk')) falling++
    expect(alert(session, false, null).warning).toBeUndefined()
  }
  expect(falling).toBeGreaterThan(0)
  expect(c.last()).toMatch(/^In orbit .* at Moon$/)
}, 60_000)

it('keeps low and empty fuel ahead of Scan Earth through a burn and release', () => {
  const start = arrive(earth, false)
  start.ship.fuel = 55
  const { play, close } = openJourney(system, 1, 'sol', start)
  cleanup.push(close)
  const alert = createFlightAlert()
  const read = () => alert(play.present(1, dt), false, null)
  play.dispatch({ type: 'control', axis: 'throttle', value: 1 })
  play.step(dt)
  expect(read().warning).toContain('Low fuel')
  for (let i = 0; i < 2 / dt; i++) play.step(dt)
  expect(read().warning).toContain('Fuel empty')
  play.dispatch({ type: 'control', axis: 'throttle', value: 0 })
  play.step(dt)
  expect(read().warning).toBe('Fuel empty · Flights → Space stations')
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

it('explains a refused heading hold while hovering on low fuel', async () => {
  const { play, ship, tick } = await nearMoon(0)
  ship.fuel = 1500
  tick()
  play.dispatch({ type: 'hold', hold: 'prograde' })
  expect(tick().message).toContain('Heading holds off')
})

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
