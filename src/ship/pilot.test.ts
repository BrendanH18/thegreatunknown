import { expect, it } from 'vitest'
import type { Controls, Ship, Vec3 } from '../core/contracts'
import { createPilot, createShip } from './index'

const zero = { x: 0, y: 0, z: 0 }
const idle: Controls = { throttle: 0, pitch: 0, yaw: 0, roll: 0, strafe: 0, lift: 0, surge: 0 }
const full = { ...idle, throttle: 1 }
const tick = 1 / 60
const mainVe = 450 * 9.80665
const jetVe = 300 * 9.80665
const fixture = () => createShip('earth', { position: zero, velocity: zero })

function norm({ x, y, z, w }: Ship['attitude']) {
  return Math.hypot(x, y, z, w)
}

// Independent third column of the body-to-parent rotation matrix, negated.
function nose({ x, y, z, w }: Ship['attitude']): Vec3 {
  return { x: -2 * (x * z + y * w), y: 2 * (x * w - y * z), z: 2 * (x * x + y * y) - 1 }
}

it('owns its initial state and refreshes only the ideal main-engine reserve', () => {
  const ship = fixture()
  expect(ship.position).not.toBe(zero)
  expect(ship.velocity).not.toBe(zero)
  expect(ship.attitude).toEqual({ ...zero, w: 1 })
  expect(ship.hold).toBe('manual')
  expect(ship.deltaV).toBeCloseTo(mainVe * Math.log(4), 10)
  ship.fuel -= 500
  const before = structuredClone(ship)
  createPilot().refresh(ship, 3)
  expect(ship.deltaV).toBeCloseTo(495 * 9.80665 * Math.log(23500 / 6000), 10)
  expect(ship).toEqual({ ...before, deltaV: ship.deltaV })
})

it('copies a starting state whose components are accessors', () => {
  class Point {
    get x() {
      return 1
    }
    get y() {
      return 2
    }
    get z() {
      return 3
    }
  }
  const ship = createShip('earth', { position: new Point(), velocity: new Point() })
  expect(ship.position).toEqual({ x: 1, y: 2, z: 3 })
  expect(ship.velocity).toEqual({ x: 1, y: 2, z: 3 })
})

it.each([0, 1, 2, 3])('matches the rocket equation and impulse at level %i', (level) => {
  const ship = fixture()
  const pilot = createPilot()
  const ve = (450 + 15 * level) * 9.80665
  const trial = pilot.plan(ship, full, zero, level, null)
  const out = { ...zero }
  const duration = (9000 * ve) / 240000
  let integral = 0
  for (let i = 0; i <= 512; i++) {
    trial.accelerationAt((duration * i) / 512, out)
    integral -= out.z * (i === 0 || i === 512 ? 1 : i % 2 ? 4 : 2)
  }
  expect((integral * duration) / (512 * 3)).toBeCloseTo(ve * Math.log(24000 / 15000), 7)
  pilot.commit(ship, duration)
  expect((18000 - ship.fuel) * ve).toBeCloseTo(duration * 240000, 6)
  expect(ship.deltaV).toBeCloseTo(ve * Math.log(15000 / 6000), 9)
  expect(ship.velocity).toEqual(zero)
})

it('samples frozen spinning thrust out of order, then accepts only the event interval', () => {
  const ship = fixture()
  ship.angularVelocity.y = Math.PI
  const before = structuredClone(ship)
  const pilot = createPilot()
  const c = { ...full }
  const trial = pilot.plan(ship, c, zero, 0, null)
  const a = { ...zero }
  expect(trial.cutoffSeconds).toBeCloseTo((18000 * mainVe) / 240000, 11)
  trial.accelerationAt(0.5, a)
  expect(a.x).toBeCloseTo(-240000 / (24000 - 120000 / mainVe), 11)
  expect(a.z).toBeCloseTo(0, 11)
  trial.accelerationAt(0, a)
  expect(a.z).toBe(-10)
  expect(ship).toEqual(before)
  c.throttle = 0
  ship.position.x = 100
  ship.velocity.y = 77
  ship.frameId = 'moon'
  const b = { ...zero }
  trial.accelerationAt(0, b)
  expect(b).toEqual(a)
  expect(trial.cutoffSeconds).toBeCloseTo((18000 * mainVe) / 240000, 11)
  pilot.commit(ship, 0.25)
  expect(ship.attitude.y).toBeCloseTo(Math.sin(Math.PI / 8), 12)
  expect(ship.fuel).toBeCloseTo(18000 - 60000 / mainVe, 10)
  expect(ship.velocity.y).toBe(77)
  expect(ship.position.x).toBe(100)
  expect(ship.frameId).toBe('moon')
  expect(() => pilot.commit(ship, 0.25)).toThrow()
  expect(() => trial.accelerationAt(0, a)).toThrow()
})

