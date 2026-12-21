import { expect, it, vi } from 'vitest'
import type { ShieldState } from '../core/contracts'
import { createOrbitStepper } from '../physics'
import { createPilot, createShip } from '../ship'
import { solarSystem } from '../universe'
import { arrivalTime } from './arrival'
import { createTicks } from './ticks'

const system = solarSystem()
const dt = 1 / 60
const intact = { temperatureK: 300, shieldKg: 24, integrity: 1 }
const top = system.bodies.find((v) => v.id === 'earth')!.atmosphere!.top

function drop(
  height: number,
  radial: number,
  east = 7700,
  thermal: ShieldState = intact,
  id = 'earth',
) {
  const body = system.bodies.find((b) => b.id === id)!
  const stepper = () => createOrbitStepper(system, { height: () => 0 })
  const sim = stepper()
  const ship = createShip(id, {
    position: { x: body.radius + height, y: 0, z: 0 },
    velocity: { x: radial, y: east, z: 0 },
  })
  ship.dryMass = 5976 + thermal.shieldKg
  ship.heat = Math.max(0, Math.min(1, (thermal.temperatureK - 300) / 1200))
  ship.integrity = thermal.integrity
  const pilot = createPilot()
  const t = createTicks(ship, arrivalTime, sim, stepper(), pilot, 0, undefined, thermal)
  return { t, ship, pilot, body, sim }
}

it('ends an analytic coast at the air boundary and brakes before the first gas step', () => {
  const { t } = drop(top + 4100, -350)
  expect(t.warp(100000)).toBe(true)
  t.tick(dt, 0)
  expect(t.stats().reason).toBe('atmosphere')
  expect(t.stats().accepted).toBeGreaterThan(8)
  expect(t.entry.sample().bodyId).toBeNull()
  expect(t.entry.read().temperatureK).toBe(300)
  expect(t.nav.warp).toBe(1)
  expect(t.nav.rails).toBe(false)
  for (const u of [0.001, 0.75, 0.999999]) expect(t.present(u).altitude).toBeGreaterThan(top)
  t.tick(dt, 0)
  expect(t.entry.sample().bodyId).toBe('earth')
  expect(t.entry.read().temperatureK).toBeGreaterThan(300)
  expect(t.warp(100000)).toBe(false)
  expect(t.stats().accepted).toBe(dt)
  t.dispose()
})

it('splits a powered crossing and debits only accepted time before heating', () => {
  const { t, ship } = drop(top + 1, -200)
  t.nav.controls.throttle = 1
  const rate = 240000 / (450 * 9.80665)
  t.tick(dt, 0)
  const elapsed = t.stats().accepted
  expect(elapsed).toBeCloseTo(0.005, 6)
  expect(ship.fuel).toBeCloseTo(18000 - rate * elapsed, 9)
  expect(t.entry.sample().bodyId).toBeNull()
  t.tick(dt, 0)
  expect(ship.fuel).toBeCloseTo(18000 - rate * (elapsed + dt), 9)
  expect(t.entry.sample().pressurePa).toBeGreaterThan(0)
  expect(t.entry.read().convectiveWm2).toBeGreaterThan(1000)
  t.dispose()
})

it('limits each atmospheric request, accounts for ablation once and refreshes the rocket equation', () => {
  const state = { ...intact, temperatureK: 1200 }
  const { t, ship } = drop(40_000, -200, 7800, state)
  expect(t.warp(2)).toBe(false)
  t.nav.controls.throttle = 1
  t.tick(1, 0, 2)
  const r = t.entry.read()
  const a = t.entry.sample()
  expect(t.stats().accepted).toBe(dt)
  expect(r.temperatureK).toBe(1200)
  expect(a.dynamicPa).toBeCloseTo(0.5 * a.density * a.speed ** 2, 6)
  expect(a.dissipationW).toBeCloseTo(a.dynamicPa * 12 * a.speed, 4)
  const lost = ((r.convectiveWm2 - r.radiativeWm2) * 8 * dt) / 40_000_000
  expect(lost).toBeGreaterThan(0)
  expect(ship.dryMass).toBeCloseTo(6000 - lost, 10)
  expect(r.shieldKg).toBeCloseTo(24 - lost, 10)
  expect(ship.deltaV).toBeCloseTo(450 * 9.80665 * Math.log1p(ship.fuel / ship.dryMass), 10)
  const before = structuredClone({ ship, r, a })
  t.pause(true)
  for (let i = 0; i < 5; i++) {
    t.tick(dt, 0, 3)
    t.present(0.75)
  }
  expect({ ship, r: t.entry.read(), a: t.entry.sample() }).toEqual(before)
  t.dispose()
})

