import type { GravitySource, Vec3 } from '../core/contracts'

/** child: planet to its moon. parent: moon to its planet. sibling: around a shared parent. */
export type Hop = 'child' | 'parent' | 'sibling'

/** Single hop between neighbouring bodies, or null when an intermediate stop
 * or a star is involved. */
export function hopBetween(from: GravitySource, to: GravitySource): Hop | null {
  if (from === to || to.body.kind === 'star') return null
  if (to.body.parentId === from.body.id) return 'child'
  if (from.body.parentId === to.body.id) return 'parent'
  return from.body.parentId !== null && from.body.parentId === to.body.parentId ? 'sibling' : null
}

/** A chosen route. Absolute times, inertial vectors in the departure frame. */
export interface RoutePlan {
  readonly hop: Hop
  readonly fromId: string
  readonly targetId: string
  /** Centre of the departure burn and its finite-burn delta-v. */
  readonly departure: number
  readonly deltaV: Readonly<Vec3>
  /** Passage of periapsis at the target. */
  readonly arrival: number
  /** Excess speed relative to the target, for the capture estimate. Negative
   * on a path that is bound to the target all along, like the way down from a
   * moon to its planet. */
  readonly excess: number
}

export type RouteResult =
  { readonly ok: true; readonly plan: RoutePlan } | { readonly ok: false; readonly reason: string }
