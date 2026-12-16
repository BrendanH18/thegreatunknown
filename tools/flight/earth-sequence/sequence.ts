import type { ShieldState } from '../../../src/core/contracts'
import { createDepartureSupport } from '../../../src/ship/departure'
import { createDescent } from '../../../src/ship/descent'
import type { EarthFrame, EarthSequence, OpenEarthSequence } from '../earth-link'
import { frames, idle, stageTick, zero } from '../earth-support/forces'
import { check, dt, same, type OpenRig, type Rig } from '../earth-support/rig'
import type { ReturnSample } from '../return-guidance'
import { steering } from '../settling-flight/steer'
import { freeze, pictures } from './picture'

// The public entry binds only C2504. The probe wraps the same real rig to
// interrupt a load or acceptance inside its rollback boundary.
export function sequence(open: OpenRig): OpenEarthSequence {
  const attempts = new WeakSet<object>()
  return async (bits, owner, accepted, signal) => {
    check(!attempts.has(owner), 'Spent gate')
    attempts.add(owner)
    // Native brand check, including signals originating in another realm.
    check(typeof Reflect.get(AbortSignal.prototype, 'aborted', signal) === 'boolean', 'Signal')
    const gate = structuredClone(accepted),
      mask = new Uint8Array(bits),
      generation = owner.generation
    const rig = await open(mask, owner, accepted, signal)
    try {
      check(!signal.aborted && same(accepted, gate) && same(gate, owner.sample()), 'Stale gate')
      return bind(rig, mask, gate, generation, signal)
    } catch (error) {
      rig.dispose()
      throw error
    }
  }
}

