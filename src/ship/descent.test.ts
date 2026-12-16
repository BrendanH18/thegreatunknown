import { expect, it } from 'vitest'
import { createPilot, createShip } from './index'
import { createDescent } from './descent'

const zero = { x: 0, y: 0, z: 0 }
const neutral = { throttle: 0, pitch: 0, yaw: 0, roll: 0, strafe: 0, lift: 0, surge: 0 }

function fixture() {
  const ship = createShip('moon', { position: zero, velocity: zero })
  ship.hold = 'target'
  ship.attitude = { ...zero, x: 1, w: 0 }
  const ground = { gravity: 1.62, clearance: 20, velocity: { ...zero }, enu: { ...zero, w: 1 } }
  const guide = createDescent(ship)
  return { ship, guide, ground }
}

it('requires explicit activation and commands only the weight-bearing throttle at equilibrium', () => {
  const { ship, guide, ground } = fixture()
  const initial = structuredClone(ship)
  expect(guide.plan(ground, neutral, 0)).toBeNull()
  guide.activate({ mode: 'hover', height: 20 })
  const command = guide.plan(ground, neutral, 0)!
  expect(command.controls.throttle).toBeCloseTo((1.62 * 24000) / 240000, 12)
  expect(guide.stats().phase).toBe('hovering')
  expect(ship).toEqual(initial)
  guide.cancel()
  expect(command.controls.throttle).toBe(0)
  expect(guide.plan(ground, neutral, 0)).toBeNull()
  expect(() => guide.activate({ mode: 'land' })).toThrow()
})

it('projects a rotated ENU cue into parent axes and damps ground motion, ignoring orbital velocity', () => {
  const { ship, guide, ground } = fixture()
  // ENU rotated +90° about Y. Local up is parent +X and east is -Z.
  const s = Math.SQRT1_2
  ground.enu = { ...zero, y: s, w: s }
  ship.attitude = { ...zero, y: -s, w: s }
  ship.velocity.z = 1000
  ground.velocity.x = 1
  ground.velocity.y = -2
  guide.activate({ mode: 'hover', height: 20 })
  const command = guide.plan(ground, neutral, 3)!
  expect(guide.stats().phase).toBe('braking')
  expect(command.target.x).toBeCloseTo(1, 12)
  expect(command.target.y).toBeGreaterThan(0)
  expect(command.target.z).toBeGreaterThan(0)
  const pilot = createPilot()
  try {
    const profile = pilot.plan(ship, command.controls, command.target, 3, null)
    const a = { ...zero }
    profile.accelerationAt(0, a)
    expect(a.x).toBeCloseTo(ground.gravity, 12)
    expect(Math.hypot(a.y, a.z)).toBeLessThan(1e-12)
    profile.accelerationAt(1 / 60, a)
    expect(a.y).toBeGreaterThan(0)
    expect(a.z).toBeGreaterThan(0)
    pilot.commit(ship, 0)
    expect(ship.fuel).toBe(18000)
  } finally {
    pilot.dispose()
  }
})

it.each(Object.keys(neutral))('latches off immediately on manual %s', (axis) => {
  const { guide, ground } = fixture()
  guide.activate({ mode: 'hover', height: 20 })
  expect(guide.plan(ground, neutral, 0)).not.toBeNull()
  expect(guide.plan(ground, { ...neutral, [axis]: 0.001 }, 0)).toBeNull()
  expect(guide.plan(ground, neutral, 0)).toBeNull()
  expect(guide.stats()).toMatchObject({ phase: 'cancelled', throttle: 0 })
})

it('checks live mass, spin, clearance, reference, controls and telemetry before every command', () => {
  for (const [reason, change] of [
    ['thrust', ({ ground }) => (ground.gravity = 9.81)],
    ['attitude', ({ ship }) => (ship.attitude = { ...zero, w: 1 })],
    ['attitude', ({ ship }) => (ship.angularVelocity.x = 0.4)],
    ['clearance', ({ ground }) => (ground.velocity.z = -20)],
    [
      'clearance',
      ({ ground }) => {
        ground.clearance = 1
        ground.velocity.y = 1
      },
    ],
    ['fuel', ({ ship }) => (ship.fuel = 1)],
    ['contact', ({ ground }) => (ground.clearance = 0)],
    ['cancelled', ({ ship }) => (ship.hold = 'manual')],
    ['cancelled', ({ ship }) => (ship.frameId = 'earth')],
    ['invalid', ({ ground }) => (ground.enu.w = 0)],
    ['invalid', ({ ground }) => (ground.velocity.x = NaN)],
  ] as [string, (f: ReturnType<typeof fixture>) => void][]) {
    const f = fixture()
    f.guide.activate({ mode: 'land' })
    expect(f.guide.plan(f.ground, neutral, 0)).not.toBeNull()
    change(f)
    expect(f.guide.plan(f.ground, neutral, 0)).toBeNull()
    expect(f.guide.stats()).toMatchObject({ phase: reason, throttle: 0 })
  }
})

it('reports the signed braking margin and compensates current tilt without inventing thrust', () => {
  const { guide, ground, ship } = fixture()
  ship.attitude = { ...zero, x: Math.cos(0.1), w: Math.sin(0.1) }
  guide.activate({ mode: 'hover', height: 20 })
  const trial = guide.plan(ground, neutral, 0)!
  expect(trial.controls.throttle).toBeCloseTo(0.162 / Math.cos(0.2), 12)
  ground.velocity.z = -25
  expect(guide.plan(ground, neutral, 0)).toBeNull()
  expect(guide.stats().clearanceMargin).toBeCloseTo(20 - (25 ** 2 - 0.5 ** 2) / (2 * 7.38), 10)
})

it('requires support for departure and cannot relaunch after recontact', () => {
  const { guide, ground, ship } = fixture()
  ground.clearance = 0
  guide.activate({ mode: 'depart', height: 20 })
  expect(guide.stats().phase).toBe('invalid')
  ship.landed = true
  const launch = createDescent(ship)
  launch.activate({ mode: 'depart', height: 20 })
  expect(launch.plan(ground, neutral, 0)!.controls.throttle).toBeGreaterThan(0.162)
  expect(ship.landed).toBe(true)
  ship.landed = false
  ground.clearance = 0.01
  expect(launch.plan(ground, neutral, 0)).not.toBeNull()
  ship.landed = true
  expect(launch.plan(ground, neutral, 0)).toBeNull()
  expect(launch.stats().phase).toBe('contact')
})
