import type { Ship } from '../core/contracts'
import { solarSystem } from '../universe/sol'
import { createForecast } from './prediction'
import { createOrbitStepper } from './stepper'
import { createTidalWarp } from './tidalWarp'

// Private Sol mean spheres only. Choose once per flight, without swapping
// ephemerides or losing the live warning and gas sides between requests.
export function numericalFlight(enabled: boolean) {
  const system = solarSystem()
  const sphere = { height: () => 0 }
  const policy = enabled ? createTidalWarp('numerical') : undefined
  const { dynamics, beginPrediction } = policy ?? createForecast(system, sphere)
  const preview = createOrbitStepper(system, sphere)
  const advance = dynamics.advance
  let rails = false
  dynamics.advance = (state, id, force, time, seconds, allow, out, air) => {
    advance(state, id, force, time, seconds, allow, out, air)
    rails = out.rails
  }
  function rate(ship: Ship, time: number, requested: number, margin: number) {
    if (!policy) return requested
    return policy.decide(ship, ship.frameId, time, requested, margin).rate
  }
  return { dynamics, preview, beginPrediction, rate, trialRails: () => rails }
}