type Status = Pick<EarthFrame, 'phase' | 'departure'>
type Stage = ReturnType<typeof stageTick>
function bind(
  rig: Rig,
  bits: Uint8Array,
  gate: ReturnSample,
  generation: number,
  signal: AbortSignal,
): EarthSequence {
  const patch = rig.patch,
    frame = frames(patch, gate.time),
    gravity = frame.gravity
  const ship = structuredClone(gate.ship),
    picture = pictures(bits, gate, ship)
  let last = rig.read(),
    shield: ShieldState = gate.shield
  check(
    !last.ticks && last.time === gate.time && last.stats.padClearance > 7 && patch.seed === 596,
    'Opening',
  )
  frame.verify(last.local, last.time, ship)
  const steeringLaw = steering(patch, last, gravity)
  const plan = { ...ship, hold: 'target' as const },
    landing = createDescent(plan)
  landing.activate({ mode: 'land' })
  const clock = { ticks: 0, debits: 0 }
  const state = {
    position: last.local.position,
    velocity: last.local.velocity,
    spin: last.local.angularVelocity,
  }
  const ground = () => ({
    gravity,
    clearance: last.stats.padClearance,
    velocity: state.velocity,
    enu: frame.enu(last.time),
  })
  let support: ReturnType<typeof createDepartureSupport> | undefined
  let launch: ReturnType<typeof createDescent> | undefined
  let cut = 0,
    offTicks = 0,
    firstPermit = 0,
    permitLosses = 0,
    permitted = false,
    paid = 0
  let busy = false,
    disposed = false
  let endpoint = picture(last, shield, gate.air, gate.controls)
  const snapshot = () => {
    const w = support?.stats()
    return {
      ...endpoint,
      generation,
      offTicks,
      streak: w?.streak ?? 0,
      driftMetres: w?.drift ?? 0,
      peakDepth: w?.peakDepth ?? 0,
      permitted,
      firstPermit,
      permitLosses,
    }
  }
  let shown: EarthFrame = freeze({ ...snapshot(), phase: 'descent', departure: false } as const)
  function publish(phase: Exclude<Status['phase'], 'refused'>) {
    const status =
      phase === 'supported'
        ? ({ phase, departure: true } as const)
        : ({ phase, departure: false } as const)
    shown = freeze({ ...snapshot(), ...status })
  }
  function refuse(reason: string) {
    if (shown.phase !== 'refused') {
      permitted = false
      shown = freeze({ ...snapshot(), phase: 'refused', departure: false, reason } as const)
    }
    return false
  }
  function eligible() {
    return (
      cut > 0 &&
      offTicks === 10800 &&
      clock.ticks === cut + offTicks &&
      clock.debits === cut &&
      Number.isSafeInteger(firstPermit) &&
      firstPermit >= cut + 3600 &&
      firstPermit <= clock.ticks &&
      !permitLosses &&
      permitted &&
      !!support?.permits(ship, ground())
    )
  }

  // Plan exactly one tick from the last accepted state. Only an armed
  // departure can leave motor-off mode. Guidance rechecks the same witness.
  function demand() {
    if (launch) {
      check(paid ? support?.separated(ground()) : eligible(), 'Support expired')
      ship.hold = 'target'
      const next = launch.plan(ground(), idle, 0)
      const stats = launch.stats()
      check(next, stats.phase)
      check(
        stats.phase === 'climbing' && stats.attitudeMargin >= 0 && next.controls.throttle > 0,
        'Invalid climb',
      )
      check(ship.fuel - stats.estimatedKg >= 1000, 'Reserve')
      return next
    }
    ship.hold = 'manual'
    if (cut) return { controls: idle, target: zero }
    Object.assign(plan, ship, { hold: 'target' })
    const base = landing.plan(ground(), idle, 0)
    check(base && ship.fuel - landing.stats().estimatedKg >= 1000, 'Guidance')
    return {
      controls: steeringLaw.plan(last, ship.dryMass + ship.fuel, base.controls.throttle, 0),
      target: zero,
    }
  }
  function tick() {
    const { controls, target } = demand()
    const powered = !cut || !!launch
    const stage = stageTick(frame, last, ship, shield, controls, target)
    let accepted: ReturnType<Stage['prepare']> | undefined
    const next = rig.advance(stage.load, (x) => {
      check(!disposed && !signal.aborted, 'Retired')
      check(x.ticks === clock.ticks + 1 && x.time === gate.time + x.ticks / 60, 'Clock')
      const a = x.stats
      check(!a.hull && a.penetration < 0.002 && a.closingMps < 0.5, 'Unsafe')
      if (paid)
        check(
          a.firstLoad < 0 && !a.loadedPads && !a.upNs && a.padClearance > 0 && a.penetration === 0,
          'Reload',
        )
      accepted = stage.prepare(x)
      const { ship: after, command } = accepted
      check(after.fuel >= 1000 && after.fuel <= ship.fuel, 'Fuel')
      if (!powered) check(!command.poweredSeconds && after.fuel === ship.fuel, 'Restart')
      if (launch)
        check(
          command.poweredSeconds === dt && command.assisting && after.fuel < ship.fuel,
          'Invalid debit',
        )
    })
    // C2504 returns only after C904 acceptance. A paid refusal still moves
    // the clock and publishes the complete command, pose and charge.
    const result = accepted!
    last = next
    clock.ticks++
    if (result.ship.fuel < ship.fuel) clock.debits++
    Object.assign(ship, result.ship)
    shield = result.shield
    const { local, stats: a } = last
    Object.assign(state, {
      position: local.position,
      velocity: local.velocity,
      spin: local.angularVelocity,
    })
    if (launch) {
      paid++
      permitted = ship.landed = false
      endpoint = picture(last, shield, result.air, result.command.controls)
      if (!support?.separated(ground()) || a.padClearance <= 0 || a.upNs !== 0)
        refuse('Unseparated')
      else if (a.padClearance >= 5) {
        if (local.velocity.z > 4 && a.separationSeconds > 1) publish('away')
        else refuse('Short climb')
      } else if (paid >= 240) refuse('Departure timeout')
      else publish('departing')
      return true
    }
    if (powered && (a.firstLoad >= 0 || a.padClearance <= 0)) {
      cut = clock.ticks
      landing.cancel()
    }
    if (a.firstLoad >= 0 && !support)
      support = createDepartureSupport(ship, { state, stats: () => last.stats }, clock)
    if (!powered) {
      offTicks++
      if (support) {
        ship.landed = support.observe(gravity)
        const valid = support.permits(ship, ground())
        if (permitted && !valid) permitLosses++
        permitted = ship.landed = valid
        if (valid && !firstPermit) firstPermit = clock.ticks
      }
    }
    endpoint = picture(last, shield, result.air, result.command.controls)
    if (offTicks === 10800) {
      const w = support?.stats()
      if (eligible()) publish('supported')
      else
        refuse(
          permitLosses
            ? 'Lost support'
            : !w || w.streak < 3600
              ? 'No minute'
              : w.drift >= 0.01
                ? 'Drift'
                : 'Overlap',
        )
    } else if (clock.ticks >= 12000) refuse('Descent timeout')
    else publish(cut ? 'settling' : 'descent')
    return true
  }
  function guard(action: () => boolean) {
    if (disposed || busy || shown.phase === 'refused' || shown.phase === 'away') return false
    busy = true
    const before = clock.ticks
    try {
      check(!signal.aborted && same(rig.read(), last) && !disposed, 'Stale gate')
      return action()
    } catch (e) {
      refuse(e instanceof Error ? e.message : 'Flight failure')
      rig.dispose()
      return clock.ticks !== before
    } finally {
      busy = false
    }
  }
  return Object.freeze({
    sample() {
      if (busy) throw Error('Reentrant sample')
      guard(() => false)
      return shown
    },
    step: () => guard(() => (shown.phase === 'supported' ? false : tick())),
    depart: (current: EarthFrame) =>
      guard(() => {
        if (current !== shown || shown.phase !== 'supported' || launch) return false
        check(eligible(), 'Support expired')
        launch = createDescent(ship)
        launch.activate({ mode: 'depart', height: 20, support: support! })
        publish('departing')
        return true
      }),
    dispose() {
      if (disposed) return
      disposed = true
      if (shown.phase !== 'away') refuse('Disposed')
      rig.dispose()
    },
  })
}
