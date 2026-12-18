import type { AutopilotLeg, Burn, Situation, State, Vec3 } from '../core/contracts'
import { kepler } from '../physics/kepler'
import { cross, inner, unit } from '../physics/vectors'
import { engineExhaust, scheduleBurn, thrust } from '../ship/burn'
import { flyBurn } from './finiteBurn'
import { hazardRadius, sourceOf } from './orbits'

/** Shortest notice between a situation and the ignition of a burn leg. */
export const lead = 60
/** Coasts towards a burn end this long before ignition, for a last refinement
 * from the state actually reached. The ship waits out the rest at 1×. */
export const approach = 90

export interface Notice {
  readonly lead: number
  readonly approach: number
}

/** Turning half a circle from rest and settling to the guidance tolerance
 * takes 25 s with a full tank. The local programs leave 15 s in hand for that,
 * and as much again for their last refinement. Every second here is at 1×. */
export const brisk: Notice = { lead: 40, approach: 55 }

export interface Engine {
  readonly mass: number
  readonly exhaust: number
  readonly thrust: number
}

export function engineOf({ ship, level }: Situation): Engine {
  return { mass: ship.dryMass + ship.fuel, exhaust: engineExhaust(level), thrust }
}

/** Express an inertial delta-v in the basis of the state it is applied to.
 * Exact inverse of burnVector. */
export function burnNode(time: number, deltaV: Readonly<Vec3>, before: State): Burn {
  const v = unit(before.velocity)
  const normal = unit(cross(unit(before.position), v))
  return {
    time,
    prograde: inner(deltaV, v),
    normal: inner(deltaV, normal),
    radial: inner(deltaV, cross(v, normal)),
  }
}

export function ignitionOf(situation: Situation, time: number, deltaV: number) {
  const out = { ignition: 0, duration: 0, mainKg: 0 }
  scheduleBurn(situation.ship, time, deltaV, engineOf(situation).exhaust, 1, out)
  return out
}

/** The next leg towards a burn centred on an absolute time. Far from it, coast
 * and be asked again. Near it, hand over the burn. A program therefore needs to
 * recompute the same manoeuvre from each new situation it is given. */
export function towards(
  situation: Situation,
  label: string,
  time: number,
  deltaV: Readonly<Vec3>,
  notice: Notice = { lead, approach },
  /** Lowest radius of the burn's own arc. Pass 0 for a path measured over the ground. */
  least = hazardRadius(sourceOf(situation.tree, situation.ship.frameId).body, situation.terrain),
): AutopilotLeg {
  const size = Math.sqrt(inner(deltaV, deltaV))
  const { ignition } = ignitionOf(situation, time, size)
  const wait = ignition - situation.time
  if (wait > 2 * notice.approach) return { kind: 'coast', label, until: ignition - notice.approach }
  if (wait < notice.lead) return { kind: 'stop', reason: 'Too late to align for ' + label }
  const { mu } = sourceOf(situation.tree, situation.ship.frameId).body
  // Whatever planned it, never arm a burn that itself runs into air or ground.
  const { lowest } = flyBurn(situation.ship, situation.time, mu, time, deltaV, engineOf(situation))
  if (lowest < least) return { kind: 'stop', reason: `${label} would pass too low` }
  const before = kepler(situation.ship, mu, time - situation.time)
  return { kind: 'burn', label, node: burnNode(time, deltaV, before), before, limit: 1 }
}
