import { earthStand, openingReaction } from '../../../src/ship/departure'
import { openEarthSequence } from '../../flight/earth-sequence'
import type { EarthFrame } from '../../flight/earth-link'
import { approach, type Profile } from '../../flight/earth-support/flight'
import { check, dt, same } from '../../flight/earth-support/rig'
import { audit, cue } from './balance'
import { site } from './site'
import { airborne } from './air'

export function paid(previous: EarthFrame, x: EarthFrame, gate: EarthFrame) {
  const { stats: a, ticks, time } = x.contact
  return (
    x.tick === previous.tick + 1 &&
    ticks === previous.contact.ticks + 1 &&
    x.tick === gate.tick + ticks &&
    x.time === gate.time + ticks / 60 &&
    time === x.time &&
    x.generation === gate.generation &&
    x.ship.frameId === 'earth' &&
    x.ship.hold === 'target' &&
    !x.ship.landed &&
    x.ship.fuel === x.fuel &&
    x.fuel > 1000 &&
    x.fuel < previous.fuel &&
    x.throttle > 0 &&
    x.throttle === x.controls.throttle &&
    x.shield.temperatureK === x.temperature &&
    x.ablator === previous.ablator &&
    x.shield.shieldKg === x.ablator &&
    x.ship.dryMass === 5976 + x.ablator &&
    x.shield.integrity === x.ship.integrity &&
    !x.controls.strafe &&
    !x.controls.surge &&
    !x.controls.lift &&
    !x.controls.pitch &&
    !x.controls.roll &&
    !x.controls.yaw &&
    x.integrity === 1 &&
    a.separationSeconds > 0 &&
    a.padClearance > 0 &&
    !a.hull &&
    !a.loadedPads &&
    a.contactSeconds === 0 &&
    x.contact.local.velocity.z > 0 &&
    ((a.firstLoad < 0 && !a.eastNs && !a.northNs && !a.upNs) ||
      (previous.phase === 'departing' &&
        previous.ship.landed &&
        previous.permitted &&
        previous.contact.ticks === previous.firstPermit &&
        openingReaction(a)))
  )
}

