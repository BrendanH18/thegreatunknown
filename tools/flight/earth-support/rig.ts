import type { Vec3 } from '../../../src/core/contracts'
import type { LocalPose } from '../../../src/core/localPose'
import type { createContact } from '../../../src/physics/contact'
import type { Patch } from '../../../src/planet/ground/contact'
import type { Owner } from '../../physics/earth-split'
import type { ReturnSample } from '../return-guidance'

export const dt = 1 / 60
export type Reading = {
  local: LocalPose
  stats: ReturnType<Awaited<ReturnType<typeof createContact>>['stats']>
  ticks: number
  time: number
}
export type Load = (
  from: number,
  to: number,
  local: LocalPose,
) => { end: number; kg: number; force: Vec3; torque: Vec3 }
export interface Rig {
  readonly patch: Patch
  read(): Reading
  advance(load: Load, accept: (next: Reading) => void): Reading
  dispose(): void
}
export type OpenRig = (
  bits: Uint8Array,
  owner: Owner,
  accepted: ReturnSample,
  signal: AbortSignal,
) => Promise<Rig>

// Internal protocol over plain, acyclic readings. A serialised pose
// cannot replace a live owner. Reject non-finite fields even in pairs.
export function same(a: unknown, b: unknown): boolean {
  if (typeof a === 'number') return Number.isFinite(a) && a === b
  if (!a || typeof a !== 'object') return a === b
  if (!b || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false
  const keys = Object.keys(a)
  return (
    keys.length === Object.keys(b).length &&
    keys.every((k) => Object.hasOwn(b, k) && same(Reflect.get(a, k), Reflect.get(b, k)))
  )
}
export function freeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const item of Object.values(value)) freeze(item)
    Object.freeze(value)
  }
  return value
}
export function check(ok: unknown, why: string): asserts ok {
  if (!ok) throw Error(why)
}
