import type { Ephemeris, GravitySource, Situation, State, Vec3 } from '../core/contracts'
import {
  apsisSpeed,
  conic,
  kepler,
  nextApoapsis,
  nextPeriapsis,
  type Conic,
} from '../physics/kepler'
import { add, cross, inner, norm, sub, times, unit } from '../physics/vectors'
import { flyBurn, shaping } from './finiteBurn'
import { engineOf, type Engine } from './legs'
import { bodyState, ceilingRadius, floorRadius, hazardRadius, sourceOf } from './orbits'

// Single burns around one body, solved over their whole thrust arc, and a check
// of the coasts between them.

/** Everything around the ship that does not change during one calculation. */
export interface Field {
  readonly tree: Ephemeris
  readonly source: GravitySource
  readonly mu: number
  readonly floor: number
  readonly ceiling: number
  readonly hazard: number
  readonly moons: readonly GravitySource[]
}

/** A coasting ship at one moment. */
export interface Craft {
  readonly state: State
  readonly epoch: number
  readonly engine: Engine
  readonly dryMass: number
}

export interface Manoeuvre {
  readonly deltaV: Readonly<Vec3>
  readonly size: number
  /** Node time at the centre of the thrust. */
  readonly time: number
  readonly ignition: number
  /** Least distance from the centre during the burn. */
  readonly lowest: number
  readonly after: Craft
}

export function fieldOf({ tree, ship, terrain }: Situation): Field {
  const source = sourceOf(tree, ship.frameId)
  const { body } = source
  return {
    tree,
    source,
    mu: body.mu,
    floor: floorRadius(body, terrain),
    ceiling: ceilingRadius(source),
    hazard: hazardRadius(body, terrain),
    moons: tree.sources.filter((item) => item.body.parentId === body.id),
  }
}

export function craftOf(situation: Situation): Craft {
  const { position, velocity } = situation.ship
  return {
    state: { position: { ...position }, velocity: { ...velocity } },
    epoch: situation.time,
    engine: engineOf(situation),
    dryMass: situation.ship.dryMass,
  }
}

export const deltaVLeft = ({ engine, dryMass }: Craft) =>
  engine.exhaust * Math.log(engine.mass / dryMass)

/** Share of the radius by which the apsides of an orbit at this radius move
 * within two turns of a numerical coast, whatever anybody trims. Measured on
 * every moon at 2 to 6 times the pull of the parent's tide relative to the
 * primary's own. Coasts on rails at 1,000× and above feel no tide at all. */
export function breathing({ tree, source: { body } }: Field, radius: number) {
  const parent = tree.sources.find((item) => item.body.id === body.parentId)
  return parent ? 6 * (parent.body.mu / body.mu) * (radius / body.orbit!.periapsis) ** 3 : 0
}

function burn({ mu }: Field, craft: Craft, time: number, deltaV: Readonly<Vec3>): Manoeuvre {
  const { engine } = craft
  const end = flyBurn(craft.state, craft.epoch, mu, time, deltaV, engine)
  const duration = ((engine.mass - end.mass) * engine.exhaust) / engine.thrust
  return {
    deltaV,
    size: norm(deltaV),
    time,
    ignition: end.time - duration,
    lowest: end.lowest,
    after: { ...craft, state: end.state, epoch: end.time, engine: { ...engine, mass: end.mass } },
  }
}

/** Leave the burn on a circle, wherever its thrust arc ends. Or at an apsis,
 * with the far side of the orbit at a radius. */
export function* circle(
  field: Field,
  craft: Craft,
  time: number,
  far?: number,
): Generator<void, Manoeuvre | null, void> {
  const { mu } = field
  const { position, velocity } = kepler(craft.state, mu, time - craft.epoch)
  const normal = unit(cross(position, velocity))
  const level = (p: Vec3) => times(cross(normal, unit(p)), apsisSpeed(mu, norm(p), far ?? norm(p)))
  const deltaV = yield* shaping(
    sub(level(position), velocity),
    (trial) => {
      const { position: p, velocity: v } = burn(field, craft, time, trial).after.state
      const { x, y, z } = sub(v, level(p))
      return [x, y, z]
    },
    1e-6 * norm(velocity),
  )
  yield
  return deltaV && burn(field, craft, time, deltaV)
}

/** Secant solve with bounded steps, for a smooth function of one speed. */
function root(f: (x: number) => number, guess: number, bound: number) {
  let a = guess
  let fa = f(a)
  let b = a + 1e-3 * bound
  for (let i = 0; i < 20; i++) {
    const fb = f(b)
    if (!Number.isFinite(fb)) return null
    if (Math.abs(fb) < 1e-7) return b
    const move = (-fb * (b - a)) / (fb - fa)
    if (!Number.isFinite(move)) return null
    a = b
    fa = fb
    b += Math.max(-bound, Math.min(bound, move))
  }
  return null
}

/** Burn so that the far side of the orbit reaches a radius, or correct an apsis
 * that is already close to it. */