export async function exercise(bits: Uint8Array, id: Profile) {
  const { source, accepted } = await approach(bits, id)
  const ac = new AbortController(),
    owner = source.owner
  const start = performance.now()
  const history: Record<string, EarthFrame> = {}
  const events: EarthFrame[] = []
  const lifecycle = { cancelled: false, disposed: false, terminalRetained: false }
  try {
    const sequence = await openEarthSequence(bits, owner, accepted, ac.signal)
    try {
      const gate = sequence.sample()
      const openMs = performance.now() - start
      check(
        !gate.contact.ticks &&
          same(owner.sample(), accepted) &&
          gate.generation === owner.generation &&
          gate.tick === accepted.tick,
        'Gate',
      )
      let x = gate
      for (let i = 0; i < 12000; i++) {
        const prev = x
        check(sequence.step(), 'Descent stopped')
        x = sequence.sample()
        check(
          x.generation === owner.generation &&
            x.tick === prev.tick + 1 &&
            x.time === gate.time + x.contact.ticks / 60 &&
            x.contact.time === x.time,
          'Descent clock',
        )
        if (x.contact.stats.firstLoad >= 0 && !history.touch) history.touch = x
        if (prev.phase !== x.phase) history[x.phase] = x
        if (x.permitted !== prev.permitted) events.push(x)
        if (x.phase === 'supported' || x.phase === 'refused') break
      }
      const hold = x
      check(
        hold.offTicks >= earthStand.ticks &&
          history.touch &&
          !sequence.step() &&
          sequence.sample() === hold,
        'Incomplete observation',
      )
      const timings = { openMs, heldMs: performance.now() - start, departMs: 0, auditMs: 0 }
      // A force event marks the end of its internal solver step.
      const load = history.touch.contact
      const record = {
        id,
        accepted,
        gate,
        hold,
        history,
        events,
        timings,
        lifecycle,
        touchTime: gate.time + (load.ticks - 1) / 60 + load.stats.firstLoad,
      }
      if (hold.phase === 'refused') return { ...record, exit: null }
      check(
        hold.phase === 'supported' &&
          hold.permitted &&
          hold.departure &&
          hold.firstPermit &&
          !hold.permitLosses,
        'Unsupported',
      )
      const begin = performance.now()
      check(sequence.depart(hold), 'No ignition')
      const arm = sequence.sample()
      check(
        arm.phase === 'departing' &&
          arm.tick === hold.tick &&
          arm.time === hold.time &&
          same(arm.ship, hold.ship),
        'Paid arm',
      )
      const frames: EarthFrame[] = [arm]
      x = arm
      while (x.phase === 'departing' && frames.length <= 240) {
        const prev = x
        check(sequence.step(), 'Unpaid tick')
        x = sequence.sample()
        check(paid(prev, x, gate), 'Unpaid or loaded interval ' + x.contact.ticks)
        frames.push(x)
      }
      timings.departMs = performance.now() - begin
      check(
        x.phase === 'away' &&
          frames.length === x.tick - hold.tick + 1 &&
          !sequence.step() &&
          sequence.sample() === x,
        'Missing terminal',
      )
      const exit = x
      const since = performance.now()
      const anchor = site(bits, accepted.bodyFixedUp, accepted.time),
        inspect = audit()
      const local = frames.map((frame, i) => {
        const point = anchor.sample(frame.ship, frame.time, frame)
        if (!i) return { frame, point }
        const prev = frames[i - 1]!
        const from = anchor.sample(prev.ship, prev.time, prev)
        const inferred = cue(from, prev.ship, prev.contact.stats.padClearance)
        check(Math.abs(inferred.throttle - frame.throttle) < 1e-12, 'Unexplained throttle')
        const balance = inspect(
          from,
          point,
          prev.ship,
          frame.ship,
          prev.temperature,
          frame.temperature,
          inferred.direction,
          frame.throttle,
          dt,
          true,
        )
        return { frame, point, balance }
      })
      // Admission to one observational comparison only. C3406 does not
      // provide a release. This is never a capability to advance that owner.
      let measured = false
      function reason(candidate: EarthFrame, from = owner, signal = ac.signal) {
        if (signal.aborted) return 'cancelled'
        if (measured) return 'repeated'
        if (
          from !== source.owner ||
          candidate.generation !== owner.generation ||
          !same(owner.sample(), accepted)
        )
          return 'stale'
        if (candidate.phase === 'supported') return 'supported'
        if (
          candidate.contact.stats.padClearance < 5 ||
          candidate.contact.stats.separationSeconds <= 1 ||
          candidate.contact.local.velocity.z <= 4
        )
          return 'unseparated'
        if (candidate.ship.frameId !== 'earth') return 'frame'
        if (!(candidate.ship.fuel > 1000)) return 'fuel'
        if (!paid(frames.at(-2)!, candidate, gate)) return 'unpaid'
        if (candidate !== sequence.sample() || candidate.phase !== 'away' || source.done)
          return 'invalid'
        return 'observe'
      }
      const stop = new AbortController()
      stop.abort()
      const controls = {
        cancelled: reason(exit, owner, stop.signal),
        stale: reason(exit, { ...owner }),
        supported: reason(hold),
        unseparated: reason(arm),
        invalid: reason(structuredClone(exit)),
        frame: reason({ ...exit, ship: { ...exit.ship, frameId: 'moon' } }),
        fuel: reason({ ...exit, ship: { ...exit.ship, fuel: 0 } }),
        unpaid: reason({ ...exit, time: frames.at(-2)!.time }),
        repeated: '',
      }
      check(reason(exit) === 'observe', 'Stale exit')
      measured = true
      const air = airborne(anchor, exit, inspect)
      controls.repeated = reason(exit)
      check(
        Object.entries(controls).every(([k, r]) => k === r) &&
          same(owner.sample(), accepted) &&
          exit === sequence.sample() &&
          !sequence.step(),
        'Control or mutation ' + JSON.stringify(controls),
      )
      timings.auditMs = performance.now() - since
      return { ...record, exit, anchor: anchor.anchor, local, air, controls }
    } finally {
      const terminal = sequence.sample()
      ac.abort()
      lifecycle.cancelled = ac.signal.aborted
      sequence.dispose()
      lifecycle.terminalRetained = sequence.sample() === terminal
      check(
        !sequence.step() && same(owner.sample(), accepted) && source.step() === 0,
        'Live after dispose',
      )
    }
  } finally {
    source.dispose()
    lifecycle.disposed = source.done
    check(source.done, 'Source disposal')
  }
}
