import { expect, it } from 'vitest'
import { createPilot, createShip } from './index'
import { createLocalForce } from './localForce'
import { createDescent } from './descent'

const zero = { x: 0, y: 0, z: 0 }
const identity = { ...zero, w: 1 }
const idle = { throttle: 0, pitch: 0, yaw: 0, roll: 0, strafe: 0, lift: 0, surge: 0 }
const full = { ...idle, throttle: 1 }
const fixture = () => createShip('moon', { position: zero, velocity: zero })
const dt = 1 / 60
const jetVe = 300 * 9.80665
const mainVe = 450 * 9.80665

it('splits main and both RCS circuits, including a retry before the final cutoff', () => {
  const ship = fixture()
  const local = createLocalForce(ship)
  const c = { ...full, pitch: 1, lift: -1 }
  const flow = 240000 / mainVe + 4500 / jetVe
  ship.fuel = flow / 128
  const reference = structuredClone(ship)
  const pilot = createPilot()
  for (const accept of [1 / 512, dt]) {
    const id = local.plan(c, zero, 0)
    const profile = pilot.plan(reference, c, zero, 0, null)
    const burn = local.sample(id, 0, dt, identity)
    const end = burn.end
    expect(end).toBe(profile.cutoffSeconds)
    expect(burn.kg).toBeCloseTo(6000 + ship.fuel / 2, 11)
    expect(burn.force).toEqual({ x: 0, y: -1500, z: -240000 })
    expect(burn.torque).toEqual({ x: 9000, y: 0, z: 0 })
    const coast = local.sample(id, end, dt, identity)
    expect(coast).toEqual({ end: dt, seconds: dt - end, kg: 6000, force: zero, torque: zero })
    expect(local.sample(id, 0, Math.min(accept, end), identity).kg).toBeCloseTo(
      6000 + ship.fuel - (flow * Math.min(accept, end)) / 2,
      11,
    )
    const fuel = ship.fuel
    local.commit(id, accept)
    pilot.commit(reference, accept)
    expect(ship.fuel).toBe(Math.max(0, fuel - flow * accept))
    expect(ship.fuel).toBe(reference.fuel)
    expect(ship.deltaV).toBe(reference.deltaV)
  }
  expect(reference.angularVelocity.x).toBe(0.25 / 128)
  expect(ship.angularVelocity).toEqual(zero)
  expect(ship.fuel).toBe(0)
  const dry = local.plan(c, zero, 0)
  expect(local.sample(dry, 0, dt, identity)).toEqual({
    end: dt,
    seconds: dt,
    kg: 6000,
    force: zero,
    torque: zero,
  })
  local.commit(dry, dt)
  expect(local.stats().lastFuelKg).toBe(0)
  pilot.dispose()
})

it('charges opposed nozzles with zero net force and runs out on a torque-only pulse', () => {
  const ship = fixture()
  const local = createLocalForce(ship)
  const id = local.plan({ ...idle, surge: -1, throttle: 1 / 160 }, zero, 0)
  expect(local.sample(id, 0, dt, identity).force).toEqual(zero)
  local.commit(id, dt)
  expect(local.stats().lastFuelKg).toBeCloseTo(1500 * dt * (1 / mainVe + 1 / jetVe), 11)
  ship.hold = 'damp'
  ship.angularVelocity.z = -0.001
  const torque = (36000 * 0.001) / dt
  ship.fuel = ((torque / (3 * jetVe)) * dt) / 2
  const damping = local.plan(idle, zero, 0)
  const pulse = local.sample(damping, 0, dt, identity)
  expect(pulse.torque.z).toBeCloseTo(torque, 11)
  expect(pulse.end).toBeCloseTo(dt / 2, 15)
  expect(local.sample(damping, pulse.end, dt, identity).torque).toEqual(zero)
  local.commit(damping, dt)
  expect(ship.fuel).toBe(0)
})

it('freezes commands, resamples rotating axes and preserves a contact correction on commit', () => {
  const ship = fixture()
  const local = createLocalForce(ship)
  const controls = { ...full, strafe: 1, roll: 1 }
  const id = local.plan(controls, zero, 0)
  controls.throttle = controls.strafe = controls.roll = 0
  expect(local.sample(id, 0, dt, identity).force.z).toBe(-240000)
  // A quarter turn about north maps +Z east and +X down.
  const q = { ...zero, y: Math.SQRT1_2, w: Math.SQRT1_2 }
  const second = local.sample(id, dt / 2, dt, q)
  expect(second.force.x).toBeCloseTo(-240000, 9)
  expect(second.force.z).toBeCloseTo(-1500, 9)
  expect(second.torque.x).toBeCloseTo(9000, 10)
  expect(second.torque.z).toBeCloseTo(0, 10)
  ship.position.z = 8
  ship.velocity.z = 0.05
  ship.angularVelocity.x = 0.02
  ship.attitude = q
  ship.landed = true
  const before = structuredClone(ship)
  local.commit(id, dt * 0.7)
  const fuel = before.fuel - (240000 / mainVe + 4500 / jetVe) * dt * 0.7
  expect(ship).toEqual({ ...before, fuel, deltaV: mainVe * Math.log1p(fuel / 6000) })
  expect(() => local.commit(id, dt)).toThrow()
  expect(() => local.sample(id, 0, dt, identity)).toThrow()
})

