import type { AirReading, ShieldReading, ShieldState, Ship, Stats } from '../core/contracts'
import { createShield } from '../ship'

function empty(): AirReading {
  return { bodyId: null, density: 0, speed: 0, pressurePa: 0, dynamicPa: 0, dissipationW: 0 }
}

// The ship carries the ablator as dry mass. Its 24 kg is already counted
// in the 6000 kg launch mass. C807 stores the exact temperature separately.
export function createEntry(ship: Ship, initial?: ShieldState) {
  let shield = createShield(initial)
  const check = shield.read()
  if (
    ship.dryMass !== 5976 + check.shieldKg ||
    ship.integrity !== check.integrity ||
    ship.heat !== check.heat
  )
    throw new RangeError('Inconsistent thermal checkpoint')
  const trial = empty()
  const accepted = empty()
  let final: ShieldReading | undefined
  const read = () => final ?? shield.read()
  // Physical impact ends the flight outside the heat solver. Retain the
  // last real temperature, shield mass and rates on the wreck's instruments.
  function impact() {
    ship.integrity = 0
    final = { ...shield.read(), integrity: 0, hullWarning: 'destroyed' }
  }
  function service() {
    const replacement = createShield()
    final = undefined
    shield.dispose()
    shield = replacement
    const state = read()
    ship.dryMass = 5976 + state.shieldKg
    ship.integrity = state.integrity
    ship.heat = state.heat
    ship.fuel = 18_000
    Object.assign(accepted, empty())
    Object.assign(trial, accepted)
  }
  function commit() {
    const before = read().shieldKg
    shield.commit()
    const state = read()
    ship.heat = state.heat
    ship.integrity = state.integrity
    ship.dryMass = 5976 + state.shieldKg
    Object.assign(accepted, trial)
    return state.shieldKg !== before
  }

  return {
    trial,
    read,
    sample: () => accepted as Readonly<AirReading>,
    prepare(seconds: number, level: number) {
      if (trial.bodyId !== null && (seconds > 1 / 60 || seconds === 0)) {
        throw new RangeError('Invalid atmospheric interval')
      }
      return shield.trial(trial, seconds, level)
    },
    commit,
    impact,
    service,
    cancel: () => shield.cancel(),
    stats: (): Stats => ({ ...accepted, bodyId: accepted.bodyId ?? 'vacuum', ...read() }),
    dispose: () => shield.dispose(),
  }
}