it.each([1, -1])('applies all signed local forces and torques (%i)', (s) => {
  const ship = fixture()
  const pilot = createPilot()
  const c = { throttle: 0, strafe: s, lift: -s, surge: s, pitch: s, yaw: -s, roll: s }
  const trial = pilot.plan(ship, c, zero, 0, null)
  const a = { ...zero }
  trial.accelerationAt(0, a)
  expect(a).toEqual({ x: s / 16, y: -s / 16, z: -s / 16 })
  pilot.commit(ship, 1)
  const rate = (2 * 1500 * 3) / 36000
  expect(ship.angularVelocity).toEqual({ x: s * rate, y: -s * rate, z: s * rate })
  expect(ship.attitude.x).toBeCloseTo((s * Math.sin((Math.sqrt(3) * rate) / 4)) / Math.sqrt(3), 12)
  expect(ship.fuel).toBeCloseTo(18000 - (9 * 1500) / jetVe, 10)
})

it('charges opposing jets independently even if their net force is zero', () => {
  const ship = fixture()
  const pilot = createPilot()
  const trial = pilot.plan(ship, { ...idle, throttle: 1 / 160, surge: -1 }, zero, 0, null)
  const a = { ...zero }
  trial.accelerationAt(0, a)
  expect(Math.hypot(a.x, a.y, a.z)).toBe(0)
  pilot.commit(ship, 1)
  expect(ship.fuel).toBeCloseTo(18000 - 1500 / mainVe - 1500 / jetVe, 10)
})

it('cuts off all circuits together mid-tick and coasts at the attained body rate', () => {
  const pilot = createPilot()
  const ship = fixture()
  const flow = 240000 / mainVe + 4500 / jetVe
  const end = 1 / 128
  ship.fuel = flow * end
  const c = { ...full, strafe: 1, pitch: 1 }
  const trial = pilot.plan(ship, c, zero, 0, null)
  expect(trial.cutoffSeconds).toBe(end)
  const a = { ...zero }
  trial.accelerationAt(end / 2, a)
  const mass = 6000 + (flow * end) / 2
  expect(a.x).toBeCloseTo(1500 / mass, 12)
  expect(a.y).toBeCloseTo((240000 * Math.sin(0.125 * (end / 2) ** 2)) / mass, 12)
  trial.accelerationAt(end, a)
  expect(a).toEqual(zero)
  pilot.commit(ship, tick)
  expect(ship.fuel).toBe(0)
  expect(ship.deltaV).toBe(0)
  expect(ship.angularVelocity.x).toBe(0.25 * end)
  expect(ship.attitude.x).toBeCloseTo(Math.sin(0.125 * end * (tick - end / 2)), 14)
  ship.hold = 'damp'
  const dry = pilot.plan(ship, full, zero, 0, null)
  expect(dry.active).toBe(false)
  expect(dry.cutoffSeconds).toBe(0)
  dry.accelerationAt(0, a)
  expect(a).toEqual(zero)
  pilot.commit(ship, 1)
  expect(ship.angularVelocity.x).toBe(0.25 * end)
  expect(ship.fuel).toBe(0)
})

it('spends fuel on damping, stopping exactly or running out first', () => {
  const ship = fixture()
  const pilot = createPilot()
  ship.hold = 'damp'
  ship.angularVelocity.z = 0.5
  ship.fuel = 3000 / jetVe
  const short = pilot.plan(ship, idle, zero, 0, null)
  expect(short.active).toBe(true)
  expect(short.cutoffSeconds).toBe(1)
  pilot.commit(ship, 2)
  expect(ship.angularVelocity.z).toBe(0.25)
  expect(ship.fuel).toBe(0)
  ship.fuel = 100
  const continued = pilot.plan(ship, full, zero, 0, null)
  // One second of damping, then only the main engine draws from the tank.
  expect(continued.cutoffSeconds).toBeCloseTo(((100 - 3000 / jetVe) * mainVe) / 240000, 13)
  pilot.commit(ship, 1.5)
  expect(ship.angularVelocity).toEqual(zero)
  expect(ship.fuel).toBeCloseTo(100 - 360000 / mainVe - 3000 / jetVe, 10)
})