it.each(['target', 'prograde', 'retrograde', 'damp'] as const)(
  'matches C206 steering in %s, through manual override and a partial final tick',
  (hold) => {
    const ship = fixture()
    ship.hold = hold
    ship.velocity.y = 12
    ship.angularVelocity = { x: 0.001, y: -0.003, z: 0.0005 }
    ship.attitude = { x: 0.5, y: -0.5, z: 0.5, w: 0.5 }
    const target = { x: -1, y: 0, z: 0 }
    const pilot = createPilot()
    const local = createLocalForce(ship)
    for (const pitch of [0, -0.5]) {
      ship.fuel = 0.002
      const c = { ...idle, pitch, surge: 1 }
      const reference = structuredClone(ship)
      const profile = pilot.plan(reference, c, target, 2, null)
      const id = local.plan(c, target, 2)
      const part = local.sample(id, 0, dt, identity)
      expect(local.stats().assisting).toBe(pitch === 0)
      expect(part.end).toBeLessThan(dt)
      expect(part.end).toBe(profile.cutoffSeconds)
      const t = part.end / 2
      pilot.commit(reference, t)
      for (const k of ['x', 'y', 'z'] as const) {
        expect(ship.angularVelocity[k] + (part.torque[k] * t) / 36000).toBeCloseTo(
          reference.angularVelocity[k],
          15,
        )
      }
      local.commit(id, t)
      expect(ship.fuel).toBe(reference.fuel)
      expect(ship.deltaV).toBe(reference.deltaV)
    }
    pilot.dispose()
  },
)

it('accepts four-pad landing commands in a tilted patch and cuts at contact', () => {
  const ship = fixture()
  ship.hold = 'target'
  // ENU -> parent cycles X to Y, Y to Z, Z to X. Ship is tail down.
  const enu = { x: 0.5, y: 0.5, z: 0.5, w: 0.5 }
  const tailDown = { ...zero, x: 1, w: 0 }
  ship.attitude = { x: 0.5, y: 0.5, z: -0.5, w: -0.5 }
  const ground = { enu, gravity: 1.62, clearance: 0.002, velocity: { x: 0.1, y: 0, z: -0.35 } }
  const guide = createDescent(ship)
  guide.activate({ mode: 'land' })
  const command = guide.plan(ground, idle, 0)!
  const local = createLocalForce(ship)
  const id = local.plan(command.controls, command.target, 0)
  const sample = local.sample(id, 0, dt, tailDown)
  expect(sample.force.z).toBeCloseTo(240000 * command.controls.throttle, 8)
  expect(sample.force.z).toBeGreaterThan(24000 * ground.gravity)
  expect(sample.torque.y).toBeCloseTo(-9000, 8)
  const accepted = 0.0057
  local.commit(id, accepted)
  expect(local.stats().lastFuelKg).toBeCloseTo(
    (sample.force.z / mainVe + 3000 / jetVe) * accepted,
    11,
  )
  ground.clearance = 0
  expect(guide.plan(ground, idle, 0)).toBeNull()
  expect(guide.stats().phase).toBe('contact')
})

it('rejects stale, invalid and overlong work without a debit', () => {
  const ship = fixture()
  const before = structuredClone(ship)
  const local = createLocalForce(ship)
  const a = local.plan(full, zero, 0)
  local.abort(a)
  expect(() => local.commit(a, dt)).toThrow()
  const b = local.plan(full, zero, 0)
  const id = local.plan(idle, zero, 0)
  expect(() => local.commit(b, dt)).toThrow()
  for (const t of [NaN, Infinity, -1, dt + 1e-9]) {
    expect(() => local.sample(id, 0, t, identity)).toThrow(RangeError)
    expect(() => local.commit(id, t)).toThrow(RangeError)
  }
  expect(() => local.sample(id, 0, dt, { ...zero, w: 0 })).toThrow(RangeError)
  expect(local.sample(id, 0, dt, identity).kg).toBe(24000)
  local.commit(id, 0)
  const c = local.plan(full, zero, 0)
  expect(() => local.plan({ ...idle, pitch: NaN }, zero, 1)).toThrow(RangeError)
  expect(() => local.commit(c, dt)).toThrow()
  expect(() => local.plan(full, zero, 4)).toThrow(RangeError)
  expect(ship).toEqual(before)
  const d = local.plan(full, zero, 0)
  ship.fuel -= 1
  expect(() => local.commit(d, dt)).toThrow()
  expect(ship.fuel).toBe(17999)
})
