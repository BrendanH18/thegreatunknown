import type { Vec3 } from '../../../src/core/contracts'
import type { LocalPose } from '../../../src/core/localPose'
import type { createContact } from '../../../src/physics/contact'
import type { Patch } from '../../../src/planet/ground/contact'
import type { ReturnSample } from '../../flight/return-guidance'
import { check, earth } from '../earth-envelope/frame'
import { earthSplit, type Owner } from '../earth-split'

type World = Awaited<ReturnType<typeof createContact>>
export type Load = (
  from: number,
  to: number,
  local: LocalPose,
) => { end: number; kg: number; force: Vec3; torque: Vec3 }
export interface Reading {
  local: LocalPose
  stats: ReturnType<World['stats']>
  ticks: number
  time: number
}

const claimed = new WeakSet<object>()
// One C2606 module allocates monotonically increasing generations.
// A rebound sample function cannot reopen a spent generation.
const generations = new Set<number>()

function synchronous(value: unknown) {
  if (!value || typeof Reflect.get(Object(value), 'then') !== 'function') return
  // An accidental async callback already ran. Reject this tick now and
  // observe any late rejection without ever committing its result.
  void Promise.resolve(value).catch(() => {})
  throw Error('Asynchronous Earth callback')
}

// C2606 samples are plain, acyclic records. Compare every field without
// relying on JSON key order or collapsing non-finite numbers to null.
function same(a: unknown, b: unknown): boolean {
  if (typeof a === 'number') return Number.isFinite(a) && a === b
  if (!a || typeof a !== 'object') return a === b
  if (!b || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false
  const keys = Object.keys(a)
  return (
    keys.length === Object.keys(b).length &&
    keys.every((k) => Object.hasOwn(b, k) && same(Reflect.get(a, k), Reflect.get(b, k)))
  )
}

// A claim is consumed even by a cancelled import. Both the original owner
// and its reader identify the live flight. This is an in-process protocol
// with C2606, not authentication of arbitrary user-supplied functions.
export async function openEarthRig(
  bits: Uint8Array,
  owner: Owner,
  accepted: ReturnSample,
  signal: AbortSignal,
) {
  const { generation, sample } = owner
  const gate = structuredClone(accepted)
  check(
    gate.phase === 'gate' &&
      Object.isFrozen(owner) &&
      Number.isSafeInteger(generation) &&
      generation > 0 &&
      typeof sample === 'function',
    'Expected frozen gate',
  )
  check(
    !claimed.has(owner) && !claimed.has(sample) && !generations.has(generation),
    'Gate already claimed',
  )
  claimed.add(owner)
  claimed.add(sample)
  generations.add(generation)
  function source() {
    check(
      !signal.aborted &&
        owner.generation === generation &&
        owner.sample === sample &&
        same(gate, accepted) &&
        same(gate, owner.sample()) &&
        !signal.aborted,
      'Stale Earth gate',
    )
  }
  source()
  const prepare = await earthSplit(bits)
  source()
  const ticket = prepare(owner, gate)
  const { patch, local } = ticket
  source()
  const { createContact } = await import('../../../src/physics/contact')
  source()
  const world = await createContact(
    {
      position: local.position,
      velocity: local.velocity,
      attitude: local.attitude,
      spin: local.angularVelocity,
      // The SI catalogue converts from km, one ulp from C905's exact
      // metre grid. C904 requires the original mesh radius bit for bit.
      radius: patch.radius,
      gravity: earth.mu / (earth.radius + patch.height) ** 2,
      kg: gate.ship.dryMass + gate.fuel,
    },
    patch,
    earth.spinRate,
  )
  try {
    source()
    const proof = ticket.check(owner, patch, local)
    check(
      proof.kind === 'gate' &&
        !proof.contact &&
        !world.stats().loadedPads &&
        world.stats().padClearance > 7,
      'Obstructed gate',
    )
    source()
    return bind(world, patch, gate.time, signal, source)
  } catch (error) {
    world.dispose()
    throw error
  }
}

function bind(world: World, patch: Patch, epoch: number, signal: AbortSignal, source: () => void) {
  let busy = false,
    retired = false,
    freed = false
  function release() {
    if (retired && !busy && !freed) {
      freed = true
      signal.removeEventListener('abort', dispose)
      world.dispose()
    }
  }
  function dispose() {
    retired = true
    release()
  }
  function guard() {
    check(!retired, 'Retired Earth rig')
    try {
      source()
    } catch (error) {
      dispose()
      throw error
    }
    check(!retired, 'Retired Earth rig')
  }
  function pose(): LocalPose {
    const { position, velocity, attitude, spin } = world.state
    return {
      position: { ...position },
      velocity: { ...velocity },
      attitude: { ...attitude },
      angularVelocity: { ...spin },
    }
  }
  function capture(ticks: number): Reading {
    return { local: pose(), stats: { ...world.stats() }, ticks, time: epoch + ticks / 60 }
  }
  let last = capture(0)
  function read() {
    guard()
    return structuredClone(last)
  }
  function advance(load: Load, accept: (next: Reading) => void): Reading {
    check(!busy, 'Reentrant Earth advance')
    busy = true
    try {
      guard()
      let proposed: Reading | undefined
      world.advance(
        1 / 60,
        (from, to) => {
          guard()
          const raw = load(from, to, pose())
          synchronous(raw)
          const { end, kg, force, torque } = raw
          const inputs = {
            end,
            kg,
            force: { x: force.x, y: force.y, z: force.z },
            torque: { x: torque.x, y: torque.y, z: torque.z },
          }
          check(
            [end, kg, ...Object.values(inputs.force), ...Object.values(inputs.torque)].every(
              Number.isFinite,
            ),
            'Nonfinite load',
          )
          guard()
          return inputs
        },
        () => {
          guard()
          proposed = capture(last.ticks + 1)
          synchronous(accept(structuredClone(proposed)))
          guard()
        },
      )
      // C904 commits synchronously and has no callbacks after finalization.
      last = proposed!
      return structuredClone(last)
    } catch (error) {
      // Never publish a partial substep. C904 restores its checkpoint and
      // journal before propagating a rejected load or commit.
      if (!retired) {
        try {
          guard()
          check(same(last, capture(last.ticks)), 'Unsafe rollback')
        } catch {
          dispose()
        }
      }
      throw error
    } finally {
      busy = false
      release()
    }
  }
  signal.addEventListener('abort', dispose, { once: true })
  return Object.freeze({
    get patch() {
      guard()
      return structuredClone(patch)
    },
    read,
    advance,
    dispose,
  })
}
export type EarthRig = Awaited<ReturnType<typeof openEarthRig>>
