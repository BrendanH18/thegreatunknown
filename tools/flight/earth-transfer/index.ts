import { earthStand } from '../../../src/ship/departure'
import { openEarthRig, type EarthRig } from '../../physics/earth-contact'
import { paid } from '../../physics/earth-handoff/exercise'
import type { AirFlight, AirFrame, AirPolicy, OpenRelease, PrepareAir } from '../air-link'
import type { EarthFrame, EarthSequence } from '../earth-link'
import { freeze } from '../earth-sequence/picture'
import { sequence } from '../earth-sequence/sequence'
import { check, same } from '../earth-support/rig'

// The candidate belongs to the attempt that staged it. A late promise or
// retained object must never acquire (or dispose) another attempt's grant.
const staged = new WeakSet<object>()
function discard(candidate: AirFlight) {
  try {
    candidate.dispose()
  } catch {
    // Disposal cannot roll back a cancelled permission.
  }
}
function rejectAsync(candidate: AirFlight) {
  if (typeof Reflect.get(candidate, 'then') !== 'function') return
  // Observe native promises without invoking an arbitrary thenable.
  try {
    Promise.prototype.then.call(
      candidate,
      (late: AirFlight | undefined) => {
        if (late && typeof late === 'object' && !staged.has(late)) {
          staged.add(late)
          discard(late)
        }
      },
      () => {},
    )
  } catch {
    // Ordinary thenables are never adopted.
  }
  throw Error('Asynchronous preparation')
}
const active = (signal: AbortSignal) => !Reflect.get(AbortSignal.prototype, 'aborted', signal)
function matches(a: Uint8Array, b: Uint8Array) {
  if (a.length !== b.length || !a.length) return false
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false
  return true
}

function attempt(signal: AbortSignal) {
  let granted = false
  const committed = () => granted && active(signal)
  return {
    committed,
    grant() {
      granted = true
    },
    receiver(candidate: AirFlight, exit: EarthFrame, policy: AirPolicy): AirFlight {
      const step: (hold?: AirFrame) => boolean = candidate.step.bind(candidate),
        sample = candidate.sample.bind(candidate)
      return Object.freeze({
        exit,
        policy,
        sample,
        step: (hold?: AirFrame) => committed() && step(hold),
        dispose() {
          if (!granted) return
          granted = false
          discard(candidate)
        },
      })
    },
  }
}

export function createRelease(prepare: PrepareAir): OpenRelease {
  return async (bits, owner, accepted, signal) => {
    const mask = new Uint8Array(bits)
    const gate = freeze(structuredClone(accepted))
    const { generation, sample } = owner
    let rig!: EarthRig
    const open = sequence(async (...args) => (rig = await openEarthRig(...args)))
    const contact = await open(mask, owner, accepted, signal)
    function current() {
      return (
        owner.generation === generation &&
        owner.sample === sample &&
        same(gate, accepted) &&
        same(gate, owner.sample()) &&
        matches(mask, bits) &&
        active(signal)
      )
    }
    try {
      check(current(), 'Changed Earth gate')
      return bind(contact, rig, prepare, signal, mask, gate, current)
    } catch (e) {
      contact.dispose()
      throw e
    }
  }
}

function bind(
  contact: EarthSequence,
  rig: EarthRig,
  prepare: PrepareAir,
  signal: AbortSignal,
  mask: Uint8Array,
  gate: Parameters<OpenRelease>[2],
  current: () => boolean,
) {
  const first = contact.sample()
  let shown = first,
    held: EarthFrame | undefined
  let retired = false,
    busy = false,
    interrupted = false
  let idle = 0,
    debits = 0,
    cut = 0,
    permit = 0,
    valid = true
  function record(prev: EarthFrame, next: EarthFrame) {
    if (held) {
      debits++
      valid &&= paid(prev, next, first)
    } else if (next.offTicks) {
      idle++
      if (next.permitted && !permit) permit = next.contact.ticks
      valid &&=
        next.offTicks === idle &&
        next.fuel === prev.fuel &&
        !next.throttle &&
        (!permit || next.permitted)
    } else {
      cut++
      valid &&= next.fuel < prev.fuel
    }
  }
  function ready() {
    const c = shown.contact
    return (
      valid &&
      held &&
      held.permitted &&
      held.departure &&
      held.phase === 'supported' &&
      held.streak >= earthStand.ticks &&
      !held.permitLosses &&
      idle === held.offTicks &&
      idle >= earthStand.ticks &&
      idle <= earthStand.timeout &&
      cut > 0 &&
      permit === held.contact.ticks &&
      permit === held.firstPermit &&
      held.contact.ticks === cut + idle &&
      debits > 0 &&
      debits <= 240 &&
      c.ticks === held.contact.ticks + debits &&
      shown.phase === 'away' &&
      c.stats.padClearance >= 5 &&
      c.stats.separationSeconds > 1 &&
      c.local.velocity.z > 4 &&
      !shown.permitted &&
      !shown.departure &&
      contact.sample() === shown &&
      same(c, rig.read()) &&
      current() &&
      !retired &&
      !interrupted
    )
  }
  function enter() {
    if (busy) interrupted = true
    if (retired || busy) return false
    busy = true
    interrupted = false
    return true
  }
  function retire() {
    if (retired) return
    retired = true
    contact.dispose()
  }
  function transfer(exit: EarthFrame, policy: AirPolicy) {
    if (!enter()) return
    let cleanup: AirFlight | undefined
    try {
      if (exit !== shown || (policy !== 'ascent' && policy !== 'coast') || !ready()) return
      const permission = attempt(signal)
      const anchor = freeze({ bodyFixedUp: gate.bodyFixedUp, time: gate.time })
      const terrain = new Uint8Array(mask)
      const candidate = prepare(exit, policy, anchor, terrain, signal, permission.committed)
      if (!candidate || typeof candidate !== 'object' || staged.has(candidate)) return
      staged.add(candidate)
      cleanup = candidate
      rejectAsync(candidate)
      if (
        candidate.exit !== exit ||
        candidate.policy !== policy ||
        typeof candidate.dispose !== 'function' ||
        typeof candidate.step !== 'function' ||
        typeof candidate.sample !== 'function' ||
        candidate.sample() !== undefined
      )
        return
      const receiver = permission.receiver(candidate, exit, policy)
      if (
        candidate.exit !== exit ||
        candidate.policy !== policy ||
        !matches(mask, terrain) ||
        !ready()
      )
        return
      retire()
      if (!current() || interrupted) return
      permission.grant()
      cleanup = undefined
      return receiver
    } catch {
      return
    } finally {
      if (cleanup) discard(cleanup)
      busy = false
    }
  }
  return Object.freeze({
    transfer,
    sample() {
      if (!busy) shown = contact.sample()
      return shown
    },
    step() {
      if (!enter()) return false
      try {
        const prev = shown
        const moved = contact.step()
        shown = contact.sample()
        if (moved) record(prev, shown)
        return moved
      } finally {
        busy = false
      }
    },
    depart(frame: EarthFrame) {
      if (!enter()) return false
      try {
        const armed = contact.depart(frame)
        if (armed) held = frame
        shown = contact.sample()
        return armed
      } finally {
        busy = false
      }
    },
    dispose() {
      // The rig unregisters a signal listener during retirement. A caller
      // cancelling inside that boundary still precedes the grant.
      if (busy) interrupted = true
      retire()
    },
  })
}
