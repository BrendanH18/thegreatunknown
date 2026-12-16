import { expect, it } from 'vitest'
import type { AirReading, Shield, Ship } from '../core/contracts'
import { createPilot, createShield, createShip } from './index'

const zero = { x: 0, y: 0, z: 0 }
const idle = { throttle: 0, pitch: 0, yaw: 0, roll: 0, strafe: 0, lift: 0, surge: 0 }
const full = { ...idle, throttle: 1, strafe: -1, pitch: 1 }
const main = 240_000 / (450 * 9.80665)
const jet = 1500 / (300 * 9.80665)
const tick = 1 / 60
const hot = { temperatureK: 1200, shieldKg: 12, integrity: 0.8 }

function vehicle() {
  return createShip('earth', { position: { ...zero, x: 6771000 }, velocity: { ...zero, y: 7670 } })
}

function air(bodyId: string | null, density: number, speed: number): AirReading {
  const dynamicPa = 0.5 * density * speed ** 2
  return {
    bodyId,
    density,
    speed,
    pressurePa: density * 80000,
    dynamicPa,
    dissipationW: 12 * dynamicPa * speed,
  }
}
const vacuum = air(null, 0, 0)
const entry = air('earth', 0.001, 7800)

it('samples a frozen mass out of order and retires profiles on replan, commit or disposal', () => {
  const ship = vehicle()
  const pilot = createPilot()
  const coast = pilot.plan(ship, idle, zero, 0, null)
  expect(coast.massAt!(100000 / 60)).toBe(24000)
  const controls = { ...full }
  const profile = pilot.plan(ship, controls, zero, 0, null)
  expect(() => coast.massAt!(0)).toThrow()
  controls.throttle = 0
  ship.dryMass = 5976
  ship.fuel = 0
  const flow = main + 3 * jet
  const cutoff = profile.cutoffSeconds!
  expect(cutoff).toBeCloseTo(18000 / flow, 11)
  for (const t of [cutoff + 1, cutoff, tick, cutoff / 2, 0, tick])
    expect(profile.massAt!(t)).toBeCloseTo(6000 + Math.max(0, 18000 - t * flow), 9)
  for (const t of [-1, Infinity, NaN]) expect(() => profile.massAt!(t)).toThrow(RangeError)
  const dry = pilot.plan(ship, full, zero, 0, null)
  expect(dry.massAt!(0)).toBe(5976)
  expect(dry.massAt!(tick)).toBe(5976)
  expect(() => profile.massAt!(0)).toThrow()
  pilot.commit(ship, 0)
  expect(() => dry.massAt!(0)).toThrow()
  const last = pilot.plan(ship, idle, zero, 0, null)
  expect(() => dry.massAt!(0)).toThrow()
  pilot.dispose()
  expect(() => last.massAt!(0)).toThrow()
})

it('tracks exhaustion before, at and after the steering pulse, including pure torque', () => {
  const pilot = createPilot()
  const ship = vehicle()
  ship.hold = 'damp'
  const torque = 2 * jet
  for (const throttle of [0, 1]) {
    const linear = throttle * main
    for (const fuel of [(linear + torque) / 2, linear + torque, 2 * (linear + torque)]) {
      ship.angularVelocity.x = 0.25 // Exactly one second of full damping.
      ship.fuel = fuel
      const before = structuredClone(ship)
      const p = pilot.plan(ship, { ...idle, throttle }, zero, 0, null)
      const end = fuel <= linear + torque ? fuel / (linear + torque) : (fuel - torque) / linear
      expect(p.cutoffSeconds).toBeCloseTo(end, 12)
      for (const t of [0, 0.25, 0.5, 1, 1.25, 10]) {
        const spent = linear * t + torque * Math.min(1, t)
        expect(p.massAt!(t)).toBeCloseTo(6000 + Math.max(0, fuel - spent), 11)
      }
      if (Number.isFinite(end)) expect(p.massAt!(p.cutoffSeconds!)).toBe(6000)
      expect(ship).toEqual(before)
      const accepted = p.massAt!(1.25)
      pilot.commit(ship, 1.25)
      expect(ship.dryMass + ship.fuel).toBe(accepted)
      expect(() => p.massAt!(1.25)).toThrow()
    }
  }
})