it('distinguishes a completed torque pulse from depletion and an idle coast', () => {
  const ship = fixture()
  const pilot = createPilot()
  ship.hold = 'damp'
  ship.angularVelocity.x = 0.25
  const pulse = pilot.plan(ship, idle, zero, 0, null)
  expect(pulse.active).toBe(true)
  expect(pulse.cutoffSeconds).toBe(Infinity)
  pilot.commit(ship, 2)
  expect(pilot.stats().lastPoweredSeconds).toBe(1)
  expect(ship.fuel).toBeCloseTo(18000 - 3000 / jetVe, 10)

  const coast = pilot.plan(ship, idle, zero, 0, null)
  expect(coast.active).toBe(false)
  expect(coast.cutoffSeconds).toBe(Infinity)
  const a = { x: 1, y: 2, z: 3 }
  coast.accelerationAt(1, a)
  expect(a).toEqual(zero)
  pilot.commit(ship, tick)
  expect(pilot.stats().lastFuelKg).toBe(0)
})

it('delivers exactly the remaining main delta-v after an interrupted final burn', () => {
  const ship = fixture()
  const pilot = createPilot()
  ship.fuel = 0.6
  const available = mainVe * Math.log1p(ship.fuel / ship.dryMass)
  const flow = 240000 / mainVe
  const a = { ...zero }
  let delivered = 0

  // Accept a short event interval, then a full tick spanning the remaining burn.
  for (const seconds of [tick / 4, tick]) {
    const before = structuredClone(ship)
    const trial = pilot.plan(ship, full, zero, 0, null)
    expect(trial.active).toBe(true)
    const cutoff = trial.cutoffSeconds
    if (cutoff === undefined) throw new Error('Missing depletion time')
    expect(cutoff).toBeCloseTo(before.fuel / flow, 15)
    trial.accelerationAt(cutoff, a)
    expect(a).toEqual(zero)
    trial.accelerationAt(cutoff + tick, a)
    expect(a).toEqual(zero)

    // Two-point Gauss quadrature samples strictly inside the powered interval.
    const half = Math.min(seconds, cutoff) / 2
    for (const sign of [-1, 1]) {
      trial.accelerationAt(half * (1 + sign / Math.sqrt(3)), a)
      delivered -= half * a.z
    }
    expect(trial.cutoffSeconds).toBe(cutoff)
    expect(ship).toEqual(before)
    pilot.commit(ship, seconds)
    expect(ship.fuel).toBeCloseTo(Math.max(0, before.fuel - seconds * flow), 14)
    expect(pilot.stats().lastPoweredSeconds).toBe(2 * half)
  }
  expect(delivered).toBeCloseTo(available, 13)
  expect(ship.fuel).toBe(0)
  expect(ship.deltaV).toBe(0)

  const dry = pilot.plan(ship, full, zero, 0, null)
  expect(dry.active).toBe(false)
  expect(dry.cutoffSeconds).toBe(0)
  dry.accelerationAt(tick, a)
  expect(a).toEqual(zero)
  pilot.commit(ship, tick)
  expect(pilot.stats().lastFuelKg).toBe(0)
  expect(pilot.stats().lastPoweredSeconds).toBe(0)
})

it.each(['prograde', 'retrograde', 'target'] as const)(
  'settles %s, including the antipode',
  (hold) => {
    const ship = fixture()
    const pilot = createPilot()
    ship.hold = hold
    const target = { x: 0, y: 0, z: 1 }
    ship.velocity = { x: 3000, y: -4000, z: 0 }
    const sign = hold === 'retrograde' ? -1 : 1
    const expected = hold === 'target' ? target : { x: 0.6 * sign, y: -0.8 * sign, z: 0 }
    for (let i = 0; i < 2400; i++) {
      pilot.plan(ship, idle, target, 0, null)
      pilot.commit(ship, tick)
    }
    const actual = nose(ship.attitude)
    expect(
      Math.hypot(actual.x - expected.x, actual.y - expected.y, actual.z - expected.z),
    ).toBeLessThan(1e-9)
    expect(ship.angularVelocity).toEqual(zero)
    expect(ship.fuel).toBeLessThan(18000)
    expect(pilot.plan(ship, idle, target, 0, null).active).toBe(false)
  },
)

it('uses no hidden assists, ignores future nodes and yields to manual rotation', () => {
  const ship = fixture()
  const pilot = createPilot()
  ship.angularVelocity.x = 1
  const node = { time: 100, prograde: 100, normal: 0, radial: 0 }
  for (const hold of ['manual', 'pilot', 'prograde', 'retrograde', 'target'] as const) {
    ship.hold = hold
    expect(pilot.plan(ship, idle, zero, 0, node).active).toBe(false)
    pilot.commit(ship, 1)
  }
  expect(ship.attitude.x).toBeCloseTo(Math.sin(2.5), 12)
  expect(ship.fuel).toBe(18000)
  ship.hold = 'damp'
  pilot.plan(ship, { ...idle, yaw: 1 }, zero, 0, null)
  pilot.commit(ship, 1)
  expect(ship.angularVelocity).toEqual({ x: 1, y: 0.25, z: 0 })
})

