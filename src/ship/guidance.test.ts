import { Quaternion } from 'three'
import { expect, it } from 'vitest'
import type { Burn, State, Vec3 } from '../core/contracts'
import { burnVector } from './burn.ts'
import { createBurnGuidance } from './guidance.ts'
import { createPilot, createShip } from './index'

const radius = 6_778_137
const circular = {
  position: { x: radius, y: 0, z: 0 },
  velocity: { x: 0, y: Math.sqrt(3.986004418e14 / radius), z: 0 },
}
const eccentric = { position: circular.position, velocity: { x: 5400, y: 7200, z: 0 } }
const straight = { time: 1, radial: 0, prograde: 0, normal: -10 }
const tick = 1 / 60
const zero = { x: 0, y: 0, z: 0 }

function distance(a: Vec3, b: Vec3) {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
}

function flight(node: Burn, before: State = circular, level = 0, limit = 1) {
  const pilot = createPilot()
  const ship = createShip('earth', circular)
  ship.hold = 'target'
  const guide = createBurnGuidance(ship, node, before, level, limit)
  const delivered = { ...zero }
  const a = { ...zero }
  const log = { time: 0, moment: 0, total: 0, ignition: NaN, mass: 0, max: 0, last: 0 }
  let rounding = 0

  function step(fraction = 1) {
    const command = guide.plan(log.time, tick, level)
    if (!command) return false
    const { controls, target, seconds } = command
    const force = pilot.plan(ship, controls, target, level, node)
    const dt = seconds * fraction
    if (controls.throttle > 0) {
      if (!Number.isFinite(log.ignition)) {
        log.ignition = log.time
        log.mass = ship.dryMass + ship.fuel
      }
      log.max = Math.max(log.max, controls.throttle)
      log.last = controls.throttle
      // Independent composite midpoint integration of the actual pilot.
      const h = Math.min(dt, force.cutoffSeconds ?? Infinity) / 8
      for (let i = 0; i < 8; i++) {
        const t = (i + 0.5) * h
        force.accelerationAt(t, a)
        delivered.x += a.x * h
        delivered.y += a.y * h
        delivered.z += a.z * h
        const dv = Math.hypot(a.x, a.y, a.z) * h
        log.moment += dv * (log.time + t - node.time)
        log.total += dv
      }
    }
    guide.accept(force, dt)
    pilot.commit(ship, dt)
    const corrected = dt - rounding
    const end = log.time + corrected
    rounding = end - log.time - corrected
    log.time = end
    return true
  }

  function run(maxTicks = 50_000) {
    for (let i = 0; i < maxTicks; i++) if (!step()) return guide.stats()
    throw new Error('Guidance did not terminate')
  }
  return { ship, pilot, guide, delivered, log, step, run }
}

it('uses v cross h away from apsides, with signed components and a frozen predicted state', () => {
  const node = { time: 63, prograde: 120, radial: -80, normal: 19 }
  const before = structuredClone(eccentric)
  const expected = { x: 8, y: 144, z: 19 }
  expect(distance(burnVector(node, before), expected)).toBeLessThan(1e-12)
  const f = flight(node, before, 2, 0.47)
  before.velocity.y = 0
  node.prograde = -120
  f.ship.angularVelocity = { x: 0.12, y: -0.35, z: 0.08 }
  const initial = structuredClone(f.ship)
  expect(f.step()).toBe(true)
  expect(f.ship.fuel).toBeLessThan(initial.fuel)
  expect(distance(f.ship.angularVelocity, initial.angularVelocity)).toBeCloseTo(0.25 * tick, 12)
  expect(f.delivered).toEqual(zero)
  const s = f.run()
  expect(s.phase).toBe('complete')
  expect(f.log.max).toBe(0.47)
  expect(f.log.last).toBeLessThan(0.47)
  expect(distance(f.delivered, expected)).toBeLessThan(1e-5)
  expect(f.ship.velocity).toEqual(initial.velocity)
  expect(f.ship.position).toEqual(initial.position)
})

