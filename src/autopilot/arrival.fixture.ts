import type { AutopilotLeg, GravitySource, Situation, State, Vec3 } from '../core/contracts'
import { createEphemeris } from '../physics'
import { conic, kepler, nextPeriapsis } from '../physics/kepler'
import { lambert } from '../physics/lambert'
import { add, cross, inner, norm, sub, times, unit } from '../physics/vectors'
import { flightReliefBound } from '../planet/flightGround'
import { createShip } from '../ship'
import { burnVector } from '../ship/burn'
import { solarSystem } from '../universe'
import { flyBurn } from './finiteBurn'
import { engineOf, ignitionOf } from './legs'
import { bodyState, floorRadius, hazardRadius, sourceOf } from './orbits'

// A patched-conic flight for closed-loop tests. It finds its own crossings by
// short conservative steps and shares none of the planner's path prediction.

/** Tests need relief only as a bound. */
export const terrain: NonNullable<Situation['terrain']> = {
  height: () => 0,
  reliefBound: flightReliefBound,
}

export function situationAt(
  frameId: string,
  state: State,
  time: number,
  fuel = 18_000,
  level = 0,
): Situation {
  return {
    time,
    ship: { ...createShip(frameId, structuredClone(state)), fuel },
    level,
    nodes: [],
    tree: createEphemeris(solarSystem()),
    terrain,
  }
}

export function finish<T>(work: Generator<void, T, void>): T {
  for (;;) {
    const step = work.next()
    if (step.done) return step.value
  }
}

interface Record {
  readonly label: string
  readonly deltaV: number
  readonly time: number
}

export interface Outcome {
  readonly situation: Situation
  readonly end: AutopilotLeg
  readonly burns: readonly Record[]
  readonly legs: readonly string[]
  /** Lowest radius around each primary as a part of its floor radius. */
  readonly lowest: ReadonlyMap<string, number>
}

export interface Faults {
  /** Change the velocity after a burn, by its number. */
  readonly miss?: (burn: number, velocity: Vec3) => Vec3
  /** Change the state after entering a sphere of influence. */
  readonly jolt?: (frameId: string, state: State) => State
  /** Cut every coast short after this many seconds. */
  readonly patience?: number
}

/** Fly legs until the program ends or a limit is reached. */
export function fly(
  next: (situation: Situation) => Generator<void, AutopilotLeg, void>,
  start: Situation,
  faults: Faults = {},
  limit = 150,
): Outcome {
  const { tree, level, nodes } = start
  let { time } = start
  let ship = { ...start.ship }
  const burns: Record[] = []
  const legs: string[] = []
  const lowest = new Map<string, number>()
  const now = (): Situation => ({ time, ship: structuredClone(ship), level, nodes, tree, terrain })
  const note = (source: GravitySource, radius: number) => {
    const part = radius / floorRadius(source.body, terrain)
    lowest.set(source.body.id, Math.min(part, lowest.get(source.body.id) ?? Infinity))
  }

  function coast(until: number) {
    const home = sourceOf(tree, ship.frameId)
    const { mu } = home.body
    const children = tree.sources.filter(({ body }) => body.parentId === home.body.id)
    const first = { position: ship.position, velocity: ship.velocity }
    const epoch = time
    const { periapsis, apoapsis } = conic(first, mu)
    const near = children.map(({ body, soi }) => body.orbit!.periapsis - soi)
    if (apoapsis !== null && apoapsis < Math.min(home.soi, ...near)) {
      // A closed orbit clear of every moon needs no search for crossings.
      if (until - time > 2 * Math.PI * Math.sqrt(apoapsis ** 3 / mu)) {
        note(home, periapsis)
        time = until
      }
    }
    while (time < until) {
      const state = kepler(first, mu, time - epoch)
      const r = norm(state.position)
      note(home, r)
      tree.sample(time)
      let step = until - time
      const bend = Math.sqrt(mu / r)
      step = Math.min(step, Math.max(0.5, (0.05 * r) / (norm(state.velocity) + bend)))
      let to: GravitySource | null = null
      if (r > home.soi) to = sourceOf(tree, home.body.parentId!)
      else if (home.soi < Infinity)
        step = Math.min(step, Math.max(0.5, (0.5 * (home.soi - r)) / norm(state.velocity)))
      for (const child of children) {
        const gap = norm(sub(state.position, child.frame.position)) - child.soi
        if (gap <= 0) to = child
        const closing = norm(sub(state.velocity, child.frame.velocity))
        // The closing speed may grow on the way. Half the gap keeps it safe.
        step = Math.min(step, Math.max(0.5, (0.5 * Math.abs(gap)) / closing))
      }
      if (to) {
        const shift = bodyState(tree, home.body.id, to.body.id, time)
        const moved = {
          position: add(state.position, shift.position),
          velocity: add(state.velocity, shift.velocity),
        }
        ship = { ...ship, ...(faults.jolt?.(to.body.id, moved) ?? moved), frameId: to.body.id }
        return
      }
      time += step
    }
    time = until
    ship = { ...ship, ...kepler(first, mu, until - epoch) }
    note(home, norm(ship.position))
  }

  for (let i = 0; i < limit; i++) {
    const situation = now()
    const leg = finish(next(situation))
    legs.push(leg.kind === 'stop' ? leg.reason : leg.kind === 'done' ? leg.message : leg.label)
    if (leg.kind === 'coast') {
      if (!(leg.until > time)) throw new Error('Coast into the past: ' + leg.label)
      coast(Math.min(leg.until, time + (faults.patience ?? Infinity)))
    } else if (leg.kind === 'burn') {
      const home = sourceOf(tree, ship.frameId)
      const { mu } = home.body
      const deltaV = burnVector(leg.node, leg.before)
      const size = norm(deltaV)
      const { ignition } = ignitionOf(situation, leg.node.time, size)
      if (ignition - time < 60) throw new Error('No time to turn for ' + leg.label)
      const expected = kepler(ship, mu, leg.node.time - time)
      if (!(norm(sub(expected.position, leg.before.position)) < 1))
        throw new Error('Wrong node state')
      const orbit = conic(ship, mu)
      if ((nextPeriapsis(orbit) ?? Infinity) < ignition - time) note(home, orbit.periapsis)
      const end = flyBurn(ship, time, mu, leg.node.time, deltaV, engineOf(situation))
      // Programs hold a burn to the hazard, which can lie below the floor.
      if (end.lowest < hazardRadius(home.body, terrain))
        throw new Error('Too low during ' + leg.label)
      const fuel = end.mass - ship.dryMass
      if (!(fuel >= 0)) throw new Error('Out of fuel in ' + leg.label)
      burns.push({ label: leg.label, deltaV: size, time: leg.node.time })
      const { position, velocity } = end.state
      const actual = faults.miss?.(burns.length - 1, velocity) ?? velocity
      ship = { ...ship, position, velocity: actual, fuel }
      time = end.time
      note(home, norm(position))
    } else return { situation, end: leg, burns, legs, lowest }
  }
  throw new Error('No end: ' + legs.join(' | '))
}

