import { Quaternion, Vector3 } from 'three'
import type { Ship, Vec3 } from '../../../src/core/contracts'
import { relativeState } from '../../../src/core'
import { createEphemeris } from '../../../src/physics'
import { empty } from '../../../src/physics/integration'
import { solarSystem } from '../../../src/universe/sol'
import { check } from '../../flight/earth-support/rig'
import { earth, v } from '../earth-envelope/frame'
import { kg, nozzle, radians, rate, type Point } from './site'

export function discrepancy(error: number, reference: number) {
  return { absolute: error, relative: reference === 0 ? null : error / Math.abs(reference) }
}
function difference(a: Vector3, b: Vector3) {
  return discrepancy(a.distanceTo(b), b.length())
}

// Reconstruct the separated branch of C1206 from geometry. No controller
// activation, landing flag, claimed support or saved guidance is inferred.
export function cue(p: Point, ship: Ship, clearance: number) {
  const u = p.local.velocity
  const desired = Math.max(-5, Math.min(5, 0.4 * (20 - clearance)))
  const up = Math.max(0, p.gravity + 2 * (desired - u.z))
  const gain = 0.42 / Math.max(p.gravity, up, 1.5 * Math.hypot(u.x, u.y))
  const direction = new Vector3(-gain * u.x, -gain * u.y, 1).applyQuaternion(p.enu)
  const projection = nozzle(ship.attitude).dot(new Vector3(0, 0, 1).applyQuaternion(p.enu))
  return { direction, throttle: Math.min(1, (kg(ship) * up) / (240000 * projection)) }
}

// Work in ship axes independently of both propulsion planners.
// Calculate steering couples and the associated opposing nozzle flow.
export function motor(ship: Ship, target: Vec3 | null, throttle: number) {
  const alpha = new Vector3()
  if (target) {
    const local = v(target)
      .normalize()
      .applyQuaternion(new Quaternion().copy(ship.attitude).invert())
    const curve = new Vector3(local.y, -local.x, 0)
    const error = Math.atan2(curve.length(), -local.z)
    if (error >= 1e-9)
      alpha
        .copy(curve.length() < 1e-12 ? new Vector3(1, 0, 0) : curve.normalize())
        .multiplyScalar(Math.min(0.3, error))
    alpha.sub(ship.angularVelocity)
    alpha.divideScalar(Math.max(1 / 60, alpha.length() / 0.25))
  }
  const torque = alpha.clone().multiplyScalar(36000),
    main = 240000 * throttle
  const jets = (Math.abs(torque.x) + Math.abs(torque.y) + Math.abs(torque.z)) / 3
  return { alpha, torque, main, jets, flow: main / (450 * 9.80665) + jets / (300 * 9.80665) }
}