it.each([0, 1, 2, 3])('centres a 3100 m/s departure at level %i with true wet mass', (level) => {
  const node = { ...straight, time: 21_074_420, normal: 0, prograde: 3100 }
  const f = flight(node, circular, level)
  f.log.time = node.time - 200
  const s = f.run()
  const ve = 9.80665 * (450 + level * 15)
  const kg = f.log.mass * (1 - Math.exp(-3100 / ve))
  expect(s.phase).toBe('complete')
  expect(f.log.mass).toBeLessThan(24000)
  expect(s.mainKg).toBeCloseTo(kg, 8)
  expect(s.duration).toBeCloseTo((kg * ve) / 240000, 9)
  expect(f.log.mass - f.ship.dryMass - f.ship.fuel).toBeCloseTo(kg, 6)
  expect(f.log.ignition).toBeCloseTo(s.ignition, 7)
  expect(Math.abs(f.log.moment / f.log.total)).toBeLessThan(2e-6)
  const error = distance(f.delivered, { ...zero, y: 3100 })
  expect(error).toBeLessThan(1e-5)
  expect(Math.abs(error - s.error)).toBeLessThan(1e-7)
  expect(f.step()).toBe(false)
})

it('turns through the antipode via RCS and pays for both steering and the main burn', () => {
  const f = flight({ ...straight, time: 47, normal: 30 })
  expect(f.run().phase).toBe('complete')
  expect(distance(f.delivered, { ...zero, z: 30 })).toBeLessThan(1e-6)
  expect(f.log.mass).toBeLessThan(23999)
  expect(f.ship.fuel).toBeLessThan(f.log.mass - 6000)
})

it('clips sub-tick thrust and re-plans after zero and partial acceptances', () => {
  const f = flight({ ...straight, normal: -0.013 })
  while (f.guide.stats().ignition > f.log.time) expect(f.step()).toBe(true)
  expect(f.step(0)).toBe(true)
  expect(f.delivered).toEqual(zero)
  expect(f.ship.fuel).toBe(18000)
  expect(f.step(0.25)).toBe(true)
  expect(f.delivered.z).toBeCloseTo(-0.013 / 4, 7)
  expect(f.run().phase).toBe('complete')
  expect(f.delivered.z).toBeCloseTo(-0.013, 12)
  expect(f.log.last).toBeLessThan(0.1)
})

it('delivers the final tank fraction without overshooting or applying an impulse', () => {
  const fuel = 0.35
  const available = 450 * 9.80665 * Math.log1p(fuel / 6000)
  const f = flight({ ...straight, normal: -available })
  f.ship.fuel = fuel
  expect(f.run().phase).toBe('complete')
  expect(f.ship.fuel).toBeCloseTo(0, 12)
  expect(f.delivered.z).toBeCloseTo(-available, 11)
})

it('keeps a marginal full-tank burn affordable through over 100,000 partial throttle ticks', () => {
  const available = 495 * 9.80665 * Math.log(4)
  const f = flight({ ...straight, time: 1200, normal: -available }, circular, 3, 0.2)
  f.log.time = f.guide.stats().ignition
  expect(f.run(110_000).phase).toBe('complete')
  expect(f.ship.fuel).toBeLessThan(1e-6)
  expect(Math.abs(available + f.delivered.z)).toBeLessThan(1e-5)
})

it('accounts for small steering corrections during thrust, including lateral residual', () => {
  const f = flight({ ...straight, time: 10, normal: -100 })
  f.log.time = f.guide.stats().ignition
  f.ship.attitude.x = 4e-8
  f.ship.angularVelocity.x = 5e-8
  expect(f.step()).toBe(true)
  expect(f.pilot.stats().torqueKgS).toBeGreaterThan(0)
  const s = f.run()
  expect(s.phase).toBe('complete')
  expect(f.delivered.y).toBeGreaterThan(1e-7)
  expect(f.delivered.y).toBeLessThan(1e-5)
  expect(s.error).toBeCloseTo(distance(f.delivered, { ...zero, z: -100 }), 9)
})

it('refuses to claim success after persistent pointing bias', () => {
  const f = flight({ ...straight, time: 18, normal: -200 })
  f.log.time = f.guide.stats().ignition
  // Inject a small unresolved disturbance every tick, inside the pointing gate.
  for (let i = 0; i < 1300; i++) {
    f.ship.attitude.x = 4e-8
    if (!f.step()) break
  }
  expect(f.guide.stats().phase).toBe('residual')
  expect(f.delivered.y).toBeGreaterThan(1e-5)
  expect(f.delivered.z).toBeCloseTo(-200, 8)
  expect(f.step()).toBe(false)
})

