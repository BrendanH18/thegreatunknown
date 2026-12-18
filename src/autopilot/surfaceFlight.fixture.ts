import type {
  AutopilotLeg,
  AutopilotProgram,
  Propulsion,
  QuoteResult,
  Ship,
  Situation,
  StepResult,
  Steering,
} from '../core/contracts'
import { circularStart } from '../flight/arrival'
import { flightSurface } from '../flight/journeyOrbit'
import { createEphemeris, createOrbitStepper } from '../physics'
import { createEncounterReader, snapshot } from '../physics/encounter'
import { kepler } from '../physics/kepler'
import { createBurnGuidance, createPilot } from '../ship'
import { solarSystem } from '../universe/sol'

export const tick = 1 / 60
export const system = solarSystem()
export const terrain = flightSurface(1)
export const bodyOf = (id: string) => system.bodies.find((body) => body.id === id)!

const drift: Propulsion = {
  active: false,
  accelerationAt(_, out) {
    out.x = out.y = out.z = 0
  },
}

export function finish<T>(work: Generator<void, T, void>): T {
  for (;;) {
    const step = work.next()
    if (step.done) return step.value
  }
}

/** The true vehicle in the true field. Only leg selection stands in for the
 * flight computer, and unpowered coasts use the conic that rails fly. */
export function createFlight(ship: Ship, time: number, level = 0, world = terrain) {
  const stepper = createOrbitStepper(system, world)
  const pilot = createPilot()
  const tree = createEphemeris(system)
  // Without a relief bound the reader measures at any height.
  const read = createEncounterReader({ height: world.height })
  const near = snapshot()
  const step: StepResult = { seconds: 0, frameId: '', rails: false, reason: 'normal' }
  const flight = { time }
  pilot.refresh(ship, level)

  function situation(): Situation {
    return {
      time: flight.time,
      ship: structuredClone(ship),
      level,
      nodes: [],
      tree,
      terrain: world,
    }
  }

  function advance(profile: Propulsion, seconds: number) {
    stepper.advance(ship, ship.frameId, profile, flight.time, seconds, false, step)
    if (step.reason === 'surface') throw new Error('Contact with the ground')
    if (Math.abs(step.seconds - seconds) > 1e-9) throw new Error('Interrupted by ' + step.reason)
    if (profile !== drift) pilot.commit(ship, step.seconds)
    flight.time += step.seconds
  }

  /** Height above ground exactly as the flight measures it. */
  function clearance() {
    tree.sample(flight.time)
    const source = tree.sources.find((item) => item.body.id === ship.frameId)!
    read(source, source, ship, flight.time, near)
    return near.clearance
  }

  function steer(steering: Steering, each?: (throttle: number) => boolean | void) {
    ship.hold = 'target'
    for (let i = 0; i < 3600 * 60; i++) {
      const trial = steering.plan(ship, flight.time, tick, level)
      if (!trial) return
      const { controls, target, seconds } = trial
      if (controls.pitch || controls.yaw || controls.roll) throw new Error('Manual axis in use')
      if (Math.abs(Math.hypot(target.x, target.y, target.z) - 1) > 1e-9)
        throw new Error('Target is not a unit vector')
      advance(pilot.plan(ship, controls, target, level, null), seconds)
      if (each?.(controls.throttle)) return
    }
    throw new Error('Steering never ends')
  }

  /** Rails, or the numerical field that 100× and below fly through. */
  function coast(until: number, numeric = false) {
    if (numeric) {
      while (until - flight.time > 1e-6) advance(drift, Math.min(1, until - flight.time))
      return
    }
    const state = kepler(ship, bodyOf(ship.frameId).mu, until - flight.time)
    Object.assign(ship.position, state.position)
    Object.assign(ship.velocity, state.velocity)
    flight.time = until
  }

  function burn(leg: Extract<AutopilotLeg, { kind: 'burn' }>) {
    ship.hold = 'target'
    const guidance = createBurnGuidance(ship, leg.node, leg.before, level, leg.limit)
    for (;;) {
      const trial = guidance.plan(flight.time, tick, level)
      if (!trial) break
      const profile = pilot.plan(ship, trial.controls, trial.target, level, null)
      stepper.advance(ship, ship.frameId, profile, flight.time, trial.seconds, false, step)
      if (step.reason === 'surface') throw new Error('Contact with the ground')
      guidance.accept(profile, step.seconds)
      pilot.commit(ship, step.seconds)
      flight.time += step.seconds
    }
    const { phase } = guidance.stats()
    if (phase !== 'complete') throw new Error('Burn ended: ' + phase)
  }

  return {
    get time() {
      return flight.time
    },
    ship,
    situation,
    clearance,
    steer,
    coast,
    burn,
    quote: (program: AutopilotProgram): QuoteResult => finish(program.quote(situation())),
    next: (program: AutopilotProgram): AutopilotLeg => finish(program.next(situation())),
    /** Fly legs until a steering leg or the end. */
    toSteering(program: AutopilotProgram, log: string[] = [], numeric = false) {
      for (let i = 0; i < 20; i++) {
        const leg = finish(program.next(situation()))
        log.push(leg.kind === 'coast' || leg.kind === 'burn' ? leg.label : leg.kind)
        if (leg.kind === 'coast') coast(leg.until, numeric)
        else if (leg.kind === 'burn') burn(leg)
        else return leg
      }
      throw new Error('Too many legs')
    },
  }
}

export function inOrbit(
  id: string,
  altitude: number,
  latitude: number,
  longitude: number,
  heading: number,
  fuel = 18_000,
  level = 0,
  world = terrain,
) {
  const time = 21_074_220
  const ship = circularStart(bodyOf(id), time, altitude, latitude, longitude, heading)
  ship.fuel = fuel
  return createFlight(ship, time, level, world)
}
