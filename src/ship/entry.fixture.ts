// C906 offline test adapter only. Neither the pilot nor live dynamics sees this state.
import type { Body, Orbit, State, Vec3 } from '../core/contracts'
import { describe } from '../physics'
import { airSample, evaluateAir } from '../physics/air'
import { createEntryTrial } from '../physics/entry'
import { solarSystem } from '../universe'
import { createThermal } from './thermal'
import type { ThermalSample, ThermalState } from './thermal'

const sol = solarSystem()
const patch = 8
const sinkK = 300
const handoffM = 20_000 // End free-flight experiment well clear of any surface.

export interface EntryCase {
  id: 'earth' | 'mars' | 'titan'
  path: 'coast' | { radialMps: number; eastMps: number }
  level: number
  fuelKg: number
  initial: ThermalState
  thrustN: 0
}

type Order = 'midpoint' | 'trapezoid' | 'split'

function orbit(body: Body, state: State) {
  const out: Orbit = { energy: 0, periapsis: 0, apoapsis: null, period: null, eccentricity: 0 }
  describe(state, body.mu, out)
  return out
}

function energy(body: Body, { position: r, velocity: v }: State) {
  return (v.x ** 2 + v.y ** 2 + v.z ** 2) / 2 - body.mu / norm(r)
}

// Ω · (r × v), per kg, in the same inertial frame as the energy.
function spin(body: Body, { position: r, velocity: v }: State) {
  const p = body.pole
  return (
    body.spinRate *
    (p.x * (r.y * v.z - r.z * v.y) + p.y * (r.z * v.x - r.x * v.z) + p.z * (r.x * v.y - r.y * v.x))
  )
}

function norm(v: Vec3) {
  return Math.sqrt(v.x ** 2 + v.y ** 2 + v.z ** 2)
}

function radiation(t: number) {
  return 0.85 * 5.670374419e-8 * (t ** 4 - sinkK ** 4)
}

