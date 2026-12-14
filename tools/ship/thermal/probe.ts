// Node 24, from the repository root: node tools/ship/thermal/probe.ts
import assert from 'node:assert/strict'
import { createThermal } from '../../../src/ship/thermal.ts'
import type { ThermalSample, ThermalState } from '../../../src/ship/thermal.ts'

// Prescribed 120 s skims, entirely below each cutoff, followed by 120 s
// in vacuum. The exponential profiles use W3's Sol sea-level rho and H.
type Gas = 'earth' | 'mars'
function atmosphere(gas: Gas, seconds: number): ThermalSample {
  const rise = 13 * (seconds - 60) ** 2
  const density =
    gas === 'earth'
      ? 1.225 * Math.exp(-(58_000 + rise) / 8500)
      : 0.016 * Math.exp(-(70_000 + rise) / 11_000)
  return {
    gas: seconds < 120 ? gas : 'vacuum',
    density: seconds < 120 ? density : 0,
    speed: gas === 'earth' ? 7800 : 5500,
    sinkK: 300,
  }
}

// Independent midpoint integration in J across the whole patch. No event
// finder. Project excess enthalpy onto remaining latent capacity, never
// condensing spent material. Midpoint temperature also gives the hot dose.
function reference(gas: Gas, level: number, hz: number) {
  const latent = (20 + level * 10) * 1e6
  const massCapacity = 640_000
  const plateau = 1200 * massCapacity
  const k = gas === 'earth' ? 0.000174153 : 0.00019027
  const emitted = (t: number) => 8 * 0.85 * 5.670374419e-8 * (t ** 4 - 300 ** 4)
  let energy = 300 * massCapacity
  let reserve = 24 * latent
  let damage = 0
  let peakK = 300
  for (let i = 0; i < 240 * hz; i++) {
    const { density, speed } = atmosphere(gas, (i + 0.5) / hz)
    const power = 8 * k * speed * speed * speed * Math.sqrt(density)
    const trial = energy + (power - emitted(energy / massCapacity)) / (2 * hz)
    const midK = (trial - Math.min(reserve, Math.max(0, trial - plateau))) / massCapacity
    energy += (power - emitted(midK)) / hz
    const spent = Math.min(reserve, Math.max(0, energy - plateau))
    reserve -= spent
    energy -= spent
    damage += Math.max(0, midK - 1500) / (hz * 20_000)
    peakK = Math.max(peakK, energy / massCapacity)
  }
  return {
    temperatureK: energy / massCapacity,
    shieldKg: reserve / latent,
    integrity: Math.max(0, 1 - damage),
    peakK,
  }
}

function pass(gas: Gas, level: number) {
  const ship = createThermal()
  let peakK = 300
  for (let i = 0; i < 240 * 60; i++) {
    const r = ship.advance(atmosphere(gas, (i + 0.5) / 60), 1 / 60, level)
    peakK = Math.max(peakK, r.temperatureK)
  }
  const { temperatureK, shieldKg, integrity } = ship.stats()
  return { temperatureK, shieldKg, integrity, peakK }
}

type Result = ThermalState & { peakK: number }
function check(a: Result, b: Result, limit: number) {
  const error = {
    temperatureK: Math.abs(a.temperatureK - b.temperatureK),
    peakK: Math.abs(a.peakK - b.peakK),
    shieldKg: Math.abs(a.shieldKg - b.shieldKg),
    integrity: Math.abs(a.integrity - b.integrity),
  }
  assert(
    error.temperatureK < limit &&
      error.peakK < limit &&
      error.shieldKg < limit / 10 &&
      error.integrity < limit / 100,
    JSON.stringify(error),
  )
  return error
}

const proofs = []
for (const gas of ['earth', 'mars'] as const) {
  for (const level of [0, 1, 2, 3]) {
    const actual = pass(gas, level)
    const coarse = reference(gas, level, 480)
    const fine = reference(gas, level, 960)
    const convergence = check(coarse, fine, 1e-5)
    const error = check(actual, fine, 0.001)
    if (gas === 'mars') assert(actual.peakK > 300 && actual.peakK < 1200 && actual.shieldKg === 24)
    if (gas === 'earth' && level === 0)
      assert(actual.shieldKg === 0 && actual.integrity > 0 && actual.integrity < 1)
    if (gas === 'earth' && level === 3) assert(actual.shieldKg > 0 && actual.integrity === 1)
    proofs.push({ gas, level, actual, fine, convergence, error })
  }
}

function benchmark(warp: boolean) {
  const samples = Array.from({ length: warp ? 500 : 14_400 }, (_, i) =>
    atmosphere('earth', warp ? 120 : (i + 0.5) / 60),
  )
  const durations = []
  let sum = 0
  const dt = (warp ? 100_000 : 1) / 60
  for (let batch = -20; batch < 100; batch++) {
    const ship = createThermal(warp ? { temperatureK: 1800, integrity: 1, shieldKg: 0 } : undefined)
    const start = performance.now()
    for (const sample of samples) sum += ship.advance(sample, dt, 0).temperatureK
    const elapsed = performance.now() - start
    if (batch >= 0) durations.push((elapsed * 1000) / samples.length)
  }
  durations.sort((a, b) => a - b)
  return { ticksPerBatch: samples.length, medianUs: durations[49], p95Us: durations[94], sum }
}

console.log(
  JSON.stringify({ proofs, entry: benchmark(false), vacuumWarp: benchmark(true) }, null, 2),
)
