// See tasks/w6/thermal/HANDOFF.md for sources and limits.
// Dec & Braun (2006), eq. 1 in SI. Stefan–Boltzmann from CODATA 2022.
const earth = 1.74153e-4
const mars = 1.9027e-4
const sigma = 5.670374419e-8

// Fictional Explorer nose patch. Shield upgrades change material, never mass.
const radius = 1 // m
const area = 8 // m²
const radiation = 0.85 * sigma
const capacity = 80_000 // J/(m² K), permanent backing
const fullKg = 24
const ablationK = 1200
const damageK = 1500
const failureDose = 20_000 // K s above damageK

export interface ThermalSample {
  gas: 'earth' | 'mars' | 'earth-proxy' | 'vacuum'
  density: number // kg/m³
  speed: number // m/s relative to the gas
  sinkK: number // effective radiative surroundings
}

export interface ThermalState {
  temperatureK: number
  shieldKg: number
  integrity: number
}

function rate(t: number, incoming: number) {
  return (incoming - radiation * t ** 4) / capacity
}

// Constant incoming power over one accepted interval. Limit h by the fastest
// radiative relaxation rate between the current temperature and equilibrium.
function integrate(t: number, incoming: number, h: number) {
  const a = rate(t, incoming)
  const b = rate(t + (h * a) / 2, incoming)
  const c = rate(t + (h * b) / 2, incoming)
  const d = rate(t + h * c, incoming)
  return t + (h / 6) * (a + 2 * (b + c) + d)
}

// Only called on a bracketed crossing. Temperature is monotone for fixed forcing.
function crossing(t: number, incoming: number, limit: number, target: number) {
  const heating = t < target
  let low = 0
  let high = limit
  for (let i = 0; i < 48; i++) {
    const mid = (low + high) / 2
    const below = integrate(t, incoming, mid) < target
    if (below === heating) low = mid
    else high = mid
  }
  return high
}

function inRange(x: number, max: number) {
  return Number.isFinite(x) && x >= 0 && x <= max
}

function flux({ gas, density, speed, sinkK }: ThermalSample) {
  if (!(
    inRange(density, 100) &&
    inRange(speed, 100_000) &&
    inRange(sinkK, 10_000) &&
    (gas === 'earth' ||
      gas === 'mars' ||
      gas === 'earth-proxy' ||
      (gas === 'vacuum' && density === 0))
  ))
    throw new RangeError('Invalid thermal sample')
  const continuum = (gas === 'mars' ? mars : earth) * Math.sqrt(density / radius) * speed ** 3
  // In rarefied gas the patch cannot absorb more than the incident kinetic flux.
  return Math.min(continuum, 0.5 * density * speed ** 3)
}

function checkState({ temperatureK, shieldKg, integrity }: Readonly<ThermalState>) {
  if (!(
    inRange(temperatureK, shieldKg > 0 ? ablationK : 500_000) &&
    inRange(shieldKg, fullKg) &&
    inRange(integrity, 1)
  ))
    throw new RangeError('Invalid thermal state')
}

/** One reusable output buffer. Supply a separate committed start when
 * replaying a trial, otherwise advance the current reading in place. */
export function createThermal(
  initial: Readonly<ThermalState> = { temperatureK: 300, shieldKg: fullKg, integrity: 1 },
) {
  checkState(initial)
  const { temperatureK, shieldKg, integrity } = initial
  const reading = {
    temperatureK,
    shieldKg,
    integrity,
    heat: 0,
    convectiveWm2: 0,
    radiativeWm2: 0,
    shieldKgS: 0,
    damage: 0,
    damagePerSecond: 0,
    proxy: false,
    shieldWarning: '' as '' | 'ablating' | 'low' | 'depleted',
    hullWarning: '' as '' | 'hot' | 'damaging' | 'destroyed',
  }

  function stats(): Readonly<typeof reading> {
    return reading
  }

  function updateWarnings() {
    const { temperatureK: t, shieldKg: kg } = reading
    reading.heat = Math.max(0, Math.min(1, (t - 300) / (damageK - 300)))
    reading.shieldWarning =
      kg === 0 ? 'depleted' : kg <= fullKg / 5 ? 'low' : reading.shieldKgS > 0 ? 'ablating' : ''
    if (reading.integrity === 0) reading.hullWarning = 'destroyed'
    else if (reading.damage > 0 || t > damageK) reading.hullWarning = 'damaging'
    else reading.hullWarning = t >= ablationK ? 'hot' : ''
  }
  updateWarnings()

  function advance(
    sample: Readonly<ThermalSample>,
    seconds: number,
    level: number,
    start: Readonly<ThermalState> = reading,
  ) {
    if (start !== reading) checkState(start)
    if (!(inRange(seconds, 86_400) && Number.isInteger(level) && inRange(level, 3)))
      throw new RangeError('Invalid thermal interval or shield level')
    const q = flux(sample)
    const incoming = q + radiation * sample.sinkK ** 4
    const equilibrium = Math.sqrt(Math.sqrt(incoming / radiation))
    const excess = incoming - radiation * ablationK ** 4
    let t = start.temperatureK
    let kg = start.shieldKg
    let dose = 0
    let left = seconds
    while (left > 0) {
      // At the phase change the net power goes entirely to latent heat.
      // If the shield runs out, heat the exposed patch for the remainder.
      if (kg > 0 && t === ablationK && excess > 0) {
        const loss = (excess * area) / (20e6 * (1 + level * 0.5))
        const duration = kg / loss
        if (left < duration) {
          kg = Math.max(0, kg - loss * left)
          break
        }
        kg = 0
        left -= duration
        continue
      }

      const slope = (4 * radiation * Math.max(t, equilibrium) ** 3) / capacity
      let h = Math.min(left, 0.05 / slope)
      let next = integrate(t, incoming, h)
      if (next === t) {
        dose += Math.max(0, t - damageK) * left
        break
      }
      // Split both directions at the damage threshold so that time spent
      // below it never counts, even on a long cooling tick.
      const target = kg > 0 ? ablationK : damageK
      if ((t < target && next > target) || (t > target && next < target)) {
        h = crossing(t, incoming, h, target)
        next = target
      }
      if (t >= damageK && next >= damageK) {
        // Integral of the cubic Hermite interpolant of excess temperature.
        const mean = (t - damageK + (next - damageK)) / 2
        dose += h * (mean + (h / 12) * (rate(t, incoming) - rate(next, incoming)))
      }
      left -= h
      t = next
    }

    reading.convectiveWm2 = q
    reading.radiativeWm2 = radiation * (t ** 4 - sample.sinkK ** 4)
    reading.proxy = sample.gas === 'earth-proxy'
    reading.shieldKgS = seconds > 0 ? (start.shieldKg - kg) / seconds : 0
    reading.damage = Math.min(start.integrity, dose / failureDose)
    reading.damagePerSecond = seconds > 0 ? reading.damage / seconds : 0
    reading.temperatureK = t
    reading.shieldKg = kg
    reading.integrity = start.integrity - reading.damage
    updateWarnings()
    return stats()
  }

  return { advance, stats }
}
