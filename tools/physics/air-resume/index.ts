import type { Pilot, Ship } from '../../../src/core/contracts'
import { createTicks } from '../../../src/flight/ticks'
import { createOrbitStepper } from '../../../src/physics'
import { surface } from '../../../src/planet'
import { createPilot } from '../../../src/ship'
import { createDescent } from '../../../src/ship/descent'
import { solarSystem } from '../../../src/universe/sol'
import {
  decisionStep,
  hoverEnd,
  type AirFrame,
  type AirPolicy,
  type PrepareAir,
} from '../../flight/air-link'
import type { EarthFrame } from '../../flight/earth-link'
import { freeze } from '../../flight/earth-sequence/picture'
import { idle } from '../../flight/earth-support/forces'
import { check, dt, same } from '../../flight/earth-support/rig'
import { admit } from './admit'

const active = (signal: AbortSignal) =>
  Reflect.get(AbortSignal.prototype, 'aborted', signal) === false
const dynamics = () => createOrbitStepper(solarSystem(), surface)

function stage(exit: EarthFrame, policy: AirPolicy, initial: ReturnType<typeof admit>) {
  const ship: Ship = structuredClone(exit.ship)
  const { local } = initial
  let { point } = initial
  const ascent = policy === 'ascent'
  const launch = createDescent(ship)
  let command: ReturnType<typeof launch.plan> = null
  const pilot = createPilot()
  const explicit: Pilot = {
    ...pilot,
    plan(s, c, _aim, level, node) {
      check(
        level === 0 &&
          !node &&
          (ascent
            ? command && same(c, command.controls) && s.hold === 'target'
            : same(c, idle) && s.hold === 'manual'),
        'Policy',
      )
      // Ignore the navigation default even in manual mode.
      const profile = pilot.plan(s, c, command?.target ?? { x: 0, y: 0, z: 0 }, level, node)
      check(
        profile.active === ascent && (!ascent || profile.cutoffSeconds! > dt),
        'Incomplete command',
      )
      return profile
    },
  }
  const orbit = dynamics()
  let preview: ReturnType<typeof dynamics> | undefined
  let ticks: ReturnType<typeof createTicks> | undefined
  function dispose() {
    launch.cancel()
    if (ticks) ticks.dispose()
    else {
      pilot.dispose()
      orbit.dispose()
      preview?.dispose()
    }
  }
  try {
    preview = dynamics()
    const t = (ticks = createTicks(
      ship,
      exit.time,
      orbit,
      preview,
      explicit,
      0,
      undefined,
      exit.shield,
    ))
    check(
      same(ship, exit.ship) &&
        t.current().time === exit.time &&
        t.inGas() &&
        t.entry.read().temperatureK === exit.temperature &&
        t.entry.read().shieldKg === exit.ablator,
      'Checkpoint',
    )
    function propose(steps: number): AirFrame {
      const sweptMargin = local.sweep(point, dt)
      const before = ship.fuel
      if (steps === 1) {
        if (ascent) launch.activate({ mode: 'hover', height: 20 })
        else check(t.hold('manual'), 'Cut')
      }
      if (ascent) {
        command = launch.plan(
          {
            velocity: point.local.velocity,
            clearance: point.gap,
            enu: point.enu,
            gravity: local.gravity,
          },
          idle,
          0,
        )
        check(command && command.controls.throttle > 0, 'Guidance')
        Object.assign(t.nav.controls, command.controls)
      }
      t.tick(dt, 0, 0)
      const stats = t.stats(),
        time = t.current().time,
        hw = pilot.stats()
      check(
        stats.ticks === steps &&
          stats.accepted === dt &&
          stats.reason === (ascent ? 'thrust' : 'normal') &&
          Math.abs(time - exit.time - steps / 60) < 4e-9 &&
          ship.frameId === 'earth' &&
          !ship.landed &&
          !t.contact &&
          !t.destroyed &&
          !t.nav.rails &&
          t.nav.warp === 1 &&
          !stats.warpDrops &&
          hw.lastPoweredSeconds === (ascent ? dt : 0) &&
          hw.assisting === ascent &&
          Math.abs(before - ship.fuel - Number(hw.lastFuelKg)) < 1e-8 &&
          ship.fuel >= 1000 &&
          (ascent ? ship.fuel < before : ship.fuel === before),
        'Refused tick',
      )
      point = local.sample(ship, time)
      const air = t.entry.sample(),
        shield = t.entry.read()
      check(
        point.gap > 0 &&
          point.clearance > 0 &&
          air.bodyId === 'earth' &&
          shield.shieldKg === exit.ablator &&
          shield.integrity === 1 &&
          shield.temperatureK < exit.temperature,
        'Outside domain',
      )
      return freeze(
        structuredClone({
          generation: exit.generation,
          time,
          tick: exit.tick + steps,
          ship,
          controls: t.nav.controls,
          shield,
          air,
          steps,
          policy,
          padGap: point.gap,
          clearance: point.clearance,
          sweptMargin,
        }),
      )
    }
    return { propose, dispose }
  } catch (error) {
    dispose()
    throw error
  }
}

// The retired receiver can never publish again. The only state observable
// outside it is the last deeply frozen, fully authorized endpoint.
export const prepareAir: PrepareAir = (exit, policy, anchor, terrain, signal, committed) => {
  const last = policy === 'ascent' ? hoverEnd : decisionStep
  let trial: ReturnType<typeof stage> | undefined
  let busy = false,
    retired = false
  let shown: AirFrame | undefined
  function dispose() {
    if (!trial) return
    retired = true
    const pending = trial
    trial = undefined
    EventTarget.prototype.removeEventListener.call(signal, 'abort', dispose)
    pending.dispose()
  }
  function permitted() {
    return !retired && active(signal) && committed() === true && !retired && active(signal)
  }
  function step(hold?: AirFrame) {
    if (busy) {
      retired = true
      return false
    }
    if (!trial || retired) return false
    // The first second is all the original request buys. Never advance
    // from the held frame on a bare step, or accept its copy or replay.
    const waiting = policy === 'ascent' && shown?.steps === decisionStep
    if (waiting ? hold !== shown : hold !== undefined) return false
    busy = true
    try {
      check(permitted(), 'No grant')
      const next = trial.propose((shown?.steps ?? 0) + 1)
      check(permitted(), 'Revoked')
      shown = next
      if (next.steps === last) dispose()
      return true
    } catch {
      dispose()
      return false
    } finally {
      busy = false
    }
  }
  try {
    check(
      (policy === 'ascent' || policy === 'coast') &&
        Number.isSafeInteger(exit.tick + last) &&
        active(signal) &&
        typeof committed === 'function' &&
        committed() === false,
      'Preparation',
    )
    trial = stage(exit, policy, admit(exit, structuredClone(anchor), terrain))
    EventTarget.prototype.addEventListener.call(signal, 'abort', dispose, { once: true })
    check(active(signal), 'Cancelled')
    return Object.freeze({ exit, policy, sample: () => shown, step, dispose })
  } catch {
    dispose()
    return undefined
  }
}
