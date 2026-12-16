import { Vector3 } from 'three'
import type { Pilot, Propulsion, Ship, StepResult } from '../../../src/core/contracts'
import { createEntry } from '../../../src/flight/entry'
import { createTicks } from '../../../src/flight/ticks'
import { createOrbitStepper } from '../../../src/physics'
import { surface } from '../../../src/planet'
import { createPilot } from '../../../src/ship'
import { createDescent } from '../../../src/ship/descent'
import { solarSystem } from '../../../src/universe/sol'
import type { EarthFrame } from '../../flight/earth-link'
import { idle } from '../../flight/earth-support/forces'
import { check, dt, same } from '../../flight/earth-support/rig'
import { v } from '../earth-envelope/frame'
import { cue, type Audit } from './balance'
import { kg, radians, type Site } from './site'

const dynamics = () => createOrbitStepper(solarSystem(), surface)

// Subdivide only the first accepted demand, preserving pilot pulse,
// burn clock and mass function. Re-sample the accepted air each part.
function split(site: Site, x: EarthFrame, profile: Propulsion, n: number) {
  const ship = structuredClone(x.ship)
  const entry = createEntry(ship, x.shield)
  const orbit = dynamics()
  const h = dt / n
  const result: StepResult = { seconds: 0, frameId: '', rails: false, reason: 'normal' }
  const air = []
  try {
    for (let i = 0; i < n; i++) {
      const offset = h * i,
        time = x.time + offset
      site.sweep(site.sample(ship, time), h)
      const shifted: Propulsion = {
        active: profile.active,
        massAt: (t) => profile.massAt!(offset + t),
        accelerationAt: (t, out) => profile.accelerationAt(offset + t, out),
      }
      orbit.sample(time)
      orbit.advance(ship, ship.frameId, shifted, time, h, false, result, entry.trial)
      check(
        result.seconds === h &&
          !result.rails &&
          result.frameId === 'earth' &&
          result.reason === (profile.active ? 'thrust' : 'normal'),
        'Split boundary',
      )
      entry.prepare(h, 0)
      check(!entry.commit() && entry.sample().bodyId === 'earth', 'Split thermal regime')
      air.push({ ...entry.sample() })
    }
    return {
      position: ship.position,
      velocity: ship.velocity,
      kg: profile.massAt!(dt),
      kelvin: entry.read().temperatureK,
      air,
    }
  } finally {
    entry.dispose()
    orbit.dispose()
  }
}
type Mode = 'ascent' | 'coast' | 'implicit'
function trial(site: Site, x: EarthFrame, audit: Audit, mode: Mode, parts: number) {
  const ship: Ship = structuredClone(x.ship)
  const pilot = createPilot()
  const launch = createDescent(ship)
  let point = site.sample(ship, x.time, x)
  let command: ReturnType<typeof launch.plan> = null
  let count = 0
  function demand(profile: Propulsion, aim: Vector3) {
    check(
      profile.massAt && (!profile.active || profile.cutoffSeconds! > dt),
      'Unavailable full demand',
    )
    const mid = new Vector3()
    profile.accelerationAt(dt / (2 * parts), mid)
    return {
      aim,
      mid,
      midMass: profile.massAt(dt / (2 * parts)),
      powered: profile.active,
      refine: count === 0 && parts === 1 ? [1, 2, 4].map((n) => split(site, x, profile, n)) : [],
    }
  }
  let planned: ReturnType<typeof demand> | undefined
  const adapter: Pilot = {
    ...pilot,
    plan(s, c, aim, level, node) {
      check(!planned && !node && level === 0, 'Unexpected plan')
      const profile = pilot.plan(s, c, command?.target ?? aim, level, node)
      planned = demand(profile, v(aim))
      return profile
    },
  }
  function read() {
    check(planned, 'No pilot sample')
    const sample = planned
    planned = undefined
    return sample
  }
  const orbit = dynamics(),
    preview = dynamics()
  const t = createTicks(ship, x.time, orbit, preview, adapter, 0, undefined, x.shield)
  try {
    const start = {
      ship: structuredClone(ship),
      point,
      shield: { ...t.entry.read() },
      air: { ...t.entry.sample() },
      target: t.nav.target,
      controls: { ...t.nav.controls },
    }
    check(
      same(ship, x.ship) &&
        t.current().time === x.time &&
        start.shield.temperatureK === x.temperature &&
        start.shield.shieldKg === x.ablator &&
        t.inGas() &&
        !t.warp(2),
      'Startup reset',
    )
    if (mode === 'ascent') launch.activate({ mode: 'hover', height: 20 })
    if (mode === 'coast') check(t.hold('manual'), 'Coast cut')
    const h = dt / parts,
      steps = []
    for (; count < (mode === 'implicit' ? 1 : 60 * parts); count++) {
      const before = structuredClone(ship)
      const temp = t.entry.read().temperatureK
      const margin = site.sweep(point, h)
      const predicted = cue(point, ship, point.gap)
      if (mode === 'ascent') {
        command = launch.plan(
          {
            velocity: point.local.velocity,
            clearance: point.gap,
            enu: point.enu,
            gravity: site.gravity,
          },
          idle,
          0,
        )
        check(
          command &&
            v(command.target).distanceTo(predicted.direction) < 1e-11 &&
            Math.abs(command.controls.throttle - predicted.throttle) < 1e-12,
          'Uncommanded ascent',
        )
        Object.assign(t.nav.controls, command.controls)
      }
      t.tick(h, 0, 0)
      const stats = { ...t.stats() },
        time = t.current().time
      check(
        stats.ticks === count + 1 &&
          stats.accepted === h &&
          stats.reason === (mode === 'coast' ? 'normal' : 'thrust') &&
          Math.abs(time - x.time - h * (count + 1)) < 4e-9 &&
          ship.frameId === 'earth' &&
          !ship.landed &&
          !t.contact &&
          !t.destroyed &&
          !t.nav.rails &&
          t.nav.warp === 1,
        'Tick refusal ' + JSON.stringify(stats),
      )
      const plan = read(),
        next = site.sample(ship, time)
      const air = { ...t.entry.sample() },
        shield = { ...t.entry.read() },
        controls = { ...t.nav.controls }
      const target = mode === 'coast' ? null : command ? v(command.target) : plan.aim
      const balance = audit(
        point,
        next,
        before,
        ship,
        temp,
        shield.temperatureK,
        target,
        controls.throttle,
        h,
        false,
      )
      const { engine } = balance
      const hardware = pilot.stats()
      check(
        hardware.engineLevel === 0 &&
          hardware.hold === ship.hold &&
          hardware.assisting === (mode !== 'coast') &&
          hardware.translationKgS === 0 &&
          hardware.lastPoweredSeconds === (plan.powered ? h : 0) &&
          Math.abs(Number(hardware.lastFuelKg) - balance.deltaMass) < 1e-8 &&
          Math.abs(Number(hardware.torqueKgS) - engine.jets / (300 * 9.80665)) < 1e-9,
        'Unexplained hardware state',
      )
      check(
        next.gap > 0 &&
          next.clearance > 0 &&
          air.bodyId === 'earth' &&
          Math.abs(air.speed - balance.speed) < 1e-4 &&
          Math.abs(air.density - balance.rho) < 1e-6 &&
          Math.abs(plan.midMass - balance.mass) < 1e-8 &&
          Math.abs(plan.mid.length() * plan.midMass - engine.main) < 1e-6 &&
          Math.abs(shield.convectiveWm2 - balance.flux) < 1e-5 &&
          shield.shieldKg === x.ablator &&
          ship.fuel > 1000 &&
          (mode === 'coast'
            ? !plan.powered &&
              ship.fuel === x.fuel &&
              same(before.angularVelocity, ship.angularVelocity)
            : plan.powered && ship.fuel < before.fuel),
        'Gas, mass or charge',
      )
      steps.push({
        count: count + 1,
        fromTick: x.tick + Math.floor(count / parts),
        margin,
        plan,
        aimError: plan.aim.angleTo(predicted.direction),
        controls,
        stats,
        pilot: { ...hardware },
        ship: structuredClone(ship),
        point: next,
        air,
        shield,
        balance,
      })
      point = next
    }
    return { mode, parts, start, steps }
  } finally {
    launch.cancel()
    t.dispose()
    check(orbit.stats().disposed && preview.stats().disposed, 'Undisposed dynamics')
  }
}

