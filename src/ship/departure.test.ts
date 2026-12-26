import { expect, it } from 'vitest'
import { createShip } from './index'
import { createDescent, type GroundSample } from './descent'
import { createDepartureSupport, overlapLimit } from './departure'

const zero = { x: 0, y: 0, z: 0 }
const neutral = { throttle: 0, pitch: 0, yaw: 0, roll: 0, strafe: 0, lift: 0, surge: 0 }

// Synthetic independent solver and accepted tick clocks. A long contact
// clock alone gives no credit for ticks the observer did not see.
function fixture(ticks = 3600, fuel = 18000) {
  const state = { position: { ...zero }, velocity: { ...zero }, spin: { ...zero } }
  const ship = createShip('moon', state)
  ship.fuel = fuel
  ship.attitude = { ...zero, x: 1, w: 0 }
  ship.hold = 'target'
  const ground: GroundSample = {
    gravity: 1.62,
    clearance: -0.000066,
    velocity: state.velocity,
    enu: { ...zero, w: 1 },
  }
  const clock = { ticks: 0, debits: 0 }
  const kg = ship.dryMass + fuel
  const load = {
    kg,
    loadedPads: 3,
    firstLoad: 1 / 480,
    hull: false,
    contactSeconds: 80,
    separationSeconds: 0,
    padClearance: ground.clearance,
    penetration: -ground.clearance,
    slipMps: 0,
    upNs: (kg * ground.gravity) / 60,
  }
  const rig = { state, stats: () => load }
  const support = createDepartureSupport(ship, rig, clock)
  function advance() {
    clock.ticks++
    load.contactSeconds += 1 / 60
    ship.landed = support.observe(ground.gravity)
  }
  for (let i = 0; i < ticks; i++) advance()
  const guide = createDescent(ship)
  function request() {
    guide.activate({ mode: 'depart', height: 45, support })
    return guide.plan(ground, neutral, 0)
  }
  return { ship, state, rig, clock, load, ground, support, guide, request, advance }
}

it('preserves the negative clearance and limits the exception to measured departure', () => {
  const f = fixture(3599)
  f.ground.clearance = f.load.padClearance = -overlapLimit
  f.load.penetration = overlapLimit
  f.advance()
  expect(f.request()?.controls.throttle).toBeGreaterThan(0)
  expect(f.guide.stats().clearanceMargin).toBe(-overlapLimit)
  expect(f.load.padClearance).toBe(-overlapLimit)
  const legacy = createDescent(f.ship)
  legacy.activate({ mode: 'depart', height: 45 })
  expect(legacy.plan(f.ground, neutral, 0)).toBeNull()
  expect(legacy.stats().phase).toBe('clearance')
  f.ship.landed = false
  const air = createDescent(f.ship)
  air.activate({ mode: 'hover', height: 45 })
  expect(air.plan(f.ground, neutral, 0)).toBeNull()
  expect(air.stats().phase).toBe('contact')
})

it('screens the entire hold, even if the final loaded gap recovers', () => {
  const f = fixture(3598)
  f.load.penetration = 0.0002
  f.advance()
  f.load.penetration = -f.load.padClearance
  f.advance()
  expect(f.ship.landed).toBe(true)
  expect(f.request()).toBeNull()
  expect(f.guide.stats().phase).toBe('support')
})

it('rejects an interrupted hold, duplicate ticks, a frozen load reading or unobserved intervals', () => {
  for (const change of [
    (f) => (f.load.loadedPads = 2),
    (f) => f.clock.ticks++,
    (f) => f.clock.debits++,
    (f) => (f.load.contactSeconds -= 1 / 60),
    (f) => f.support.observe(f.ground.gravity),
    (f) => (f.state.spin.z = 0.002),
    (f) => (f.load.slipMps = 0.006),
  ] as ((f: ReturnType<typeof fixture>) => void)[]) {
    const f = fixture(3599)
    expect(f.ship.landed).toBe(false)
    change(f)
    f.advance()
    expect(f.support.stats().streak).toBeLessThan(2)
    expect(f.request()).toBeNull()
  }
})

it('rechecks evidence at ignition, even when the landed flag is still set', () => {
  for (const change of [
    (f) => f.clock.ticks++,
    (f) => (f.load.contactSeconds += 1 / 60),
    (f) => (f.load.firstLoad = -1),
    (f) => (f.load.upNs = 0),
    (f) => (f.load.upNs *= 0.94),
    (f) => (f.load.hull = true),
    (f) => (f.load.penetration = overlapLimit + 1e-9),
    (f) => (f.load.padClearance = f.ground.clearance = -overlapLimit - 1e-9),
    (f) => (f.ground.clearance = 0),
    (f) => (f.state.velocity.z = -0.01),
    (f) => (f.rig.state = structuredClone(f.state)),
  ] as ((f: ReturnType<typeof fixture>) => void)[]) {
    const f = fixture()
    change(f)
    expect(f.request()).toBeNull()
    expect(f.guide.stats()).toMatchObject({ phase: 'support', throttle: 0 })
  }
})

it('keeps live fuel, thrust, spin and attitude vetoes through separation and will not relight', () => {
  const dry = fixture(3600, 1)
  expect(dry.request()).toBeNull()
  expect(dry.guide.stats().phase).toBe('fuel')
  const weak = fixture()
  weak.ground.gravity = 11
  expect(weak.request()).toBeNull()
  expect(weak.guide.stats().phase).toBe('thrust')
  for (const fault of ['spin', 'tilt', 'fuel', 'engine', 'recontact', 'missed contact']) {
    const f = fixture()
    const command = f.request()!
    f.ship.landed = false
    f.clock.ticks++
    f.ground.clearance = 0.001
    Object.assign(f.load, {
      firstLoad: -1,
      loadedPads: 0,
      padClearance: 0.001,
      separationSeconds: 1 / 60,
      contactSeconds: 0,
    })
    expect(f.guide.plan(f.ground, neutral, 0)).not.toBeNull()
    const healthy = { fuel: f.ship.fuel, attitude: f.ship.attitude, ticks: f.clock.ticks }
    if (fault === 'spin') f.ship.angularVelocity.y = 0.051
    if (fault === 'tilt') f.ship.attitude = { ...zero, x: Math.cos(0.041), w: Math.sin(0.041) }
    if (fault === 'fuel') f.ship.fuel = 1
    if (fault === 'engine') f.ground.engineOnline = false
    if (fault === 'recontact') f.load.firstLoad = 1 / 480
    if (fault === 'missed contact') f.clock.ticks += 2
    expect(f.guide.plan(f.ground, neutral, 0)).toBeNull()
    expect(command.controls.throttle).toBe(0)
    f.ground.engineOnline = true
    f.load.firstLoad = -1
    f.ship.angularVelocity.y = 0
    f.ship.fuel = healthy.fuel
    f.ship.attitude = healthy.attitude
    f.clock.ticks = healthy.ticks
    expect(f.guide.plan(f.ground, neutral, 0)).toBeNull()
  }
})