it('rolls back both a rejected thermal level and invalid post-trial sampling without debiting the ship', () => {
  const { t, ship, sim } = drop(41000, -200, 7800, { ...intact, temperatureK: 1200 })
  t.nav.controls.throttle = 1
  t.tick(dt, 0)
  const before = structuredClone({
    ship,
    r: t.entry.read(),
    a: t.entry.sample(),
    time: t.current().time,
  })
  const sample = sim.sample
  vi.spyOn(sim, 'sample')
    .mockImplementationOnce(() => {
      throw new Error('Sample rejected')
    })
    .mockImplementation(sample)
  expect(() => t.tick(dt, 0)).toThrow('Sample rejected')
  expect(() => t.tick(dt, 0, 5)).toThrow('Invalid thermal')
  expect({ ship, r: t.entry.read(), a: t.entry.sample(), time: t.current().time }).toEqual(before)
  t.tick(dt, 0)
  expect(ship.fuel).toBeCloseTo(before.ship.fuel - (240000 / (450 * 9.80665)) * dt, 9)
  expect(t.stats().ticks).toBe(2)
  t.dispose()
})

it('continues to cool above the open top without charging gas drag', () => {
  const { t } = drop(top - 0.75, 200, 7700, { ...intact, temperatureK: 1100 })
  t.tick(dt, 0)
  expect(t.stats().reason).toBe('atmosphere')
  expect(t.entry.sample().bodyId).toBe('earth')
  const hot = t.entry.read().temperatureK
  t.tick(dt, 0)
  expect(t.entry.sample().bodyId).toBeNull()
  expect(t.entry.read().temperatureK).toBeLessThan(hot)
  expect(t.warp(10)).toBe(true)
  t.dispose()
})

it('uses the labelled thermal proxy only outside Earth and Mars', () => {
  for (const id of ['earth', 'mars', 'titan']) {
    const { t } = drop(60_000, -10, 2000, intact, id)
    t.tick(dt, 0)
    expect(t.entry.sample().bodyId).toBe(id)
    expect(t.entry.read().proxy).toBe(id === 'titan')
    t.dispose()
  }
})

it('locks a destroyed ship even after closing a panel and distinguishes mean-surface contact', () => {
  const { t, ship } = drop(50_000, -200, 7800, { temperatureK: 2400, shieldKg: 0, integrity: 1e-6 })
  t.tick(dt, 0)
  expect(t.stats().accepted).toBeCloseTo((1e-6 * 20000) / 900, 7)
  expect(t.destroyed).toBe(true)
  expect(t.endCause).toBe('Hull destroyed by heating')
  expect(t.entry.read()).toMatchObject({ integrity: 0, hullWarning: 'destroyed' })
  expect(ship.integrity).toBe(0)
  expect(t.contact).toBe(false)
  expect(t.warp(2)).toBe(false)
  t.pause(false)
  t.tick(dt, 0)
  expect(t.nav.paused).toBe(true)
  expect(t.stats().ticks).toBe(1)
  t.dispose()
  const { t: s } = drop(0.05, -20, 2)
  s.tick(dt, 0)
  expect(s.contact).toBe(true)
  expect(s.destroyed).toBe(false)
  expect(s.stats().accepted).toBeLessThan(dt)
  expect(s.ship.landed).toBe(false)
  expect(s.nav.paused).toBe(true)
  s.dispose()
})

it('stops at the first failing fraction of the cooling step and charges each interval once', () => {
  const { t, ship, pilot } = drop(400000, 0, 7670, {
    temperatureK: 2400,
    shieldKg: 0,
    integrity: 0.02,
  })
  const commit = vi.spyOn(pilot, 'commit')
  const heat = vi.spyOn(t.entry, 'commit')
  let elapsed = 0
  for (let i = 0; i < 28 && !t.destroyed; i++) {
    expect(t.warp(100000)).toBe(false)
    t.tick(dt, 0)
    expect(t.stats().accepted).toBeLessThanOrEqual(dt)
    elapsed += t.stats().accepted
    expect(t.current().time).toBe(arrivalTime + elapsed)
    expect(t.nav.warp).toBe(1)
  }
  expect(elapsed).toBeCloseTo(0.44664835, 6)
  expect(t.stats().accepted).toBeLessThan(dt)
  expect(t.stats().ticks).toBe(27)
  expect(commit).toHaveBeenCalledTimes(27)
  expect(heat).toHaveBeenCalledTimes(27)
  expect(t.destroyed).toBe(true)
  expect(t.entry.read().temperatureK).toBeLessThan(2400)
  expect(t.entry.sample().bodyId).toBeNull()
  expect(ship.fuel).toBe(18000)
  t.dispose()
})