it('preserves free spin and unit norm across 100000 ticks', () => {
  const ship = fixture()
  const pilot = createPilot()
  ship.angularVelocity = { x: 0.3, y: -0.4, z: 0 }
  const start = { ...ship.angularVelocity }
  for (let i = 0; i < 100000; i++) {
    pilot.plan(ship, idle, zero, 0, null)
    pilot.commit(ship, tick)
  }
  expect(norm(ship.attitude)).toBeCloseTo(1, 14)
  expect(ship.attitude.w).toBeCloseTo(Math.cos(25000 * tick), 10)
  expect(ship.angularVelocity).toEqual(start)
  expect(ship.fuel).toBe(18000)
})

it('rejects invalid trials before mutation and consumes nothing for a zero-time event', () => {
  const pilot = createPilot()
  const ship = fixture()
  const before = structuredClone(ship)
  for (const value of [-1.1, 1.1, Infinity, NaN]) {
    for (const axis of Object.keys(idle)) {
      expect(() => pilot.plan(ship, { ...idle, [axis]: value }, zero, 0, null)).toThrow(RangeError)
    }
  }
  for (const level of [-1, 0.5, 4, NaN]) {
    expect(() => pilot.plan(ship, full, zero, level, null)).toThrow(RangeError)
    expect(() => pilot.refresh(ship, level)).toThrow(RangeError)
  }
  const trial = pilot.plan(ship, full, zero, 0, null)
  for (const t of [-1, NaN, Infinity]) {
    expect(() => pilot.commit(ship, t)).toThrow(RangeError)
    expect(() => trial.accelerationAt(t, { ...zero })).toThrow(RangeError)
  }
  pilot.commit(ship, 0)
  expect(ship).toEqual(before)
  pilot.plan(ship, full, zero, 0, null)
  pilot.dispose()
  expect(() => pilot.commit(ship, tick)).toThrow()
})

it('matches independent RK4 when the spin and torque axes differ', () => {
  const pilot = createPilot()
  const ship = fixture()
  ship.angularVelocity = { x: -0.45, y: 0.7, z: 0.15 }
  ship.attitude = { x: 0.5, y: -0.5, z: 0.5, w: 0.5 }
  const c = { ...idle, pitch: 0.9, yaw: -0.3, roll: 0.75, throttle: 0.6 }
  const a = { ...zero }
  for (let i = 0; i < 600; i++) {
    const trial = pilot.plan(ship, c, zero, 0, null)
    trial.accelerationAt(tick, a)
    pilot.commit(ship, tick)
    const direction = nose(ship.attitude)
    const scale = (ship.dryMass + ship.fuel) / 144000
    expect(
      Math.hypot(a.x * scale - direction.x, a.y * scale - direction.y, a.z * scale - direction.z),
    ).toBeLessThan(1e-12)
  }
  // q' = q * (omega, 0) / 2 integrated at 6000 Hz in evidence.mjs.
  const { x, y, z, w } = ship.attitude
  expect(x).toBeCloseTo(-0.39179940049695894, 9)
  expect(y).toBeCloseTo(-0.33486559998141985, 9)
  expect(z).toBeCloseTo(0.820101508985899, 9)
  expect(w).toBeCloseTo(0.24857951379463786, 9)
})

it('freezes a short damping pulse, burns only the accepted fraction and permits replanning', () => {
  const pilot = createPilot()
  const ship = fixture()
  ship.hold = 'damp'
  ship.angularVelocity.y = 0.001
  pilot.plan(ship, full, zero, 0, null)
  const trial = pilot.plan(ship, idle, zero, 0, null)
  expect(trial.active).toBe(true)
  const out = { x: 1, y: 2, z: 3 }
  trial.accelerationAt(tick, out)
  expect(out).toEqual(zero)
  pilot.commit(ship, tick / 2)
  expect(ship.angularVelocity.y).toBeCloseTo(0.0005, 14)
  const used = (36000 * 0.0005) / (3 * jetVe)
  expect(ship.fuel).toBeCloseTo(18000 - used, 10)
  expect(pilot.stats().lastFuelKg).toBeCloseTo(used, 10)
  expect(pilot.stats().assisting).toBe(true)
})

it('allows a zero-fuel coast at maximum warp without imposing a rate cap', () => {
  const pilot = createPilot()
  const ship = fixture()
  ship.fuel = 0
  ship.angularVelocity.z = 4
  const trial = pilot.plan(ship, { ...full, roll: -1 }, zero, 0, null)
  expect(trial.active).toBe(false)
  pilot.commit(ship, 100000 * tick)
  expect(ship.attitude.z).toBeCloseTo(Math.sin(200000 * tick), 10)
  expect(ship.angularVelocity.z).toBe(4)
})
