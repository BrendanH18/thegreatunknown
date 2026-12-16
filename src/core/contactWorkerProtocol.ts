import type { Vec3 } from './contracts'
import type { Patch } from '../planet/ground/contact'
import { checkWorld } from '../planet/ground/relief'

export interface ContactSite {
  readonly body: string
  readonly generation: number
  readonly kind: Patch['kind']
  readonly radius: number
  readonly seed: number
  readonly axis: Readonly<Vec3>
}

export type Command =
  { type: 'build'; id: number; site: ContactSite } | { type: 'cancel'; id: number }

export type Reply =
  | { type: 'started' | 'cancelled' | 'failed'; id: number }
  | { type: 'mesh'; id: number; site: ContactSite; patch: Patch; elapsed: number }
  | { type: 'released'; id: number; remainingBytes: number }

// Copy only the body-fixed scalars. In particular don't round or pre-normalize
// the vector before C805 applies its own unit tolerance and polar convention.
export function snapshot({ body, generation, kind, radius, seed, axis }: ContactSite): ContactSite {
  const { x, y, z } = axis
  checkWorld(kind, radius, seed)
  if (!(
    typeof body === 'string' &&
    body.length <= 128 &&
    body.trim().length > 0 &&
    Number.isSafeInteger(generation) &&
    generation > 0 &&
    Number.isFinite(radius) &&
    radius >= 1e6 &&
    radius <= 1e7 &&
    [x, y, z].every(Number.isFinite) &&
    Math.abs(Math.hypot(x, y, z) - 1) < 1e-12
  ))
    throw RangeError('Invalid contact site')
  return { body, generation, kind, radius, seed, axis: { x, y, z } }
}

export function sameSite(a: ContactSite, b: ContactSite) {
  return (
    a.body === b.body &&
    a.generation === b.generation &&
    a.kind === b.kind &&
    a.radius === b.radius &&
    Object.is(a.seed, b.seed) &&
    Object.is(a.axis.x, b.axis.x) &&
    Object.is(a.axis.y, b.axis.y) &&
    Object.is(a.axis.z, b.axis.z)
  )
}