it.each([2, 1000, 100000])(
  'refuses %d× through a hot exit and never resumes it implicitly',
  (rate) => {
    const initial = { temperatureK: 1500.4, shieldKg: 0, integrity: 0.9 }
    const { t } = drop(top - 0.75, 200, 7700, initial)
    const { t: control } = drop(top - 0.75, 200, 7700, initial)
    let vacuum = 0
    for (let i = 0; i < 30; i++) {
      if (t.inGas() || t.entry.read().temperatureK > 1500) expect(t.warp(rate)).toBe(false)
      t.tick(dt, 0)
      control.tick(dt, 0)
      if (!i) expect(t.stats().reason).toBe('atmosphere')
      if (!t.inGas() && t.entry.read().temperatureK > 1500) vacuum++
      expect(t.nav.warp).toBe(1)
      expect(t.nav.rails).toBe(false)
      expect(t.stats()).toEqual(control.stats())
      expect(t.entry.read()).toEqual(control.entry.read())
      expect(t.current().time).toBe(control.current().time)
      expect(t.ship).toEqual(control.ship)
    }
    expect(vacuum).toBeGreaterThan(1)
    expect(t.entry.read().temperatureK).toBeLessThan(1500)
    expect(t.ship.integrity).toBeLessThan(initial.integrity)
    expect(t.warp(rate)).toBe(true)
    t.dispose()
    control.dispose()
  },
)

it('uses restored temperature before a trial, even with stale warp or saturated heat', () => {
  const { t, sim, ship } = drop(400000, 0, 7670, {
    temperatureK: 1500.01,
    shieldKg: 0,
    integrity: 0.9,
  })
  expect(t.entry.read().damage).toBe(0)
  expect(t.inGas()).toBe(false)
  expect(ship.heat).toBe(1)
  expect(t.warp(100000)).toBe(false)
  t.nav.warp = 100000
  t.nav.rails = true
  const advance = vi.spyOn(sim, 'advance')
  t.tick(1, 0)
  expect(advance.mock.calls[0]!.slice(4, 6)).toEqual([dt, false])
  expect(t.stats().accepted).toBe(dt)
  expect(t.stats().warpDrops).toBe(1)
  expect(t.nav.rails).toBe(false)
  expect(t.nav.warp).toBe(1)
  expect(t.entry.read().damage).toBeGreaterThan(0)
  expect(t.entry.read().temperatureK).toBeLessThan(1500)
  expect(t.warp(100000)).toBe(true)
  t.dispose()
})

it.each([
  [300, 24],
  [1200, 8],
  [1499.99, 0],
  [1500, 0],
])('preserves safe vacuum warp at %d K with %d kg', (temperatureK, shieldKg) => {
  const { t, ship } = drop(400000, 0, 7670, { temperatureK, shieldKg, integrity: 0.44 })
  expect(t.warp(100000)).toBe(true)
  t.tick(dt, 0)
  expect(t.stats().accepted).toBe(dt * 100000)
  expect(t.nav.rails).toBe(true)
  expect(ship.integrity).toBe(0.44)
  expect(ship.dryMass).toBe(5976 + shieldKg)
  t.dispose()
})

it('matches the thermal owner at 1500 K and both adjacent doubles on reload', () => {
  const ulp = 2 ** -42
  for (const offset of [-ulp, 0, ulp]) {
    const { t } = drop(400000, 0, 7670, {
      temperatureK: 1500 + offset,
      shieldKg: 0,
      integrity: 0.7,
    })
    const warning = t.entry.read().hullWarning
    expect(warning).toBe(offset > 0 ? 'damaging' : 'hot')
    expect(t.warp(1000)).toBe(warning !== 'damaging')
    t.dispose()
  }
})

it('keeps a shorter powered interval, cancels rejected heat and never bills unused warp', () => {
  const { t, ship } = drop(400000, 0, 7670, { temperatureK: 1800, shieldKg: 0, integrity: 0.9 })
  const before = structuredClone(ship)
  t.nav.controls.throttle = 1
  expect(() => t.tick(dt, 0, 5)).toThrow('Invalid thermal')
  expect(ship).toEqual(before)
  expect(t.warp(1000)).toBe(false)
  t.tick(dt / 2, 0)
  expect(t.current().time).toBe(arrivalTime + dt / 2)
  expect(ship.fuel).toBeCloseTo(before.fuel - ((240000 / (450 * 9.80665)) * dt) / 2, 10)
  expect(ship.integrity).toBeLessThan(before.integrity)
  expect(ship.dryMass).toBe(5976)
  t.dispose()
})

it('retains the accepted analytic preview when a later numerical trial is rejected', () => {
  const { t } = drop(top + 4100, -350)
  expect(t.warp(100000)).toBe(true)
  t.tick(dt, 0)
  const last = structuredClone(t.present(0.999999).ship.position)
  expect(() => t.tick(dt, 0, -1)).toThrow('Invalid thermal')
  expect(t.present(0.999999).ship.position).toEqual(last)
  expect(t.stats().ticks).toBe(1)
  t.dispose()
})