export function* stretch(
  field: Field,
  craft: Craft,
  time: number,
  radius: number,
): Generator<void, Manoeuvre | null, void> {
  const { mu } = field
  const { position, velocity } = kepler(craft.state, mu, time - craft.epoch)
  const r = norm(position)
  const speed = norm(velocity)
  const up = unit(position)
  const side = radius > r ? 1 : -1
  const solve = (along: Vec3, guess: number, bound: number, reach: (shape: Conic) => number) => {
    const size = root(
      (trial) => {
        const { state } = burn(field, craft, time, times(along, trial)).after
        const shape = conic(state, mu)
        // Inverse radii stay smooth through a circle and through escape.
        const width = shape.periapsis * (1 + shape.eccentricity)
        return (radius * (1 - reach(shape))) / width - 1
      },
      guess,
      bound,
    )
    return size === null ? null : times(along, size)
  }
  const apsis = (shape: Conic) => side * shape.eccentricity

  const { eccentricity, periapsis, normal } = conic(craft.state, mu)
  const present = (periapsis * (1 + eccentricity)) / (1 - side * eccentricity)
  if (eccentricity > 0.02 && Math.abs(present / radius - 1) < 0.1) {
    // Height far away comes from speed along the path, a low point from the sideways part.
    const along = side > 0 ? unit(velocity) : cross(normal, up)
    const deltaV = solve(along, 0, 0.05 * speed, apsis)
    yield
    if (deltaV) return burn(field, craft, time, deltaV)
  }
  // The point opposite the burn is always defined. The apsis lies within the
  // thrust arc of it, so finish on that once there is one.
  const along = unit(velocity)
  const guess = apsisSpeed(mu, r, radius) - speed
  const opposite = solve(
    along,
    guess,
    0.3 * speed,
    (shape) => shape.eccentricity * inner(shape.apse, up),
  )
  yield
  if (!opposite) return null
  const deltaV = solve(along, inner(opposite, along), 0.01 * speed, apsis) ?? opposite
  yield
  return burn(field, craft, time, deltaV)
}

const climbOf = ({ position, velocity }: State) => inner(velocity, unit(position))

/** Turn the orbit into the plane of a unit normal, keeping its energy and the
 * rhythm of its climb. Centre this on a node: thrust there cannot turn the
 * orbit about the ship's own radius, so that part is left to the timing. */
export function* tilt(
  field: Field,
  craft: Craft,
  time: number,
  normal: Readonly<Vec3>,
): Generator<void, Manoeuvre | null, void> {
  const { mu } = field
  const before = kepler(craft.state, mu, time - craft.epoch)
  const { position, velocity } = before
  const speed = norm(velocity)
  const { energy } = conic(craft.state, mu)
  const up = unit(position)
  const ahead = unit(cross(normal, up))
  const goal = add(times(up, climbOf(before)), ahead, norm(cross(up, velocity)))
  const deltaV = yield* shaping(
    sub(goal, velocity),
    (trial) => {
      const { state, epoch } = burn(field, craft, time, trial).after
      const { position: p, velocity: v } = state
      return [
        speed * inner(unit(cross(p, v)), ahead),
        (inner(v, v) / 2 - mu / norm(p) - energy) / speed,
        climbOf(state) - climbOf(kepler(before, mu, epoch - time)),
      ]
    },
    1e-6 * speed,
  )
  yield
  return deltaV && burn(field, craft, time, deltaV)
}

/** Closest approach to a moon at which its own gravity takes over the flight. */
const reachOf = ({ soi, body }: GravitySource) => Math.max(1.25 * soi, 1.5 * body.radius)

/** A moon that a permanent orbit at this radius would meet sooner or later. */
export function neighbour({ moons }: Field, radius: number): GravitySource | undefined {
  return moons.find((moon) => {
    const { periapsis, eccentricity } = moon.body.orbit!
    const apoapsis = (periapsis * (1 + eccentricity)) / (1 - eccentricity)
    return radius > periapsis - reachOf(moon) && radius < apoapsis + reachOf(moon)
  })
}

export interface Obstacle {
  readonly reason: string
  /** A moon in the way now may be elsewhere later. */
  readonly moving: boolean
}

/** Why a coast cannot be flown to its end, or null when the way is clear. */
export function* obstacle(
  field: Field,
  { state, epoch }: Craft,
  until: number,
): Generator<void, Obstacle | null, void> {
  const { mu, source, tree } = field
  const span = until - epoch
  if (!(span > 0)) return null
  const orbit = conic(state, mu)
  const ends = [orbit.radius, norm(kepler(state, mu, span).position)]
  const low = (nextPeriapsis(orbit) ?? Infinity) < span ? orbit.periapsis : Math.min(...ends)
  const high = (nextApoapsis(orbit) ?? Infinity) < span ? orbit.apoapsis! : Math.max(...ends)
  const { body } = source
  const fixed = (reason: string) => ({ reason, moving: false })
  if (low < field.hazard)
    return fixed(`Path meets the ${body.atmosphere ? 'atmosphere' : 'ground'} first`)
  if (high >= source.soi) return fixed(`Path leaves ${body.name} first`)
  const fastest = Math.sqrt(2 * (orbit.energy + mu / low))
  for (const moon of field.moons) {
    const { periapsis, eccentricity } = moon.body.orbit!
    const reach = reachOf(moon)
    const apoapsis = (periapsis * (1 + eccentricity)) / (1 - eccentricity)
    if (high < periapsis - reach || low > apoapsis + reach) continue
    const closing = fastest + Math.sqrt((mu * (1 + eccentricity)) / periapsis)
    // No step can jump over the moon. Grazing it slowly takes the most steps.
    let time = epoch
    for (let i = 1; time < until; i++) {
      const { position } = bodyState(tree, moon.body.id, body.id, time)
      const gap = norm(sub(kepler(state, mu, time - epoch).position, position)) - reach
      if (gap < 0) return { reason: `Path passes too close to ${moon.body.name}`, moving: true }
      time += Math.max(gap, 0.05 * reach) / closing
      if (i % 16 === 0) yield
    }
  }
  yield
  return null
}
