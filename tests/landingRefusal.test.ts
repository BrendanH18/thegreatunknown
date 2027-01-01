import { afterEach, expect, it, onTestFinished, vi } from 'vitest'
import type { Ship } from '../src/core/contracts'
import { autopilotFirst } from '../src/flight/autopilot'
import { arrivalTime, circularStart } from '../src/flight/arrival'
import { nearSurfaceStart } from '../src/flight/landingStart'
import { solarSystem } from '../src/universe'
import { openJourney } from './fixtures/journey'

const system = solarSystem()
const dt = 1 / 60
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function practice(bodyId: string) {
  return nearSurfaceStart(
    system,
    1,
    { bodyId, site: null },
    undefined,
    new AbortController().signal,
  )
}

function fly(start: { ship: Ship; time: number }, mode: 'sandbox' | 'sol' = 'sandbox') {
  const { t, ship, play, close } = openJourney(system, 1, mode, start)
  onTestFinished(close)
  const deck = t.landing!
  function step(ticks = 1) {
    for (let i = 0; i < ticks; i++) play.step(dt)
    expect(t.endCause).toBe('')
    return deck.view()!
  }
  return { deck, t, ship, play, step }
}

it.each([
  ['moon', 1500, 'Δv'],
  ['mars', 5000, 'Δv'],
  ['titan', 18000, 'Air too dense'],
  ['venus', 18000, 'Δv'],
] as const)('keeps a 25 m hover when To orbit refuses on %s', async (body, fuel, reason) => {
  const start = await practice(body)
  start.ship.fuel = fuel
  const { deck, t, ship, step } = fly(start)
  const { throttle } = step(300)
  expect(throttle).toBeGreaterThan(0)
  const before = ship.fuel
  deck.command({ type: 'mode', mode: 'ascent' })
  expect(deck.hovering).toBe(true)
  expect(t.nav.controls.throttle).toBe(throttle)
  expect(ship.hold).toBe('target')
  const first = step()
  expect(first.refused).toBe(true)
  expect(first.message).toContain(reason)
  expect(first.throttle).toBeCloseTo(throttle, 3)
  // Without lift the pads hit within six seconds on all four worlds.
  const held = step(60 * 15)
  expect(held.mode).toBe('rate')
  expect(held.reading.gap).toBeCloseTo(25, 0)
  expect(Math.abs(held.reading.vertical)).toBeLessThan(0.05)
  expect(ship.fuel).toBeLessThan(before)
  expect(ship.integrity).toBe(1)
})

it.each(['level', 'manual'] as const)(
  'keeps full %s braking until the Mars fall stops after a refused Approach',
  async (mode) => {
    const start = await practice('mars')
    const { position, velocity } = start.ship
    const radius = Math.hypot(position.x, position.y, position.z)
    for (const axis of ['x', 'y', 'z'] as const) {
      const up = position[axis] / radius
      position[axis] += (7000 - 25) * up
      velocity[axis] -= 212 * up
    }
    const { deck, ship, step } = fly(start)
    deck.command({ type: 'mode', mode })
    deck.command({ type: 'throttle', value: 1 })
    const { reading } = step()
    expect(reading.gap).toBeGreaterThan(6900)
    expect(reading.vertical).toBeLessThan(-210)
    const { hold } = ship
    deck.command({ type: 'mode', mode: 'approach' })
    expect(ship.hold).toBe(hold)
    expect(step()).toMatchObject({
      mode,
      throttle: 1,
      message: expect.stringMatching(/Approach.*5 km/),
    })
    for (let i = 0; i < 60 && reading.vertical < -1; i++) step(60)
    expect(reading.vertical).toBeGreaterThanOrEqual(-1)
    expect(reading.gap).toBeGreaterThan(100)
    expect(ship.integrity).toBe(1)
    deck.command({ type: 'cut' })
    expect(step()).toMatchObject({ mode: 'manual', throttle: 0, message: 'Engines off' })
  },
)

it('preserves requested rates and pace, then honours Disengage during the refusal', async () => {
  const start = await practice('moon')
  start.ship.fuel = 1500
  const { deck, step, play } = fly(start)
  const rates = { vertical: 2, east: 1, north: -1 }
  deck.command({ type: 'rate', ...rates })
  deck.command({ type: 'pace' })
  step(60)
  deck.command({ type: 'mode', mode: 'ascent' })
  expect(step()).toMatchObject({
    mode: 'rate',
    ...rates,
    pace: 4,
    message: expect.stringContaining('Δv'),
  })
  play.dispatch({ type: 'disengage' })
  expect(step()).toMatchObject({ mode: 'manual', throttle: 0, pace: 1, message: 'Engines off' })
})