it.each(['earth', 'mars', 'titan'])('limits incident power in rarefied %s gas only', (body) => {
  const shield = createShield()
  const k = body === 'mars' ? 1.9027e-4 : 1.74153e-4
  const crossover = (2 * k) ** 2
  for (const density of [crossover / 4, crossover, crossover * 4]) {
    const sample = air(body, density, 8000)
    const r = shield.trial(sample, tick, 0)
    expect(r.proxy).toBe(body === 'titan')
    const incident = sample.dynamicPa * sample.speed
    expect(r.convectiveWm2).toBeCloseTo(density <= crossover ? incident : incident / 2, 8)
    expect(r.convectiveWm2 * 8).toBeLessThan(sample.dissipationW)
  }
})

it('discards replaced, cancelled and invalid candidates without exposing their readings', () => {
  const shield = createShield(hot)
  const stable = shield.read()
  const before = { ...stable }
  const severe = air('earth', 1, 50000)
  const rejected = shield.trial(severe, tick, 0)
  expect(rejected.shieldKg).toBe(0)
  expect(rejected.integrity).toBeLessThan(hot.integrity)
  expect(shield.read()).toBe(stable)
  expect(shield.stats()).toEqual(before)
  expect(shield.trial(vacuum, 0, 3)).toMatchObject({ ...hot, damage: 0, shieldKgS: 0 })
  shield.commit()
  expect(shield.read()).toMatchObject(hot)
  const committed = { ...shield.read() }
  shield.trial(severe, tick, 0)
  shield.cancel()
  shield.cancel()
  expect(() => shield.commit()).toThrow()
  for (const patch of [
    { bodyId: '' },
    { bodyId: null },
    { speed: Infinity },
    { density: -1 },
    { pressurePa: -1 },
    { dynamicPa: NaN },
    { dissipationW: Infinity },
  ]) {
    shield.trial(entry, tick, 0)
    expect(() => shield.trial({ ...entry, ...patch }, tick, 0)).toThrow(RangeError)
    expect(() => shield.commit()).toThrow()
  }
  expect(() => shield.trial(entry, -1, 0)).toThrow(RangeError)
  expect(() => shield.trial(entry, tick, 4)).toThrow(RangeError)
  expect(shield.read()).toEqual(committed)
  shield.trial(entry, tick, 0)
  shield.dispose()
  expect(() => shield.commit()).toThrow()
  expect(() => shield.trial(entry, tick, 0)).toThrow()
})

// Model the root boundary with the public factories. Never copy a candidate
// to the ship or persist it before both trials have been accepted.
function sync(ship: Ship, shield: Shield) {
  const { shieldKg, heat, integrity } = shield.read()
  ship.dryMass = 5976 + shieldKg
  ship.heat = heat
  ship.integrity = integrity
}

it('rolls back a powered attempt then charges each reservoir once at a partial event', () => {
  const ship = vehicle()
  const pilot = createPilot()
  const shield = createShield(hot)
  sync(ship, shield)
  pilot.refresh(ship, 0)
  const before = structuredClone(ship)
  const profile = pilot.plan(ship, full, zero, 0, null)
  shield.trial(entry, tick, 0)
  expect(() => pilot.commit(ship, NaN)).toThrow()
  shield.cancel()
  pilot.commit(ship, 0)
  expect(ship).toEqual(before)
  expect(shield.read()).toMatchObject(hot)
  expect(() => profile.massAt!(0)).toThrow()
  const next = pilot.plan(ship, full, zero, 0, null)
  const h = tick / 4
  shield.trial(entry, tick, 0)
  const sample = { ...entry }
  shield.trial(sample, h, 0)
  Object.assign(sample, vacuum)
  const fuel = before.fuel - (main + 3 * jet) * h
  const q = 1.74153e-4 * Math.sqrt(entry.density) * entry.speed ** 3
  const loss = ((q - 0.85 * 5.670374419e-8 * (1200 ** 4 - 300 ** 4)) * 8 * h) / 20e6
  expect(next.massAt!(h)).toBeCloseTo(before.dryMass + fuel, 10)
  expect(ship).toEqual(before)
  pilot.commit(ship, h)
  shield.commit()
  sync(ship, shield)
  pilot.refresh(ship, 0)
  expect(ship.fuel).toBeCloseTo(fuel, 10)
  expect(ship.dryMass).toBeCloseTo(before.dryMass - loss, 10)
  expect(ship.deltaV).toBeCloseTo(450 * 9.80665 * Math.log1p(fuel / (before.dryMass - loss)), 10)
  expect(() => shield.commit()).toThrow()
  expect(() => pilot.commit(ship, h)).toThrow()
  expect(pilot.plan(ship, idle, zero, 0, null).massAt!(0)).toBe(ship.dryMass + ship.fuel)
})

