import { Vector3 } from 'three'
import { evaluateAir, airSample } from '../../../src/physics/air'
import { createThermal } from '../../../src/ship/thermal'
import { engineExhaust, thrust } from '../../../src/ship/burn'
import type { ReturnSample } from '../../flight/return-guidance'
import { check, earth, fixed, omega, rotation, v } from './frame'

const ve = engineExhaust(0)
const gas = earth.atmosphere!
const central = (r: Vector3) => r.clone().multiplyScalar(-earth.mu / r.length() ** 3)
export function field(r: Vector3, u: Vector3, m: number) {
  const gravity = central(r)
  const centrifugal = omega.clone().cross(omega.clone().cross(r)).negate()
  const coriolis = omega.clone().cross(u).multiplyScalar(-2)
  const rho = gas.density * Math.exp((earth.radius - r.length()) / gas.scaleHeight)
  const drag = u.clone().multiplyScalar((-6 * rho * u.length()) / m)
  return { gravity, centrifugal, coriolis, drag, rho, effective: gravity.clone().add(centrifugal) }
}

function rotating(initial: ReturnSample) {
  const a = fixed(initial)
  const r = a.position,
    u = a.velocity
  let temperature = initial.temperature
  function advance(h: number, mass: number, thrustFixed: Vector3) {
    // Explicit midpoint in fixed Earth axes. Gravity and centrifugal
    // acceleration use the full radius, including the moving anchor.
    function derivative(p: Vector3, w: Vector3) {
      const f = field(p, w, mass)
      return { a: f.effective.add(f.coriolis).add(f.drag).add(thrustFixed), rho: f.rho }
    }
    const w = u.clone().addScaledVector(derivative(r, u).a, h / 2)
    const mid = derivative(r.clone().addScaledVector(u, h / 2), w)
    r.addScaledVector(w, h)
    u.addScaledVector(mid.a, h)
    // Strictly cooling, stock, sub-ablation window only.
    const heat = 1.74153e-4 * Math.sqrt(mid.rho) * w.length() ** 3
    const rate = (k: number) => (heat - 0.85 * 5.670374419e-8 * (k ** 4 - 300 ** 4)) / 80000
    check(temperature < 1200 && rate(temperature) < 0, 'Outside thermal model')
    temperature += h * rate(temperature + (rate(temperature) * h) / 2)
    return { rho: mid.rho, speed: w.length() }
  }
  return {
    r,
    u,
    advance,
    get temperature() {
      return temperature
    },
  }
}
export function replay(samples: ReturnSample[]) {
  const first = samples[0]!
  const model = rotating(first)
  const peak = {
    m: 0,
    mps: 0,
    kelvin: 0,
    midSpeed: 0,
    midDensity: 0,
    midKg: 0,
    fuelKg: 0,
    thrustN: 0,
  }
  let fuel = first.fuel
  for (const s of samples.slice(1)) {
    const dt = s.accepted,
      c = s.controls
    check(
      !c.strafe &&
        !c.lift &&
        !c.surge &&
        s.ablator === first.ablator &&
        s.integrity === 1 &&
        s.ship.dryMass === 5976 + s.ablator &&
        s.ship.fuel === s.fuel,
      'Unexpected mass or jets',
    )
    const N = thrust * s.throttle
    const flow =
      N / ve + (3000 * (Math.abs(c.pitch) + Math.abs(c.yaw) + Math.abs(c.roll))) / (300 * 9.80665)
    peak.midKg = Math.max(
      peak.midKg,
      Math.abs(s.midMass - (s.ship.dryMass + fuel - (flow * dt) / 2)),
    )
    fuel -= flow * dt
    const acc = v(s.acceleration).applyQuaternion(rotation(s.time - dt / 2).invert())
    peak.thrustN = Math.max(peak.thrustN, Math.abs(acc.length() * s.midMass - N))
    const mid = model.advance(dt, s.midMass, acc),
      actual = fixed(s)
    peak.midSpeed = Math.max(peak.midSpeed, Math.abs(mid.speed - s.air.speed))
    peak.midDensity = Math.max(peak.midDensity, Math.abs(mid.rho - s.air.density))
    peak.fuelKg = Math.max(peak.fuelKg, Math.abs(fuel - s.fuel))
    peak.kelvin = Math.max(peak.kelvin, Math.abs(model.temperature - s.temperature))
    peak.m = Math.max(peak.m, model.r.distanceTo(actual.position))
    peak.mps = Math.max(peak.mps, model.u.distanceTo(actual.velocity))
  }
  check(
    peak.m < 0.0002 &&
      peak.mps < 0.00004 &&
      peak.kelvin < 1e-5 &&
      peak.midSpeed < 0.0001 &&
      peak.midDensity < 1e-6 &&
      peak.midKg < 1e-7 &&
      peak.fuelKg < 1e-7 &&
      peak.thrustN < 1e-6,
    'Replay mismatch ' + JSON.stringify(peak),
  )
  return peak
}