it('preserves a held throttle without latching it into manual trim', async () => {
  const start = await practice('moon')
  start.ship.fuel = 1500
  const { deck, play, step } = fly(start)
  play.dispatch({ type: 'control', axis: 'throttle', value: 1 })
  step()
  deck.command({ type: 'mode', mode: 'ascent' })
  expect(deck.view()).toMatchObject({ mode: 'manual', throttle: 1 })
  expect(step()).toMatchObject({ mode: 'manual', throttle: 1 })
  play.dispatch({ type: 'control', axis: 'throttle', value: 0 })
  expect(step().throttle).toBe(0)
})

it('returns to the live Approach message and still cuts on a subsequent loss of fuel', async () => {
  const start = await practice('moon')
  start.ship.fuel = 1500
  const { deck, step, ship } = fly(start)
  deck.command({ type: 'mode', mode: 'approach' })
  expect(step(60 * 25).message).toContain('Hover')
  const clock = vi.spyOn(performance, 'now').mockReturnValue(1000)
  deck.command({ type: 'mode', mode: 'ascent' })
  expect(step().message).toContain('Δv')
  clock.mockReturnValue(6100)
  expect(step()).toMatchObject({
    mode: 'approach',
    refused: false,
    message: expect.stringContaining('Hover'),
  })
  ship.fuel = 0
  expect(step()).toMatchObject({ mode: 'manual', throttle: 0, message: 'Out of propellant' })
})

it('does not mask an urgent braking warning with a refusal', async () => {
  const start = await practice('moon')
  const { deck, step, ship } = fly(start)
  const { up } = step().reading
  for (const axis of ['x', 'y', 'z'] as const) ship.velocity[axis] -= 70 * up[axis]
  deck.command({ type: 'mode', mode: 'ascent' })
  expect(step()).toMatchObject({
    mode: 'rate',
    throttle: 1,
    refused: false,
    message: expect.stringMatching(/^Impact risk/),
  })
})

it.each([
  { program: 'descend', clearance: 500 },
  { program: 'ascend', altitude: 150_000 },
] as const)('clears Cut during $program and hands back at zero thrust', async (request) => {
  const { deck, t, play, ship, step } = fly(await practice('moon'))
  step(8)
  deck.command({ type: 'cut' })
  expect(step().message).toBe('Engines off')
  deck.command({ type: 'close' })
  play.dispatch({ type: 'engage', request })
  const before = ship.fuel
  for (let i = 0; i < 72; i++) play.step(dt)
  deck.command({ type: 'toggle' })
  // The climb can briefly cut its engine as it turns from vertical to
  // horizontal. Read across the turn and into the sustained burn.
  for (const ticks of [30, 30, 30, 180, 120]) {
    const reading = step(ticks)
    expect(t.autopilot!.display.phase).toBe('steering')
    expect(deck.assisted).toBe(false)
    expect(reading.message).toBe('')
    expect(reading.throttle).toBe(t.nav.controls.throttle)
    expect(reading.throttleDemand).toBe(reading.throttle)
  }
  expect(deck.view()!.throttle).toBeGreaterThan(0)
  expect(ship.fuel).toBeLessThan(before)
  play.pause(true)
  expect(deck.view()?.message).toBe('')
  play.pause(false)
  expect(step().throttle).toBeGreaterThan(0)
  deck.command({ type: 'mode', mode: 'manual' })
  expect(t.autopilot!.engaged).toBe(false)
  expect(ship.hold).toBe('manual')
  expect(step()).toMatchObject({ mode: 'manual', throttle: 0, throttleDemand: 0 })
})

it('says what a pilot can do in the hover and on the way back to orbit', async () => {
  const { deck, t, play, ship, step } = fly(await practice('moon'))
  step(8)
  deck.command({ type: 'cut' })
  deck.command({ type: 'close' })
  play.dispatch({ type: 'engage', request: { program: 'descend', clearance: 500 } })
  const { display } = t.autopilot!
  const until = (ready: () => boolean) => {
    for (let i = 0; i < 20_000 && !ready(); i++) play.step(dt)
    expect(ready()).toBe(true)
  }
  until(() => display.phase === 'steering')
  expect(autopilotFirst(display)).toBe('Autopilot is flying · Wait for the hover')
  until(() => display.steering!.phase.startsWith('Hover'))
  const hovering = 'Autopilot is hovering · Land or climb to orbit first'
  expect(autopilotFirst(display)).toBe(hovering)
  // Execute and a burn planned in Orbit would take the engine away as well.
  play.dispatch({ type: 'execute' })
  expect(play.read().message).toBe(hovering)
  play.dispatch({ type: 'panel', panel: 'orbit' })
  play.dispatch({
    type: 'burn',
    nodes: [{ time: t.current().time + 600, prograde: 100, normal: 0, radial: 0 }],
  })
  expect(play.read().message).toBe(hovering)
  expect(t.autopilot!.engaged).toBe(true)
  play.dispatch({ type: 'panel', panel: 'flight' })
  until(() => {
    ship.fuel *= 0.9999
    return display.label !== 'Descent' && display.phase === 'steering'
  })
  expect(display.request!.program).toBe('descend')
  expect(autopilotFirst(display)).toBe('Autopilot is climbing · Wait for orbit')
  expect(deck.assisted).toBe(false)
}, 30_000)

