import { describe, expect, it } from 'vitest'
import { createThermal } from './thermal'
import type { ThermalSample } from './thermal'

const vacuum = { gas: 'vacuum', density: 0, speed: 7800, sinkK: 300 } as const
const entry = { ...vacuum, gas: 'earth', density: 0.001 } as const
const hot = { temperatureK: 1200, shieldKg: 24, integrity: 1 }
const epsilonSigma = 0.85 * 5.670374419e-8
const flux = 1.74153e-4 * Math.sqrt(entry.density) * 7800 ** 3
const loss = ((flux - epsilonSigma * (1200 ** 4 - 300 ** 4)) * 8) / 20e6

describe('Explorer thermal balance', () => {
  it('keeps vacuum equilibrium and gives zero aerodynamic heating at rest', () => {
    const ship = createThermal()
    const start = { ...ship.stats() }
    const tick = 100_000 / 60
    expect(ship.advance(vacuum, tick, 0)).toEqual(start)
    expect(ship.advance({ ...entry, density: 1.225, speed: 0 }, tick, 0)).toEqual(start)
    const warmed = ship.advance({ ...vacuum, sinkK: 400 }, tick, 0)
    expect(warmed.temperatureK).toBeGreaterThan(300)
    expect(warmed.temperatureK).toBeLessThan(400)
    expect(warmed.radiativeWm2).toBeLessThan(0)
    expect(warmed.shieldKg).toBe(24)
  })

  it('uses the SI square-root density, cubic speed and specified gas', () => {
    const ship = createThermal()
    expect(ship.advance(entry, 0, 0).convectiveWm2).toBeCloseTo(2613453.44518544, 7)
    const thin = { ...entry, density: 0.00025, speed: 3900 }
    const mars = ship.advance({ ...thin, gas: 'mars' }, 0, 0)
    expect(mars.convectiveWm2).toBeCloseTo((flux / 16) * (1.9027 / 1.74153), 8)
    expect(mars.proxy).toBe(false)
    const proxy = ship.advance({ ...thin, gas: 'earth-proxy' }, 0, 0)
    expect(proxy.proxy).toBe(true)
    expect(proxy.convectiveWm2).toBeCloseTo(flux / 16, 8)
    expect(proxy.temperatureK).toBe(300)
  })

  it('matches closed-form dark cooling and integrates damage only down to 1500 K', () => {
    const ship = createThermal({ temperatureK: 1600, shieldKg: 0, integrity: 0.75 })
    const k = epsilonSigma / 80_000
    const duration = 100_000 / 60
    const expected = (1600 ** -3 + 3 * k * duration) ** (-1 / 3)
    const hotSeconds = (1500 ** -3 - 1600 ** -3) / (3 * k)
    const dose = (1500 ** -2 - 1600 ** -2) / (2 * k) - 1500 * hotSeconds
    const end = ship.advance({ ...vacuum, sinkK: 0 }, duration, 0)
    expect(end.temperatureK).toBeCloseTo(expected, 4)
    expect(end.damage).toBeCloseTo(dose / 20_000, 6)
    expect(end.damagePerSecond * duration).toBeCloseTo(end.damage, 14)
    expect(end.integrity).toBeCloseTo(0.75 - dose / 20_000, 6)
    const integrity = end.integrity
    expect(ship.advance(vacuum, duration, 0).integrity).toBe(integrity)
    expect(ship.stats().hullWarning).toBe('')
  })

  it.each([0, 1, 2, 3])(
    'balances latent heat at level %i without repairing the shield',
    (level) => {
      const ship = createThermal(hot)
      const out = ship.advance(entry, 2, level)
      expect(out.temperatureK).toBe(1200)
      expect(out.shieldKgS).toBeCloseTo(loss / (1 + 0.5 * level), 12)
      expect(out.shieldKg).toBe(24 - 2 * out.shieldKgS)
      expect(out.shieldWarning).toBe('ablating')
      expect(out.integrity).toBe(1)
      expect(out.hullWarning).toBe('hot')
      const kg = out.shieldKg
      const cooled = ship.advance(vacuum, 60, 3)
      expect(cooled.temperatureK).toBeLessThan(1200)
      expect(cooled.shieldKgS).toBe(0)
      expect(cooled.shieldKg).toBe(kg)
      expect(hot.shieldKg).toBe(24)
    },
  )

  it('spends only the available mass and applies residual power during the same tick', () => {
    const ship = createThermal({ ...hot, shieldKg: loss / 120 })
    expect(ship.stats().shieldWarning).toBe('low')
    const end = ship.advance(entry, 1 / 60, 0)
    const bare = createThermal({ ...hot, shieldKg: 0 }).advance(entry, 1 / 120, 0)
    expect(end.shieldKgS).toBeCloseTo(loss / 2, 12)
    expect(end.shieldKg).toBe(0)
    expect(end.shieldWarning).toBe('depleted')
    expect(end.temperatureK).toBeGreaterThan(1200)
    expect(end.temperatureK).toBeCloseTo(bare.temperatureK, 10)
    const copy = { ...end }
    const zero = ship.advance(entry, 0, 0)
    expect(zero).toEqual({ ...copy, shieldKgS: 0 })
  })

  it('resolves heating, ablation, exposure and damage across one long interval', () => {
    const single = createThermal().advance(entry, 75, 0)
    const fine = createThermal()
    for (let i = 0; i < 4500; i++) fine.advance(entry, 1 / 60, 0)
    expect(single.shieldKg).toBe(0)
    expect(single.heat).toBe(1)
    expect(single.hullWarning).toBe('damaging')
    expect(single.integrity).toBeGreaterThan(0)
    expect(single.integrity).toBeLessThan(1)
    expect(single.temperatureK).toBeCloseTo(fine.stats().temperatureK, 4)
    expect(single.integrity).toBeCloseTo(fine.stats().integrity, 6)
  })

  // Frozen 960 Hz energy reference from tools/ship/thermal/probe.ts.
  it.each([
    ['earth', 0, 1335.3282, 0, 0.4801197],
    ['earth', 3, 1079.6841, 6.36287, 1],
    ['mars', 0, 442.3861, 24, 1],
  ] as const)('matches a %s pass at level %i through a reload', (gas, level, kelvin, kg, hull) => {
    let ship = createThermal()
    for (let i = 0; i < 7200; i++) {
      const rise = 13 * ((i + 0.5) / 60 - 60) ** 2
      const density =
        gas === 'earth'
          ? 1.225 * Math.exp(-(58_000 + rise) / 8500)
          : 0.016 * Math.exp(-(70_000 + rise) / 11_000)
      const speed = gas === 'earth' ? 7800 : 5500
      ship.advance({ gas, density, speed, sinkK: 300 }, 1 / 60, level)
      if (i === 4200) ship = createThermal(ship.stats())
    }
    const end = ship.advance(vacuum, 120, level)
    expect(end.temperatureK).toBeCloseTo(kelvin, 3)
    expect(end.shieldKg).toBeCloseTo(kg, 5)
    expect(end.integrity).toBeCloseTo(hull, 6)
  })

  it('stays bounded under extreme forcing and preserves destruction through cooling', () => {
    const ship = createThermal()
    const end = ship.advance({ ...entry, speed: 100_000, density: 100 }, 86_400, 3)
    expect(end.temperatureK).toBeCloseTo((end.convectiveWm2 / epsilonSigma + 300 ** 4) ** 0.25, 6)
    expect(end.integrity).toBe(0)
    expect(end.damage).toBe(1)
    expect(end.shieldKg).toBe(0)
    const cooled = ship.advance(vacuum, 86_400, 3)
    expect(cooled.temperatureK).toBeGreaterThanOrEqual(300)
    expect(cooled.temperatureK).toBeLessThan(400)
    expect(cooled.hullWarning).toBe('destroyed')
    expect(cooled.integrity).toBe(0)
    expect(cooled.shieldKg).toBe(0)
    expect(cooled.damage).toBe(0)
  })

  it('rejects malformed states and inputs without changing the last reading', () => {
    for (const patch of [
      { temperatureK: 1201 },
      { temperatureK: -1 },
      { integrity: NaN },
      { shieldKg: 25 },
    ])
      expect(() => createThermal({ ...hot, ...patch })).toThrow(RangeError)
    const ship = createThermal(hot)
    const before = { ...ship.advance(entry, 1, 0) }
    for (const patch of [
      { density: -1 },
      { speed: Infinity },
      { sinkK: NaN },
      { gas: 'vacuum' },
      { gas: 'unknown' },
    ])
      expect(() => ship.advance({ ...entry, ...patch } as ThermalSample, 1, 0)).toThrow(RangeError)
    for (const seconds of [NaN, -1, 86_401])
      expect(() => ship.advance(entry, seconds, 1)).toThrow(RangeError)
    for (const level of [-1, 1.5, 4])
      expect(() => ship.advance(entry, 1, level)).toThrow(RangeError)
    expect(ship.stats()).toEqual(before)
  })
})