it('refuses late, unaffordable and unaligned starts, including fuel spent slewing', () => {
  const late = flight({ ...straight, time: 0.1 })
  expect(late.run().phase).toBe('late')
  expect(late.ship.fuel).toBe(18000)
  const turn = flight({ ...straight, normal: 10 })
  expect(turn.run().phase).toBe('late')
  expect(turn.delivered).toEqual(zero)
  expect(turn.ship.fuel).toBe(18000)
  const unsettled = flight({ ...straight, normal: 10, time: 12 })
  expect(unsettled.run().phase).toBe('late')
  expect(unsettled.delivered).toEqual(zero)
  expect(unsettled.ship.fuel).toBeLessThan(18000)
  for (const fuel of [0, 1, 14]) {
    const poor = flight({ ...straight, normal: 10, time: 90 })
    poor.ship.fuel = fuel
    expect(poor.run().phase).toBe('fuel')
    expect(poor.delivered).toEqual(zero)
    if (fuel === 14) expect(poor.ship.fuel).toBeLessThan(fuel)
    else expect(poor.ship.fuel).toBe(fuel)
  }
})

it.each(['cancel', 'hold', 'frame', 'drift', 'upgrade', 'time'] as const)(
  'cuts on %s during thrust',
  (reason) => {
    const f = flight(straight)
    while (f.delivered.z === 0) expect(f.step()).toBe(true)
    const spent = f.ship.fuel
    if (reason === 'cancel') f.guide.cancel()
    if (reason === 'hold') f.ship.hold = 'manual'
    if (reason === 'frame') f.ship.frameId = 'moon'
    if (reason === 'drift') f.ship.angularVelocity.y = 0.1
    if (reason === 'time') f.log.time += 1
    if (reason === 'upgrade') expect(f.guide.plan(f.log.time, tick, 1)).toBeNull()
    expect(f.step()).toBe(false)
    expect(f.ship.fuel).toBe(spent)
    expect(f.guide.stats().error).toBeGreaterThan(9)
    expect(f.guide.stats().phase).toBe(
      reason === 'drift' ? 'drift' : reason === 'time' ? 'late' : 'cancelled',
    )
  },
)

it('reads the attitude afresh when its components are accessors', () => {
  const burning = (attitude: object) => {
    const { ship, guide } = flight(straight)
    // Three.js keeps the components of a quaternion behind accessors.
    Object.assign(ship, { attitude })
    return guide.plan(guide.stats().ignition, tick, 0)?.controls.throttle
  }
  expect(burning(new Quaternion())).toBeGreaterThan(0)
  expect(burning(new Quaternion(0, 1, 0, 0))).toBeUndefined()
  const ship = createShip('earth', circular)
  Object.assign(ship, { hold: 'target', attitude: new Quaternion() })
  const guide = createBurnGuidance(ship, straight, circular, 0)
  expect(guide.plan(0, tick, 0)).not.toBeNull()
})

it('rejects malformed plans, singular planes and mismatched acceptances', () => {
  for (const v of [0, 1e-14, NaN, Infinity]) {
    expect(() => flight(straight, { ...circular, velocity: { x: 1, y: v, z: 0 } })).toThrow(
      RangeError,
    )
  }
  expect(() => flight(straight, { ...circular, position: zero })).toThrow(RangeError)
  expect(() => flight(straight, { ...circular, velocity: zero })).toThrow(RangeError)
  expect(() => flight({ ...straight, normal: 0 })).toThrow(RangeError)
  expect(() => flight({ ...straight, time: NaN })).toThrow(RangeError)
  expect(() => flight({ ...straight, radial: Infinity })).toThrow(RangeError)
  expect(() => flight(straight, circular, 4)).toThrow(RangeError)
  for (const limit of [0, -1, NaN, 1.1])
    expect(() => flight(straight, circular, 0, limit)).toThrow(RangeError)
  const { guide, pilot, ship } = flight(straight)
  const { ignition } = guide.stats()
  expect(() => guide.plan(ignition, 1, 0)).toThrow(RangeError)
  const command = guide.plan(ignition, tick, 0)!
  expect(command.controls.throttle).toBeGreaterThan(0)
  const force = pilot.plan(ship, command.controls, command.target, 0, straight)
  expect(() => guide.plan(ignition, tick, 0)).toThrow()
  expect(() => guide.accept(force, tick * 2)).toThrow(RangeError)
  guide.cancel()
  expect(() => guide.accept(force, 0)).toThrow()
  expect(command.controls.throttle).toBe(0)
})
