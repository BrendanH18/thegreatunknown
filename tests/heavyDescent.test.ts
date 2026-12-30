import { afterEach, expect, it, onTestFinished, vi } from 'vitest'
import { arrivalTime, circularStart } from '../src/flight/arrival'
import { nearSurfaceStart } from '../src/flight/landingStart'
import { norm } from '../src/physics/vectors'
import { createFlightAlert } from '../src/ui'
import { panelDescentAdvice } from '../src/ui/landingRisk'
import { openJourney } from './fixtures/journey'
import { openVoyage } from './fixtures/voyage'

const signal = new AbortController().signal
const hz = 60
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

async function world(id: string) {
  const voyage = await openVoyage('unknown', 1, signal)
  onTestFinished(() => voyage.dispose())
  const star = (await voyage.resolve(id.split('/disk/')[0]!))!.star
  const system = voyage.system(star)
  const body = system.bodies.find((candidate) => candidate.id === id)!
  return { system, body }
}

it.each(['gen/1/11,0,1/0/disk/p3', 'gen/1/11,0,2/0/disk/p0', 'gen/1/11,0,2/1/disk/p0'])(
  'keeps the forecast visible in time to raise periapsis over %s with a full tank',
  async (id) => {
    const { system, body } = await world(id)
    const ship = circularStart(body, arrivalTime, 60_000, 0, 0, 90)
    const { play, t, close } = openJourney(system, 1, 'unknown', { ship, time: arrivalTime })
    onTestFinished(close)
    const deck = t.landing!
    const hud = createFlightAlert()
    const throttle = (value: number) => play.dispatch({ type: 'control', axis: 'throttle', value })
    function tick() {
      play.step(1 / hz)
      return play.present(1, 1 / hz)
    }
    play.dispatch({ type: 'hold', hold: 'retrograde' })
    for (let i = 0; i < 20 * hz; i++) tick()
    throttle(1)
    let terrain = false
    for (let i = 0; i < 100 * hz; i++) {
      const session = tick()
      if (session.flight.orbit.periapsis < body.radius - 60_000) break
      if (!terrain && hud(session, false, null).warning?.startsWith('Terrain risk')) {
        deck.command({ type: 'toggle' })
        expect(panelDescentAdvice(deck.view()!, session)).toMatch(/^Terrain risk/)
        terrain = true
      }
    }
    expect(terrain).toBe(true)
    throttle(0)
    const session = tick()
    const display = deck.view()!
    expect(display.active).toBe(true)
    expect(display.hover).toBeGreaterThan(1)
    expect(display.reading.gap).toBeGreaterThan(50_000)
    expect(display.reading.vertical).toBeGreaterThan(-0.7)
    expect(hud(session, false, null).warning).toBe('Impact risk · Check periapsis')
    expect(panelDescentAdvice(display, session)).toBe('Impact risk · Check periapsis')
    // Allow three seconds to respond and ten to turn before applying thrust.
    for (let i = 0; i < 3 * hz; i++) tick()
    play.dispatch({ type: 'hold', hold: 'prograde' })
    for (let i = 0; i < 10 * hz; i++) tick()
    throttle(1)
    for (let i = 0; i < 60 * hz && t.current().orbit.periapsis <= body.radius + 25_000; i++) tick()
    throttle(0)
    const safe = tick()
    expect(safe.flight.orbit.periapsis).toBeGreaterThan(body.radius + 25_000)
    expect(panelDescentAdvice(deck.view()!, safe)).toBe('')
    expect(t.endCause).toBe('')
  },
)

it.each([
  ['level', { type: 'mode', mode: 'rate' }],
  ['level', { type: 'rate', vertical: 0, east: 0, north: 0 }],
  ['manual', { type: 'rate', vertical: 1, east: 2, north: -1 }],
] as const)('keeps %s braking when too heavy for %o', async (mode, request) => {
  const { system, body } = await world('gen/1/11,0,2/0/disk/p1')
  const site = { latitude: 0, longitude: 0 }
  const start = await nearSurfaceStart(system, 1, { bodyId: body.id, site }, undefined, signal)
  // Use the local upright pose, with arrival fuel instead of the lighter practice load.
  const { ship, time } = start
  start.map.dispose()
  ship.fuel = 18_000
  const radius = norm(ship.position)
  for (const axis of ['x', 'y', 'z'] as const) {
    const up = ship.position[axis] / radius
    ship.position[axis] += 3000 * up
    ship.velocity[axis] -= 5 * up
  }
  const { t, play, close } = openJourney(system, 1, 'unknown', { ship, time })
  onTestFinished(close)
  const deck = t.landing!
  function step(seconds: number) {
    for (let i = 0; i < seconds * hz; i++) play.step(1 / hz)
    expect(t.endCause).toBe('')
    return deck.view()!
  }
  deck.command({ type: 'toggle' })
  deck.command({ type: 'mode', mode })
  deck.command({ type: 'throttle', value: 1 })
  const before = step(3)
  expect(before.hover).toBeGreaterThan(1)
  expect(before.reading.vertical).toBeLessThan(-5)
  const hold = ship.hold
  // Keep the refusal timer live while the ship burns off enough mass to retry.
  vi.spyOn(performance, 'now').mockReturnValue(1000)
  deck.command(request)
  expect(ship.hold).toBe(hold)
  expect(t.nav.controls.throttle).toBe(1)
  const refused = step(1)
  expect(refused).toMatchObject({ mode, throttle: 1, refused: true, message: 'Too heavy to hover' })
  expect(panelDescentAdvice(refused)).toBe('Impact risk · Check thrust')
  // Cutting thrust would cause a hard landing within 25 seconds.
  const recovered = step(40)
  expect(recovered.mode).toBe(mode)
  expect(recovered.reading.vertical).toBeGreaterThan(0)
  expect(recovered.reading.gap).toBeGreaterThan(2500)
  expect(recovered.hover).toBeLessThan(1)
  expect(recovered.refused).toBe(false)
  expect(panelDescentAdvice(recovered)).toBe('')
  deck.command(request)
  expect(step(1)).toMatchObject({ mode: 'rate', refused: false })
  deck.command({ type: 'cut' })
  expect(step(1)).toMatchObject({ mode: 'manual', throttle: 0, message: 'Engines off' })
})
