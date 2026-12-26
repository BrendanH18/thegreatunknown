import { expect, it } from 'vitest'
import { createShip } from '../../src/ship'
import { createDepartureSupport, earthStand } from '../../src/ship/departure'
import { createDescent } from '../../src/ship/descent'
import { idle } from '../../tools/flight/earth-support/forces'

const dt = 1 / 60
const zero = { x: 0, y: 0, z: 0 }

// Inject unsafe readings at the support boundary. The end-to-end tests
// use the unmodified Earth rig and never manufacture a permission.
function stand() {
  const state = { position: { ...zero }, velocity: { ...zero }, spin: { ...zero } }
  const ship = createShip('earth', state)
  ship.hold = 'target'
  ship.attitude = { ...zero, x: 1, w: 0 }
  ship.fuel = 4800
  const clock = { ticks: 0, debits: 0 }
  const ground = {
    gravity: 9.81,
    clearance: -0.00055,
    velocity: state.velocity,
    enu: { ...zero, w: 1 },
  }
  const kg = ship.dryMass + ship.fuel
  const a = {
    kg,
    loadedPads: 4,
    loadedPadMask: 0b1111,
    nearPadMask: 0b1111,
    firstLoad: dt / 8,
    hull: false,
    contactSeconds: 0,
    separationSeconds: 0,
    padClearance: ground.clearance,
    penetration: -ground.clearance,
    slipMps: 0,
    upNs: kg * ground.gravity * dt,
    substeps: 8,
    impulseSeconds: 0,
  }
  const support = createDepartureSupport(ship, { state, stats: () => a }, clock)
  function advance() {
    clock.ticks++
    a.contactSeconds += dt
    ship.landed = support.observe(ground.gravity)
  }
  for (let i = 0; i < earthStand.ticks; i++) {
    a.loadedPads = i % 4 ? 3 : 2
    a.loadedPadMask = i % 4 ? 0b0111 : 0b0011
    state.position.x += 0.0002
    advance()
    if (i < earthStand.ticks - 1) expect(ship.landed).toBe(false)
  }
  expect(support.permits(ship, ground)).toBe(true)
  return { state, ship, clock, ground, a, support, advance }
}

it('rechecks current safety after a stable stand with pad flicker and centimetre movement', () => {
  function depart(f: ReturnType<typeof stand>) {
    const pilot = createDescent(f.ship)
    pilot.activate({ mode: 'depart', height: 20, support: f.support })
    return { command: pilot.plan(f.ground, idle, 0), phase: pilot.stats().phase }
  }
  expect(depart(stand()).command?.controls.throttle).toBeGreaterThan(0)
  for (const unsafe of [
    (f) => (f.a.hull = true),
    (f) => (f.state.velocity.z = -0.6),
    (f) => (f.state.spin.x = 0.08),
    (f) => (f.a.loadedPads = 0),
    (f) => (f.a.upNs = 0),
    (f) => (f.a.padClearance = f.ground.clearance = 0.25),
    (f) => (f.a.penetration = 0.02),
    (f) => f.clock.debits++,
    (f) => f.clock.ticks++,
  ] satisfies ((f: ReturnType<typeof stand>) => unknown)[]) {
    const f = stand()
    unsafe(f)
    expect(depart(f)).toEqual({ command: null, phase: 'support' })
    expect(f.ship.fuel).toBe(4800)
  }
})

it('accepts opposite loaded corners with a third nearby, but rejects a tip or lost pad', () => {
  for (const mask of [0b1001, 0b0110]) {
    const f = stand()
    f.a.loadedPads = 2
    f.a.loadedPadMask = mask
    f.a.nearPadMask = mask | 0b0011
    for (let i = 0; i < earthStand.ticks; i++) f.advance()
    expect(f.support.permits(f.ship, f.ground)).toBe(true)
    f.a.nearPadMask = mask
    expect(f.support.permits(f.ship, f.ground)).toBe(false)
    f.a.nearPadMask = 0b1111
    f.a.loadedPadMask = 0b1100
    expect(f.support.permits(f.ship, f.ground)).toBe(false)
    f.a.loadedPadMask = 0b0100
    f.a.loadedPads = 1
    expect(f.support.permits(f.ship, f.ground)).toBe(false)
  }
})

it('rejects excess drift even with weight on a level diagonal', () => {
  const f = stand()
  f.a.loadedPads = 2
  f.a.loadedPadMask = 0b1001
  f.state.position.x += earthStand.drift
  f.advance()
  expect(f.ship.landed).toBe(false)
})

it('loses support when only adjacent pads bear load or the window lacks weight', () => {
  for (const weak of ['pads', 'force']) {
    const f = stand()
    if (weak === 'pads') {
      f.a.loadedPads = 2
      f.a.loadedPadMask = 0b0011
    } else f.a.upNs *= 0.5
    for (let i = 0; i < earthStand.ticks; i++) f.advance()
    f.a.loadedPads = 4
    f.a.loadedPadMask = 0b1111
    f.a.upNs = f.a.kg * f.ground.gravity * dt
    f.advance()
    expect(f.ship.landed).toBe(false)
  }
})

it('requires the paid opening to clear and rejects a later reaction', () => {
  const { a, support, ship, clock, ground } = stand()
  clock.ticks++
  ship.landed = false
  a.loadedPads = a.contactSeconds = 0
  a.upNs = 8
  a.padClearance = ground.clearance = 0.001
  ground.velocity.z = 0.16
  a.separationSeconds = (7 * dt) / 8
  expect(support.separated(ground)).toBe(false)
  clock.debits++
  a.separationSeconds = (6 * dt) / 8
  expect(support.separated(ground)).toBe(false)
  a.separationSeconds = (7 * dt) / 8
  expect(support.separated(ground)).toBe(true)
  clock.ticks++
  clock.debits++
  a.separationSeconds += dt
  expect(support.separated(ground)).toBe(false)
  a.firstLoad = -1
  a.upNs = 0
  expect(support.separated(ground)).toBe(true)
})
