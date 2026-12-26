import { expect, test } from 'vitest'
import { solarSystem } from '../universe'
import { runEntry } from './entry.fixture'
import type { EntryCase } from './entry.fixture'

const earth = solarSystem().bodies.find((b) => b.id === 'earth')!
const pass: EntryCase = {
  id: 'earth',
  path: { eastMps: 9500, radialMps: -600 },
  level: 0,
  fuelKg: 2675,
  thrustN: 0,
  initial: { temperatureK: 300, integrity: 1, shieldKg: 24 },
}

test('sixty seconds outside the gas agrees with a single circular coast', () => {
  const a = runEntry({ ...pass, path: 'coast' })
  expect(a.event).toBe('coast')
  expect(a.steps).toBe(3600)
  expect(a.peakPa + a.convectiveJ + a.radiatedJ + a.dissipatedJ + a.lostKg).toBe(0)
  expect(a.temperatureK).toBe(300)
  expect(a.end.energy).toBeCloseTo(a.start.energy, 5)
  const r = earth.radius + 400_000
  // Initial equatorial radius has zero y. East projects onto y by cos(pole latitude to y).
  const angle = 60 * Math.sqrt(earth.mu / r ** 3)
  expect(a.state.position.y).toBeCloseTo(
    r * Math.hypot(earth.pole.x, earth.pole.z) * Math.sin(angle),
    5,
  )
})

test.each(['midpoint', 'trapezoid', 'split'] as const)(
  '%s closes separate work and heat ledgers at outbound cutoff',
  (order) => {
    const a = runEntry(pass, 60, order)
    expect(a.event).toBe('exit')
    expect(a.height).toBeCloseTo(earth.atmosphere!.top, 5)
    expect(a.minHeightM).toBeCloseTo(79_522, -1)
    const { position: p, velocity: v } = a.state
    expect(p.x * v.x + p.y * v.y + p.z * v.z).toBeGreaterThan(0)
    expect(a.lastSeconds).toBeLessThan(1 / 60)
    expect(a.startKg).toBe(8675)
    expect(a.endKg).toBe(8651)
    expect(a.fuelKg).toBe(pass.fuelKg)
    expect(a.latentJ).toBe(480e6)
    expect(a.integrity).toBeCloseTo(0.62803, 4)
    expect(a.peakDragG).toBeCloseTo(0.57408, 4)
    expect(a.end.apoapsis!).toBeLessThan(a.start.apoapsis!)
    expect(a.end.energy - a.start.energy).toBeCloseTo(-6.30554e6, -2)
    expect(Math.abs(a.shedJ)).toBeGreaterThan(1e8)
    expect(Math.abs(a.shedSpinJ)).toBeGreaterThan(1e7)
    expect(a.endKg * a.end.energy + a.shedJ - a.startKg * a.start.energy).toBeCloseTo(
      a.inertialJ,
      0,
    )
    expect(Math.abs(a.dissipationErrorJ)).toBeLessThan(0.1)
    expect(a.dissipatedJ).toBeGreaterThan(30 * a.convectiveJ)
    expect(a.convectiveJ - a.radiatedJ - a.latentJ - a.storedJ).toBeCloseTo(0, -1)
    expect(a.doseKs).toBeCloseTo((1 - a.integrity) * 20_000, 2)
  },
)

test('simultaneous failure search shortens the very first heat and drag interval, including signed co-rotation', () => {
  for (const eastMps of [9500, -9500]) {
    const a = runEntry({
      ...pass,
      path: { eastMps, radialMps: -600 },
      initial: { temperatureK: 2000, shieldKg: 0, integrity: 0.000025 },
    })
    expect(a.event).toBe('destroyed')
    expect(a.steps).toBe(1)
    expect(a.seconds).toBeCloseTo(0.001, 7)
    expect(a.doseKs).toBeCloseTo(0.5, 8)
    // Independent top-of-air estimate over ~60 cm of descent.
    const { top, density, scaleHeight } = earth.atmosphere!
    const rho = density * Math.exp(-(top - 300 * a.seconds) / scaleHeight)
    const u = Math.hypot(eastMps - earth.spinRate * (earth.radius + top), 600)
    const q = (rho * u * u) / 2
    expect(a.peakPa / q).toBeCloseTo(1, 5)
    expect(a.peakDragG / ((12 * q) / 8651 / 9.80665)).toBeCloseTo(1, 5)
    expect(a.dissipatedJ / (12 * q * u * a.seconds)).toBeCloseTo(1, 5)
    expect(a.convectiveJ / (8 * 1.74153e-4 * Math.sqrt(rho) * u ** 3 * a.seconds)).toBeCloseTo(1, 5)
    expect(a.peakK).toBe(2000)
  }
})

