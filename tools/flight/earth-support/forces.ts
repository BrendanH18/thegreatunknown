import { Matrix4, Quaternion, Vector3 } from 'three'
import type { Controls, Ship, Vec3 } from '../../../src/core/contracts'
import { createLocalPose, type LocalPose } from '../../../src/core/localPose'
import { airSample, evaluateAir } from '../../../src/physics/air'
import type { Patch } from '../../../src/planet/ground/contact'
import { createLocalForce } from '../../../src/ship/localForce'
import { createThermal, type ThermalState } from '../../../src/ship/thermal'
import { earth, rotation, v } from '../../physics/earth-envelope/frame'
import { check, dt, same, type Load, type Reading } from './rig'

export const zero = { x: 0, y: 0, z: 0 }
export const idle = { pitch: 0, yaw: 0, roll: 0, throttle: 0, strafe: 0, lift: 0, surge: 0 }
const axes = (patch: Patch) =>
  new Quaternion()
    .setFromRotationMatrix(new Matrix4().makeBasis(v(patch.east), v(patch.north), v(patch.up)))
    .normalize()
const omega = v(earth.pole).normalize().multiplyScalar(earth.spinRate)
export function frames(p: Patch, time: number) {
  const frame = { id: earth.id, parent: null, position: { ...zero }, velocity: { ...zero } }
  const bridge = createLocalPose(earth, frame, 0, p.up, p.height, time)
  const basis = axes(p)
  const enu = (tdb: number) => rotation(tdb).multiply(basis)
  // Independent Earth-fixed reconstruction, including both transports.
  function verify(local: LocalPose, t: number, ship: Ship) {
    const a = enu(t)
    const q = a.clone().multiply(new Quaternion().copy(local.attitude)).normalize()
    const pos = v(local.position)
      .add(new Vector3(0, 0, p.radius + p.height))
      .applyQuaternion(a)
    const velocity = v(local.velocity).applyQuaternion(a).add(omega.clone().cross(pos))
    const spin = v(local.angularVelocity)
      .applyQuaternion(a)
      .add(omega)
      .applyQuaternion(q.clone().invert())
    const error = {
      m: pos.distanceTo(ship.position),
      mps: velocity.distanceTo(ship.velocity),
      radps: spin.distanceTo(ship.angularVelocity),
      axis: Math.abs(1 - Math.abs(q.dot(new Quaternion().copy(ship.attitude)))),
    }
    check(
      error.m < 1e-7 && error.mps < 1e-8 && error.radps < 1e-10 && error.axis < 1e-12,
      'Frame discontinuity',
    )
    return error
  }
  return {
    bridge,
    verify,
    enu,
    radius: p.radius + p.height,
    gravity: earth.mu / (earth.radius + p.height) ** 2,
  }
}