export function airborne(site: Site, x: EarthFrame, audit: Audit) {
  const measure = (mode: Mode) => {
    const full = trial(site, x, audit, mode, 1)
    const half = trial(site, x, audit, mode, 2)
    const cadence = [1, 8, 60].map((tick) => {
      const a = full.steps[tick - 1]!,
        b = half.steps[tick * 2 - 1]!
      return {
        tick,
        m: v(a.ship.position).distanceTo(b.ship.position),
        mps: v(a.ship.velocity).distanceTo(b.ship.velocity),
        rad: radians(a.ship.attitude, b.ship.attitude),
        radps: v(a.ship.angularVelocity).distanceTo(b.ship.angularVelocity),
        kelvin: b.shield.temperatureK - a.shield.temperatureK,
        kg: b.ship.fuel - a.ship.fuel,
      }
    })
    const first = full.steps[0]!
    const refinement = first.plan.refine.map((x) => ({
      m: v(first.ship.position).distanceTo(x.position),
      mps: v(first.ship.velocity).distanceTo(x.velocity),
      kg: kg(first.ship) - x.kg,
      kelvin: first.shield.temperatureK - x.kelvin,
    }))
    check(
      refinement.every(
        (d) => d.m < 1e-6 && d.mps < 1e-6 && Math.abs(d.kg) < 1e-8 && Math.abs(d.kelvin) < 1e-7,
      ),
      'Split mismatch',
    )
    return { full, half, cadence, refinement }
  }
  const ascent = measure('ascent'),
    coast = measure('coast')
  const implicit = trial(site, x, audit, 'implicit', 1)
  check(
    implicit.steps[0]!.aimError > 3 && implicit.steps[0]!.controls.throttle === 0,
    'Implicit aim changed',
  )
  return { ascent, coast, implicit }
}