it('retires Cut as soon as the pilot restores thrust', async () => {
  const { deck, play, step } = fly(await practice('moon'))
  deck.command({ type: 'cut' })
  deck.command({ type: 'throttle', value: 0.24 })
  expect(deck.view()).toMatchObject({ throttle: 0.24, message: '' })
  deck.command({ type: 'cut' })
  play.dispatch({ type: 'control', axis: 'throttle', value: 1 })
  expect(step()).toMatchObject({ throttle: 1, message: '' })
})

it('drops the engagement notice when the pilot immediately takes back control', async () => {
  const { deck, play, step } = fly(await practice('moon'))
  step(8)
  deck.command({ type: 'cut' })
  play.dispatch({ type: 'engage', request: { program: 'descend', clearance: 500 } })
  expect(play.present(1, dt).message).toContain('Autopilot engaged')
  deck.command({ type: 'mode', mode: 'manual' })
  deck.command({ type: 'close' })
  expect(play.present(1, dt).message).not.toContain('Autopilot engaged')
})

it.each(['trim', 'Autopilot', 'burn'])(
  'retires the end of ascent message when %s takes over',
  async (pilot) => {
    const { deck, play, t, step } = fly(await practice('moon'))
    step(8)
    deck.command({ type: 'mode', mode: 'ascent' })
    for (let i = 0; i < 900 * 60 && deck.assisted; i++) play.step(dt)
    expect(step()).toMatchObject({ mode: 'manual', message: 'Orbit reached · thrust off' })
    if (pilot === 'trim') {
      deck.command({ type: 'throttle', value: 0.5 })
      expect(step()).toMatchObject({ throttle: 0.5, message: '' })
      return
    }
    deck.command({ type: 'close' })
    if (pilot === 'Autopilot') {
      play.dispatch({ type: 'engage', request: { program: 'descend', clearance: 250 } })
      expect(t.autopilot!.engaged).toBe(true)
    } else {
      const node = { time: t.current().time + 60, prograde: 20, normal: 0, radial: 0 }
      play.dispatch({ type: 'panel', panel: 'orbit' })
      play.dispatch({ type: 'burn', nodes: [node] })
      for (let i = 0; i < 1000 && t.planning.display.state === 'computing'; i++) t.planning.slice(0)
      play.dispatch({ type: 'execute' })
    }
    for (let i = 0; i < 150 * 60 && !t.nav.controls.throttle; i++) play.step(dt)
    deck.command({ type: 'toggle' })
    expect(deck.view()?.throttle).toBeGreaterThan(0)
    expect(deck.view()?.message).toBe('')
    deck.command({ type: 'mode', mode: 'manual' })
    expect(step().throttle).toBe(0)
    if (pilot === 'burn') expect(play.read().message).toContain('Burn stopped by landing controls')
  },
  20_000,
)

it('leaves an orbital descent running on refusal, but releases it on Cut', () => {
  const moon = system.bodies.find((b) => b.id === 'moon')!
  const ship = circularStart(moon, arrivalTime, 104_000, 0, 0, 90)
  const { t, deck, step } = fly({ ship, time: arrivalTime })
  deck.command({ type: 'toggle' })
  deck.command({ type: 'mode', mode: 'approach' })
  expect(t.autopilot?.engaged).toBe(true)
  step()
  deck.command({ type: 'mode', mode: 'ascent' })
  expect(step()).toMatchObject({ mode: 'approach', message: expect.stringContaining('low hover') })
  expect(t.autopilot?.engaged).toBe(true)
  deck.command({ type: 'cut' })
  expect(t.autopilot?.engaged).toBe(false)
  expect(step()).toMatchObject({ mode: 'manual', throttle: 0 })
})

it('checks the lunar orbit before giving up thrust to orbital Approach', () => {
  const moon = system.bodies.find((b) => b.id === 'moon')!
  const ship = circularStart(moon, arrivalTime, 500_000, 0, 0, 90)
  const { t, deck, step } = fly({ ship, time: arrivalTime })
  deck.command({ type: 'toggle' })
  deck.command({ type: 'throttle', value: 0.4 })
  step()
  deck.command({ type: 'mode', mode: 'approach' })
  expect(t.autopilot?.engaged).toBe(false)
  expect(step()).toMatchObject({
    mode: 'manual',
    throttle: 0.4,
    message: expect.stringContaining('Lower the high point first'),
  })
})