export function stageTick(
  frame: ReturnType<typeof frames>,
  before: Reading,
  ship: Ship,
  shield: ThermalState,
  controls: Controls,
  target: Vec3,
) {
  const stage = structuredClone(ship)
  const engine = createLocalForce(stage)
  const id = engine.plan(controls, target, 0)
  const thermal = createThermal(shield)
  const gas = airSample()
  const { bridge } = frame
  const metrics = {
    mainNs: 0,
    jetNs: 0,
    dragNs: 0,
    dragJ: 0,
    maxAirError: 0,
    maxMassError: 0,
    maxHeatError: 0,
    maxForceError: 0,
  }
  let covered = 0,
    parts = 0,
    fuel = ship.fuel,
    temperature = shield.temperatureK
  const air = { ...zero }
  const load: Load = (from, to, local) => {
    check(from === covered && to > from && to <= dt, 'Broken load coverage')
    if (from === 0) check(same(local, before.local), 'Discontinuous first substep')
    const part = engine.sample(id, from, to, local.attitude)
    const { end, kg } = part,
      h = end - from
    bridge.sample(before.time + from)
    bridge.toInertial(local, stage)
    evaluateAir(earth, stage, kg, gas)
    bridge.impulseToLocal(gas.acceleration, air)
    const drag = v(air).multiplyScalar(kg)
    const speed = v(local.velocity).length()
    const r = Math.hypot(local.position.x, local.position.y, frame.radius + local.position.z)
    const rho =
      earth.atmosphere!.density * Math.exp((earth.radius - r) / earth.atmosphere!.scaleHeight)
    const scale = 6 * rho * speed
    metrics.maxAirError = Math.max(
      metrics.maxAirError,
      Math.abs(gas.speed - speed),
      Math.abs(rho - gas.density),
      drag.distanceTo(v(local.velocity).multiplyScalar(-scale)),
    )
    metrics.dragJ += gas.dissipationW * h
    metrics.dragNs += drag.length() * h
    // Reprice the actual body-axis command independently of C706. These
    // commands use the main nozzle and pure steering couples only.
    const q = new Quaternion().copy(local.attitude).normalize()
    const main = from < engine.stats().poweredSeconds ? 240000 * controls.throttle : 0
    const jets = v(part.torque).applyQuaternion(q.clone().invert())
    const flow = (Math.abs(jets.x) + Math.abs(jets.y) + Math.abs(jets.z)) / 3
    const used = h * (main / (450 * 9.80665) + flow / (300 * 9.80665))
    metrics.mainNs += main * h
    metrics.jetNs += flow * h
    metrics.maxForceError = Math.max(
      metrics.maxForceError,
      new Vector3(0, 0, -main).applyQuaternion(q).distanceTo(part.force),
    )
    metrics.maxMassError = Math.max(
      metrics.maxMassError,
      Math.abs(kg - (ship.dryMass + fuel - used / 2)),
    )
    fuel -= used
    // Compare the stock thermal integrator against a separate midpoint
    // energy balance. At this cold, slow gate no ablation is admissible.
    const flux = 1.74153e-4 * Math.sqrt(rho) * speed ** 3
    const rate = (t: number) => (flux - 0.85 * 5.670374419e-8 * (t ** 4 - 300 ** 4)) / 80000
    temperature += h * rate(temperature + (h * rate(temperature)) / 2)
    const heat = thermal.advance(
      { gas: 'earth', density: gas.density, speed: gas.speed, sinkK: 300 },
      h,
      0,
    )
    metrics.maxHeatError = Math.max(metrics.maxHeatError, Math.abs(heat.temperatureK - temperature))
    check(heat.shieldKg === shield.shieldKg && heat.integrity === 1, 'Outside cold envelope')
    covered = end
    parts++
    const force = drag.add(part.force)
    return { end, kg, force: { x: force.x, y: force.y, z: force.z }, torque: { ...part.torque } }
  }
  function prepare(next: Reading) {
    check(covered === dt && parts === next.stats.substeps, 'Incomplete tick')
    bridge.sample(next.time)
    bridge.toInertial(next.local, stage)
    const errors = frame.verify(next.local, next.time, stage)
    engine.commit(id, covered)
    const heat = thermal.stats()
    stage.heat = heat.heat
    stage.integrity = heat.integrity
    stage.dryMass = 5976 + heat.shieldKg
    metrics.maxMassError = Math.max(metrics.maxMassError, Math.abs(fuel - stage.fuel))
    check(
      metrics.maxAirError < 1e-7 &&
        metrics.maxMassError < 1e-7 &&
        metrics.maxHeatError < 1e-7 &&
        metrics.maxForceError < 1e-6,
      'Independent load check',
    )
    evaluateAir(earth, stage, stage.fuel + stage.dryMass, gas)
    return {
      ship: stage,
      shield: { ...heat },
      air: {
        bodyId: 'earth',
        speed: gas.speed,
        density: gas.density,
        pressurePa: gas.pressurePa,
        dynamicPa: gas.dynamicPa,
        dissipationW: gas.dissipationW,
      },
      command: { controls: { ...controls }, target: { ...target }, ...engine.stats() },
      audit: { ...metrics, ...errors },
    }
  }
  return { load, prepare }
}