/** Pure, all-or-nothing equatorial flight. Throws if no terminal event within budget. */
export function runEntry(
  input: EntryCase,
  hz = 60,
  order: Order = 'midpoint',
  budgetSeconds = 1200,
  sampleHeap?: () => void,
) {
  const { id, path, level, fuelKg, initial } = input
  const body = sol.bodies.find((b) => b.id === id)
  if (
    !body?.atmosphere ||
    !(id === 'earth' || id === 'mars' || id === 'titan') ||
    !(
      input.thrustN === 0 &&
      Number.isFinite(fuelKg) &&
      fuelKg >= 0 &&
      fuelKg <= 18_000 &&
      initial.integrity > 0 &&
      Number.isInteger(level) &&
      level >= 0 &&
      level <= 3 &&
      Number.isInteger(hz) &&
      hz >= 60 &&
      hz <= 480 &&
      Number.isInteger(budgetSeconds) &&
      budgetSeconds > 0 &&
      budgetSeconds <= 1200 &&
      (order === 'midpoint' || order === 'trapezoid' || order === 'split')
    )
  )
    throw new RangeError('Unsupported trial')

  const {
    radius,
    atmosphere,
    pole: { x, y, z },
  } = body
  const coast = path === 'coast'
  const r = radius + (coast ? 400_000 : atmosphere.top)
  const radial = coast ? 0 : path.radialMps
  const east = coast ? Math.sqrt(body.mu / r) : path.eastMps
  if (
    !coast &&
    !(
      Number.isFinite(radial) &&
      Number.isFinite(east) &&
      radial <= -50 &&
      Math.abs(east) >= 1 &&
      Math.hypot(radial, east) <= 16_000
    )
  )
    throw new RangeError('Unsupported entry velocity')
  const n = Math.hypot(x, z)
  function vector(a: number, b: number) {
    return { x: (a * z - b * x * y) / n, y: b * n, z: (-a * x - b * y * z) / n }
  }
  let state = { position: vector(r, 0), velocity: vector(radial, east) }
  let next = structuredClone(state)
  const start = orbit(body, state)
  const startSpin = spin(body, state)
  // One-sided limit at the open top. Extend only the smooth interior field
  // beyond C604's travel guard. Never accept a step through the real cutoff.
  const field = coast
    ? body
    : { ...body, atmosphere: { ...atmosphere, top: atmosphere.top + 1000 } }
  const sample: ThermalSample = {
    gas: coast ? 'vacuum' : id === 'titan' ? 'earth-proxy' : id,
    density: 0,
    speed: 0,
    sinkK,
  }
  const dryBase = 6000 - 24
  const fixedKg = dryBase + fuelKg
  const startKg = fixedKg + initial.shieldKg
  let stageKg = startKg
  const trial = createEntryTrial(field, () => stageKg)
  const endpoint = airSample()
  let thermal = createThermal(initial)
  const before = { ...initial }
  let steps = 0
  let height = r - radius
  let convectiveStep = 0
  let peakK = initial.temperatureK,
    peakWm2 = 0,
    peakPa = 0,
    peakDragG = 0
  let minHeightM = height
  let inertialJ = 0,
    dissipatedJ = 0,
    shedJ = 0,
    shedSpinJ = 0
  let convectiveJ = 0,
    radiatedJ = 0,
    doseKs = 0

  function heat(air: { density: number; speed: number }, h: number) {
    sample.density = air.density
    sample.speed = air.speed
    const reading = thermal.advance(sample, h, level)
    convectiveStep += patch * h * reading.convectiveWm2
    return reading.convectiveWm2
  }

  let stepPeak = 0,
    stepK = 0
  function attempt(h: number) {
    Object.assign(next.position, state.position)
    Object.assign(next.velocity, state.velocity)
    stageKg = fixedKg + before.shieldKg
    convectiveStep = stepPeak = stepK = 0
    if (order !== 'midpoint') {
      evaluateAir(field, state, stageKg, endpoint)
      stepPeak = heat(endpoint, h / 2)
      stepK = thermal.stats().temperatureK
      if (order === 'split') stageKg = fixedKg + thermal.stats().shieldKg
    }
    const mid = trial.step(next, steps / hz, h)
    if (order === 'midpoint') stepPeak = heat(mid, h)
    else {
      evaluateAir(field, next, stageKg, endpoint)
      stepPeak = Math.max(stepPeak, heat(endpoint, h / 2))
    }
    height = norm(next.position) - radius
    if (thermal.stats().integrity === 0) return 'destroyed'
    if (!coast && height >= atmosphere.top) return 'exit'
    if (height <= handoffM) return 'handoff'
    return null
  }

  while (steps < budgetSeconds * hz) {
    if (sampleHeap && steps % 256 === 0) sampleHeap()
    // Reject unresolved grazes rather than miss a crossing and return within
    // one tick. Near a radial turn, gravity plus v_t²/r changes radial speed
    // by < 3 m/s per tick here. Drag damps radial motion (C604 caps k h).
    const { position: p, velocity: v } = state
    if (
      !coast &&
      Math.min(height - handoffM, atmosphere.top - height) < 1 &&
      Math.abs(p.x * v.x + p.y * v.y + p.z * v.z) < 5 * norm(p)
    )
      throw new RangeError('Ambiguous grazing event')
    const old = thermal.stats()
    before.temperatureK = old.temperatureK
    before.shieldKg = old.shieldKg
    before.integrity = old.integrity
    let h = 1 / hz
    let event = attempt(h)
    if (event) {
      // Replay BOTH solvers from the same checkpoint. Only the first event's
      // shortened segment can contribute mass, heat, work or extrema.
      let lo = 0
      for (let i = 0; i < 36; i++) {
        const test = (lo + h) / 2
        thermal = createThermal(before)
        if (attempt(test)) h = test
        else lo = test
      }
      thermal = createThermal(before)
      event = attempt(h)
      if (!event) throw new RangeError('Unresolved endpoint')
    }
    const mid = trial.stats()
    const { shieldKg, temperatureK, integrity } = thermal.stats()
    const endKg = fixedKg + shieldKg
    // Ejected material has the ship velocity at the split, no recoil.
    const early = fixedKg + before.shieldKg - stageKg
    const late = stageKg - endKg
    if (early || late) {
      shedJ += early * energy(body, state) + late * energy(body, next)
      shedSpinJ += early * spin(body, state) + late * spin(body, next)
    }
    inertialJ += mid.inertialJ
    dissipatedJ += mid.dissipatedJ
    convectiveJ += convectiveStep
    radiatedJ += (patch * h * (radiation(before.temperatureK) + radiation(temperatureK))) / 2
    doseKs += (h * (Math.max(0, before.temperatureK - 1500) + Math.max(0, temperatureK - 1500))) / 2
    peakPa = Math.max(peakPa, mid.dynamicPa)
    peakDragG = Math.max(peakDragG, (12 * mid.dynamicPa) / (stageKg * 9.80665))
    peakWm2 = Math.max(peakWm2, stepPeak)
    peakK = Math.max(peakK, temperatureK, stepK)
    minHeightM = Math.min(minHeightM, height)
    const prev = state
    state = next
    next = prev
    steps++
    if (event || (coast && steps === hz * 60)) {
      const end = orbit(body, state)
      const deltaE = endKg * end.energy - startKg * start.energy + shedJ
      const deltaSpin = endKg * spin(body, state) - startKg * startSpin + shedSpinJ
      const lostKg = initial.shieldKg - shieldKg
      const latentJ = lostKg * (20e6 + level * 10e6)
      const storedJ = patch * 80_000 * (temperatureK - initial.temperatureK)
      return {
        event: event ?? 'coast',
        steps,
        seconds: (steps - 1) / hz + h,
        lastSeconds: h,
        state,
        height,
        minHeightM,
        start,
        end,
        gas: sample.gas,
        startKg,
        endKg,
        fuelKg,
        shieldKg,
        lostKg,
        integrity,
        temperatureK,
        peakPa,
        peakDragG,
        peakWm2,
        peakK,
        inertialJ,
        dissipatedJ,
        shedJ,
        shedSpinJ,
        workErrorJ: deltaE - inertialJ,
        dissipationErrorJ: deltaSpin - deltaE - dissipatedJ,
        convectiveJ,
        radiatedJ,
        latentJ,
        storedJ,
        doseKs,
        heatErrorJ: convectiveJ - radiatedJ - latentJ - storedJ,
        doseErrorKs: doseKs - (initial.integrity - integrity) * 20_000,
      }
    }
  }
  throw new RangeError('Incomplete trial')
}