function lunarArrival(fuel: number, mode: 'sol' | 'sandbox' = 'sol') {
  const moon = system.bodies.find((b) => b.id === 'moon')!
  const ship = circularStart(moon, arrivalTime, 107_000, 0, 0, 90)
  ship.fuel = fuel
  const run = fly({ ship, time: arrivalTime }, mode)
  run.deck.command({ type: 'toggle' })
  return run
}

it('refuses Approach at the stock lunar arrival before spending fuel to lower periapsis', () => {
  const { deck, ship, t, step } = lunarArrival(3908)
  deck.command({ type: 'mode', mode: 'approach' })
  expect(deck.view()).toMatchObject({
    mode: 'manual',
    refused: true,
    message: expect.stringContaining('hover and return'),
  })
  expect(t.autopilot!.engaged).toBe(false)
  // Past the first periapsis-lowering burn that used to fire at T+55 s.
  step(70 * 60)
  expect(t.autopilot!.stats).toMatchObject({ programs: 0, slices: 0, burns: 0 })
  expect(ship.fuel).toBe(3908)
})

it('keeps the existing throttle after a low-fuel orbital Approach refusal', () => {
  const { deck, step, t } = lunarArrival(3800)
  deck.command({ type: 'throttle', value: 0.4 })
  step()
  deck.command({ type: 'mode', mode: 'approach' })
  expect(t.nav.controls.throttle).toBe(0.4)
  expect(step()).toMatchObject({ mode: 'manual', throttle: 0.4, refused: true })
})

it.each(['sol', 'sandbox'] as const)(
  'accounts for the fitted engine at the same lunar fuel load in %s',
  (mode) => {
    const { deck, play, t } = lunarArrival(7300, mode)
    const computer = t.autopilot!
    play.dispatch({ type: 'panel', panel: 'autopilot' })
    play.dispatch({ type: 'quote', request: { program: 'descend', clearance: 250 } })
    const draft = computer.display.draft!
    for (let i = 0; i < 1000 && draft.state === 'computing'; i++) computer.estimate()
    const upgraded = mode === 'sandbox'
    expect(draft.state).toBe(upgraded ? 'ready' : 'refused')
    // Discard the quote. The deck must reach its decision independently.
    play.dispatch({ type: 'panel', panel: 'flight' })
    expect(computer.display.draft).toBeNull()
    deck.command({ type: 'mode', mode: 'approach' })
    expect(computer.engaged).toBe(upgraded)
    expect(deck.view()?.refused).toBe(!upgraded)
  },
)

it('leaves the pilot’s burn armed when the hover and return are unaffordable', () => {
  const { deck, play, step, t } = lunarArrival(3908)
  const nodes = [{ time: arrivalTime + 60, prograde: 20, normal: 0, radial: 0 }]
  play.dispatch({ type: 'panel', panel: 'orbit' })
  play.dispatch({ type: 'burn', nodes })
  for (let i = 0; i < 1000 && t.planning.display.state === 'computing'; i++) t.planning.slice(0)
  play.dispatch({ type: 'execute' })
  step()
  const { guidance } = t.planning.display
  expect(guidance).not.toBeNull()
  deck.command({ type: 'mode', mode: 'approach' })
  expect(step()).toMatchObject({ mode: 'manual', refused: true })
  expect(t.planning.display.guidance).toBe(guidance)
  expect(t.nav.nodes).toEqual(nodes)
  expect(t.autopilot!.engaged).toBe(false)
})

it('explains a later missed hover on the deck after the flight message was read', () => {
  const { deck, play, ship, step, t } = lunarArrival(18_000)
  const computer = t.autopilot!
  deck.command({ type: 'mode', mode: 'approach' })
  for (let i = 0; i < 120 * 60 && !computer.stats.burns; i++) play.step(dt)
  expect(computer.stats.burns).toBe(1)
  // Force the real reassessment after the first burn to find a shortfall.
  ship.fuel = 3800
  t.refresh(0)
  for (let i = 0; i < 600 * 60 && computer.engaged; i++) play.step(dt)
  expect(computer.engaged).toBe(false)
  expect(play.read().message).toContain('Too little Δv left to hover')
  const clock = vi.spyOn(performance, 'now').mockReturnValue(1000)
  expect(step()).toMatchObject({
    mode: 'manual',
    refused: true,
    message: expect.stringContaining('Too little Δv left to hover'),
  })
  // A failed flight has no running pilot to give the status line back to.
  // Keep the explanation available when the pilot returns to the deck.
  deck.command({ type: 'close' })
  clock.mockReturnValue(21_000)
  deck.command({ type: 'toggle' })
  expect(step()).toMatchObject({
    refused: true,
    message: expect.stringContaining('Too little Δv left to hover'),
  })
  deck.command({ type: 'cut' })
  expect(step()).toMatchObject({ refused: false, message: 'Engines off' })
}, 20_000)