/** Just after injection from low Earth orbit, aimed straight at the Moon's
 * centre. `turn` is the angle to the Moon in degrees. */
export function translunar(arrival: number, flight: number, turn = 165) {
  const tree = createEphemeris(solarSystem())
  const moon = bodyState(tree, 'moon', 'earth', arrival)
  const normal = unit(cross(moon.position, moon.velocity))
  const out = unit(moon.position)
  const side = cross(normal, out)
  const angle = (-turn * Math.PI) / 180
  // Leave from a little off the lunar plane, as a real parking orbit would.
  const tilt = add(times(out, Math.cos(angle)), side, Math.sin(angle))
  const position = times(unit(add(tilt, normal, 0.1)), 6_778_000)
  const { mu } = sourceOf(tree, 'earth').body
  const path = lambert(mu, position, moon.position, flight, normal)!
  return { time: arrival - flight, state: { position, velocity: path.departure } }
}

/** A heliocentric approach that enters a planet's sphere of influence with this
 * excess speed and miss, traced back by `days`. */
export function approachTo(id: string, entry: number, excess: number, miss: number, days: number) {
  const tree = createEphemeris(solarSystem())
  const { body, soi } = sourceOf(tree, id)
  const planet = bodyState(tree, id, 'sun', entry)
  const along = unit(planet.velocity)
  const out = unit(cross(cross(planet.position, along), along))
  const speed = Math.sqrt(excess ** 2 + (2 * body.mu) / soi)
  // Catch up from behind and slightly from the side.
  const heading = unit(add(along, out, 0.35))
  const across = unit(add(out, heading, -inner(out, heading)))
  const position = add(times(heading, -Math.sqrt(soi ** 2 - miss ** 2)), across, miss)
  const state = {
    position: add(planet.position, position),
    velocity: add(planet.velocity, heading, speed),
  }
  const seconds = days * 86_400
  const { mu } = sourceOf(tree, 'sun').body
  return { time: entry - seconds, state: kepler(state, mu, -seconds) }
}

/** Final orbit in km above the mean radius. */
export function altitudes({ ship, tree }: Situation) {
  const { body } = sourceOf(tree, ship.frameId)
  const { periapsis, apoapsis } = conic(ship, body.mu)
  return {
    periapsis: (periapsis - body.radius) / 1000,
    apoapsis: ((apoapsis ?? Infinity) - body.radius) / 1000,
  }
}