export function coldRate(t: number, flux: number) {
  return (flux - 0.85 * 5.670374419e-8 * (t ** 4 - 300 ** 4)) / 80000
}
export function audit() {
  const tree = createEphemeris(solarSystem())
  const root = tree.frame('earth')
  function tides(time: number, p: Vector3) {
    tree.sample(time)
    const acc = new Vector3(),
      x = empty()
    for (const s of tree.sources) {
      if (s.body.id === earth.id) continue
      relativeState(s.frame, root, x)
      const centre = v(x.position),
        d = centre.clone().sub(p)
      acc
        .addScaledVector(d, s.body.mu / d.length() ** 3)
        .addScaledVector(centre, -s.body.mu / centre.length() ** 3)
    }
    return acc
  }
  function step(
    start: Point,
    end: Point,
    a: Ship,
    b: Ship,
    temp: number,
    nextTemp: number,
    target: Vec3 | null,
    throttle: number,
    h: number,
    local: boolean,
  ) {
    const engine = motor(a, target, throttle)
    const mass = kg(a) - (engine.flow * h) / 2
    // Reconstruct the midpoint with a cubic Hermite interpolant and a
    // half-turn under constant body torque. Evaluate drag in moving gas.
    const p = v(a.position)
      .lerp(b.position, 0.5)
      .addScaledVector(v(a.velocity).sub(b.velocity), h / 8)
    const velocity = v(a.velocity).lerp(b.velocity, 0.5)
    const relative = velocity.sub(rate.clone().cross(p))
    const gas = earth.atmosphere!
    const rho = gas.density * Math.exp(-(p.length() - earth.radius) / gas.scaleHeight)
    const drag = relative.clone().multiplyScalar((-6 * rho * relative.length()) / mass)
    const gravity = p.clone().multiplyScalar(-earth.mu / p.length() ** 3)
    const tide = tides(start.time + h / 2, p)
    const turn = (t: number) => {
      const rotation = v(a.angularVelocity)
        .addScaledVector(engine.alpha, t / 2)
        .multiplyScalar(t)
      const angle = rotation.length()
      return new Quaternion()
        .copy(a.attitude)
        .multiply(new Quaternion().setFromAxisAngle(rotation.normalize(), angle))
    }
    const mid = turn(h / 2)
    const thrust = nozzle(mid).multiplyScalar(engine.main / mass)
    const base = gravity.clone().add(thrust).add(drag)
    const predicted = base.clone()
    if (!local) predicted.add(tide)
    const coriolis = rate.clone().cross(relative).multiplyScalar(-2)
    const centrifugal = rate.clone().cross(rate.clone().cross(p)).negate()
    const basis = start.enu.clone().slerp(end.enu, 0.5).invert()
    const enu = predicted.clone().add(centrifugal).add(coriolis).applyQuaternion(basis)
    const measured = v(b.velocity).sub(a.velocity).divideScalar(h)
    const measuredEnu = v(end.local.velocity).sub(start.local.velocity).divideScalar(h)
    const expectedSpin = v(a.angularVelocity).addScaledVector(engine.alpha, h)
    const torque = engine.torque.clone().applyQuaternion(mid)
    const flux = 1.74153e-4 * Math.sqrt(rho) * relative.length() ** 3
    const deltaK = h * coldRate(temp + (h / 2) * coldRate(temp, flux), flux)
    const deltaMass = engine.flow * h
    const dv = predicted.clone().multiplyScalar(h)
    const dx = v(a.velocity).lerp(b.velocity, 0.5).multiplyScalar(h)
    const impulse = predicted.clone().multiplyScalar(mass * h)
    const angular = p
      .clone()
      .cross(impulse)
      .addScaledVector(p.clone().cross(v(a.velocity).lerp(b.velocity, 0.5)), -deltaMass)
    const residual = {
      acceleration: difference(measured, predicted),
      enuAcceleration: difference(measuredEnu, enu),
      impulse: difference(measured.clone().multiplyScalar(mass * h), impulse),
      displacement: difference(v(b.position).sub(a.position), dx),
      velocity: difference(v(b.velocity).sub(a.velocity), dv),
      attitude: discrepancy(radians(turn(h), b.attitude), radians(a.attitude, turn(h))),
      spin: difference(v(b.angularVelocity), expectedSpin),
      angularImpulse: difference(
        end.spinL.clone().sub(start.spinL),
        torque.clone().multiplyScalar(h),
      ),
      orbitalMomentum: difference(end.orbitalL.clone().sub(start.orbitalL), angular),
      kelvin: discrepancy(Math.abs(nextTemp - temp - deltaK), deltaK),
      fuel: discrepancy(Math.abs(a.fuel - b.fuel - deltaMass), deltaMass),
    }
    check(
      h > 0 &&
        h <= 1 / 60 &&
        Math.abs(end.time - start.time - h) < 5e-9 &&
        kg(a) > 10000 &&
        kg(b) > 10000 &&
        temp < 1200 &&
        nextTemp < temp &&
        a.dryMass === b.dryMass &&
        Math.abs(b.deltaV - 450 * 9.80665 * Math.log1p(b.fuel / b.dryMass)) < 1e-8 &&
        Math.abs(b.heat - (nextTemp - 300) / 1200) < 1e-12 &&
        b.integrity === 1 &&
        residual.fuel.absolute < 1e-8 &&
        residual.kelvin.absolute < 1e-6 &&
        residual.attitude.absolute < 1e-5 &&
        residual.spin.absolute < 1e-5 &&
        residual.acceleration.absolute < (local ? 0.01 : 0.001) &&
        residual.enuAcceleration.absolute < (local ? 0.01 : 0.001) &&
        residual.displacement.absolute < (local ? 0.001 : 1e-5),
      'Mechanical or thermal residual ' + JSON.stringify(residual),
    )
    return {
      mass,
      netForce: predicted.clone().multiplyScalar(mass),
      measuredForce: measured.clone().multiplyScalar(mass),
      engine,
      target,
      throttle,
      h,
      gravity,
      tide,
      drag,
      thrust,
      torque,
      coriolis,
      centrifugal,
      predicted,
      enu,
      measured,
      measuredEnu,
      mainImpulse: thrust.clone().multiplyScalar(mass * h),
      impulse,
      rho,
      speed: relative.length(),
      flux,
      deltaK,
      deltaMass,
      residual,
    }
  }
  return step
}
export type Audit = ReturnType<typeof audit>