// Detached six-second sensitivity only. Constant body spin and main
// throttle, no jets, steering, tides, ground effects or accepted steps.
export function estimate(s: ReturnSample, powered: boolean) {
  check(
    s.phase === 'airborne' &&
      s.stable >= 10 &&
      s.ablator > 0 &&
      s.integrity === 1 &&
      s.fuel > 1500 &&
      s.altitude > 950 &&
      s.clearance > 750 &&
      s.relativeSpeed < 1.6,
    'Outside forecast domain',
  )
  const force = powered ? s.throttle * thrust : 0
  const flow = force / ve
  const axis = v(s.ship.angularVelocity).normalize()
  const w = v(s.ship.angularVelocity).length()
  function acceleration(t: number) {
    const mass = s.ship.dryMass + s.fuel - flow * t
    const a = new Vector3(0, 0, -force / mass)
    if (w) a.applyAxisAngle(axis, w * t)
    return { a: a.applyQuaternion(s.ship.attitude), mass }
  }
  const local = rotating(s)
  const h = 1 / 60
  function reference() {
    const position = v(s.ship.position),
      velocity = v(s.ship.velocity)
    const backing = createThermal(s.shield),
      air = airSample()
    // Inertial kick-drift midpoint. Use the stock gas and thermal evaluators
    // and recompute every stage from this reference's own position and speed.
    function step(t: number, dt: number) {
      const start = acceleration(t)
      evaluateAir(earth, { position, velocity }, start.mass, air)
      const mid = {
        position: position.clone().addScaledVector(velocity, dt / 2),
        velocity: velocity
          .clone()
          .addScaledVector(central(position).add(air.acceleration).add(start.a), dt / 2),
      }
      const engine = acceleration(t + dt / 2)
      evaluateAir(earth, mid, engine.mass, air)
      position.addScaledVector(mid.velocity, dt)
      velocity.addScaledVector(central(mid.position).add(air.acceleration).add(engine.a), dt)
      const state = backing.advance(
        { gas: 'earth', density: air.density, speed: air.speed, sinkK: 300 },
        dt,
        0,
      )
      check(state.shieldKg === s.ablator && state.integrity === s.integrity, 'Thermal limit')
    }
    return { position, velocity, step, backing }
  }
  const full = reference(),
    fine = reference()
  const peak = { m: 0, mps: 0, kelvin: 0, refinementM: 0, refinementMps: 0 }
  for (let i = 0; i < 360; i++) {
    const t = i * h,
      mid = t + h / 2
    const engine = acceleration(mid)
    local.advance(h, engine.mass, engine.a.applyQuaternion(rotation(s.time + mid).invert()))
    full.step(t, h)
    fine.step(t, h / 2)
    fine.step(mid, h / 2)
    const q = rotation(s.time + t + h)
    const p = local.r.clone().applyQuaternion(q)
    const vel = omega.clone().cross(local.r).add(local.u).applyQuaternion(q)
    peak.m = Math.max(peak.m, p.distanceTo(fine.position))
    peak.mps = Math.max(peak.mps, vel.distanceTo(fine.velocity))
    peak.kelvin = Math.max(
      peak.kelvin,
      Math.abs(local.temperature - fine.backing.stats().temperatureK),
    )
    peak.refinementM = Math.max(peak.refinementM, full.position.distanceTo(fine.position))
    peak.refinementMps = Math.max(peak.refinementMps, full.velocity.distanceTo(fine.velocity))
    check(p.length() - earth.radius > 650 && s.fuel - flow * (t + h) > 1001, 'Estimate guard')
  }
  check(
    peak.m < 0.002 &&
      peak.mps < 0.001 &&
      peak.kelvin < 1e-5 &&
      peak.refinementM < 0.002 &&
      peak.refinementMps < 0.001,
    'Reference disagreement ' + JSON.stringify(peak),
  )
  const up = local.r.clone().normalize()
  const delta = local.r.clone().sub(fixed(s).position)
  return {
    seconds: 6,
    powered,
    delta,
    down: -local.u.dot(up),
    drift: local.u.clone().projectOnPlane(up).length(),
    altitude: local.r.length() - earth.radius,
    temperature: local.temperature,
    shieldKg: s.ablator,
    integrity: s.integrity,
    fuel: s.fuel - 6 * flow,
    peak,
  }
}

export function budget(s: ReturnSample) {
  // Optimistic vertical impulse budget at steady descent. Even near the
  // equator and 1.6 m/s, rotation and drag cannot offset 0.1 m/s².
  const dv = ve * Math.log((s.ship.dryMass + s.fuel) / (s.ship.dryMass + 1000))
  const seconds = dv / 9.7
  const required = (s.clearance - 11) / 1.55
  return { dv, seconds, required, shortfall: required - seconds }
}