test('upgrading a used shield changes latent cost only, with no free mass or repair', () => {
  const initial = { temperatureK: 1200, shieldKg: 12, integrity: 0.9 }
  const trial = { ...pass, initial, path: { eastMps: 9500, radialMps: -500 } }
  const a = runEntry(trial)
  const b = runEntry({ ...trial, level: 3 })
  for (const result of [a, b]) {
    expect(result.startKg).toBe(8663)
    expect(result.fuelKg).toBe(2675)
    expect(result.endKg).toBeCloseTo(8651 + result.shieldKg, 9)
    expect(result.integrity).toBeLessThanOrEqual(0.9)
  }
  expect(a.latentJ).toBe(240e6)
  expect(b.shieldKg).toBeGreaterThan(a.shieldKg)
  expect(b.lostKg).toBeGreaterThan(0)
  expect(b.convectiveJ - b.radiatedJ - b.storedJ - b.lostKg * 50e6).toBeCloseTo(0, -1)
})

test('full Earth descent stops at thermal failure or an airborne handoff', () => {
  const path = { eastMps: 9500, radialMps: -800 }
  const bare = runEntry({ ...pass, path })
  const strong = runEntry({ ...pass, path, level: 3 })
  expect(bare.event).toBe('destroyed')
  expect(bare.height).toBeGreaterThan(46_000)
  expect(bare.doseKs).toBeCloseTo(20_000, 2)
  expect(strong.event).toBe('handoff')
  expect(strong.height).toBeCloseTo(20_000, 5)
  expect(strong.integrity).toBeCloseTo(0.76721, 4)
  expect(strong.shieldKg).toBe(0)
})

test.each([
  ['mars', 8500, -1800, 'mars', 7.8464],
  ['titan', 7800, -2300, 'earth-proxy', 3.5248],
] as const)(
  '%s heating and event time converge under step halving',
  (id, eastMps, radialMps, gas, kg) => {
    const input = { ...pass, id, path: { eastMps, radialMps }, level: 3 }
    const a = runEntry(input)
    const b = runEntry(input, 120)
    expect(a.gas).toBe(gas)
    expect(a.event).toBe('exit')
    expect(b.event).toBe(a.event)
    expect(a.shieldKg).toBeCloseTo(kg, 3)
    expect(b.shieldKg).toBeCloseTo(a.shieldKg, 5)
    expect(Math.abs(b.seconds - a.seconds)).toBeLessThan(1e-4)
    expect(Math.abs(b.peakWm2 - a.peakWm2)).toBeLessThan(1)
  },
)

test('invalid, powered and late incomplete trials publish no state or debits', () => {
  const original = structuredClone(pass)
  for (const patch of [
    { id: 'venus' },
    { level: 1.5 },
    { fuelKg: -1 },
    { thrustN: 240_000 },
    { path: { radialMps: 0, eastMps: 9000 } },
    { initial: { ...pass.initial, shieldKg: 25 } },
  ])
    expect(() => runEntry({ ...pass, ...patch } as EntryCase)).toThrow(RangeError)
  expect(() => runEntry(pass, 30)).toThrow(RangeError)
  const a = runEntry(pass)
  expect(() => runEntry(pass, 60, 'midpoint', 300)).toThrow(/Incomplete/)
  expect(pass).toEqual(original)
  expect(runEntry(pass)).toEqual(a)
})
