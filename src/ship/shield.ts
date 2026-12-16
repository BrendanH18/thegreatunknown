import type { AirReading, CreateShield } from '../core/contracts'
import { createThermal, type ThermalSample } from './thermal.ts'

function gasFor(air: Readonly<AirReading>): ThermalSample['gas'] {
  const { bodyId, density, speed, pressurePa, dynamicPa, dissipationW } = air
  if (!(
    pressurePa >= 0 &&
    dynamicPa >= 0 &&
    dissipationW >= 0 &&
    Number.isFinite(pressurePa + dynamicPa + dissipationW)
  ))
    throw new RangeError('Invalid pressure or dissipation')
  if (bodyId === null) {
    if (density !== 0 || speed !== 0 || pressurePa !== 0 || dynamicPa !== 0 || dissipationW !== 0)
      throw new RangeError('Nonzero vacuum reading')
    return 'vacuum'
  }
  if (typeof bodyId !== 'string' || !bodyId.trim() || !(density > 0))
    throw new RangeError('Invalid atmosphere')
  return bodyId === 'earth' || bodyId === 'mars' ? bodyId : 'earth-proxy'
}

/** Pilot owns propellant. The root applies committed shield kg to dry mass. */
export const createShield: CreateShield = (initial) => {
  let committed = createThermal(initial)
  let scratch = createThermal(committed.stats())
  const sample: ThermalSample = { gas: 'vacuum', density: 0, speed: 0, sinkK: 300 }
  let pending = false
  let disposed = false

  return {
    read: () => committed.stats(),
    stats: () => committed.stats(),
    trial(air, seconds, level) {
      if (disposed) throw new Error('Disposed shield')
      // Even a rejected replacement invalidates the previous candidate.
      pending = false
      sample.gas = gasFor(air)
      sample.density = air.density
      sample.speed = air.speed
      const result = scratch.advance(sample, seconds, level, committed.stats())
      pending = true
      return result
    },
    commit() {
      if (!pending) throw new Error('No pending shield trial')
      const previous = committed
      committed = scratch
      scratch = previous
      pending = false
    },
    cancel() {
      pending = false
    },
    dispose() {
      pending = false
      disposed = true
    },
  }
}