it('retains partial material over upgrades, long vacuum coasts and a detached checkpoint', () => {
  const ship = vehicle()
  const shield = createShield(hot)
  const pilot = createPilot()
  const first = shield.trial(entry, tick, 0).shieldKgS
  shield.commit()
  const remaining = shield.read().shieldKg
  const upgraded = shield.trial(entry, tick, 3)
  expect(upgraded.shieldKgS).toBeCloseTo(first / 2.5, 10)
  expect(upgraded.shieldKg).toBeLessThan(remaining)
  shield.commit()
  const kg = shield.read().shieldKg
  for (let i = 0; i < 180; i++) {
    shield.trial(vacuum, 100000 / 60, 3)
    shield.commit()
  }
  expect(shield.read().temperatureK).toBeCloseTo(300, 4)
  expect(shield.read()).toMatchObject({ shieldKg: kg, integrity: hot.integrity })
  sync(ship, shield)
  pilot.refresh(ship, 2)
  const saved = structuredClone({ ship, shieldKg: kg, temperatureK: shield.read().temperatureK })
  const restored = createShield({ ...saved, integrity: saved.ship.integrity })
  sync(saved.ship, restored)
  pilot.refresh(saved.ship, 2)
  expect(saved.ship).toEqual(ship)
  expect(restored.trial(entry, tick, 3)).toEqual(shield.trial(entry, tick, 3))
})

it('never grants an emergency refill or heals exposed hull on load, upgrade or cooling', () => {
  const ship = vehicle()
  const pilot = createPilot()
  ship.fuel = 0
  const shield = createShield({ temperatureK: 1800, shieldKg: 0, integrity: 0.6 })
  shield.trial(vacuum, tick, 0)
  shield.commit()
  sync(ship, shield)
  expect(ship.integrity).toBeLessThan(0.6)
  expect(ship.heat).toBe(1)
  const { temperatureK, shieldKg } = shield.read()
  const restored = createShield({ temperatureK, shieldKg, integrity: ship.integrity })
  expect(restored.read().temperatureK).toBeGreaterThan(1500)
  const warp = 100000 / 60
  restored.trial(vacuum, warp, 3)
  restored.commit()
  expect(restored.read().integrity).toBeLessThan(ship.integrity)
  sync(ship, restored)
  pilot.refresh(ship, 3)
  const dry = pilot.plan(ship, full, zero, 3, null)
  expect(dry.massAt!(warp)).toBe(5976)
  expect(dry.active).toBe(false)
  pilot.commit(ship, warp)
  expect(ship).toMatchObject({ dryMass: 5976, fuel: 0, deltaV: 0 })
  const dead = createShield({ temperatureK: 1800, shieldKg: 0, integrity: 0.00001 })
  dead.trial(vacuum, tick, 3)
  dead.commit()
  expect(dead.read().hullWarning).toBe('destroyed')
  expect(dead.trial(vacuum, warp, 3).integrity).toBe(0)
  expect(() => createShield({ ...hot, temperatureK: 1201 })).toThrow(RangeError)
})
