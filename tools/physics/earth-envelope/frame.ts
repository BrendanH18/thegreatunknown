import { Matrix4, Quaternion, Vector3 } from 'three'
import type { Vec3 } from '../../../src/core/contracts'
import { createLocalPose } from '../../../src/core/localPose'
import { solarSystem } from '../../../src/universe/sol'
import type { ReturnSample } from '../../flight/return-guidance'
import type { earthGround } from '../../../src/planet/ground/earth'
import type { Patch } from '../../../src/planet/ground/contact'

export type Ground = ReturnType<typeof earthGround>
export const earth = solarSystem().bodies.find((b) => b.id === 'earth')!
export const v = (p: Vec3) => new Vector3().copy(p)
export function check(ok: unknown, why: string): asserts ok {
  if (!ok) throw Error(why)
}
const z = v(earth.pole).normalize()
const x = new Vector3(1, 0, 0).projectOnPlane(z).normalize()
export const omega = new Vector3(0, 0, earth.spinRate)
const inertialRate = z.clone().multiplyScalar(earth.spinRate)
const basis = (a: Vec3, b: Vec3, c: Vec3) =>
  new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(v(a), v(b), v(c))).normalize()

// Independent ecliptic equator construction. Use the accepted absolute TDB
// rather than summing durations or treating the pole as ecliptic north.
export function rotation(time: number) {
  const i = x.clone().applyAxisAngle(z, earth.primeMeridian + time * earth.spinRate)
  return basis(i, z.clone().cross(i), z)
}
function distance(a: Quaternion, b: Quaternion) {
  return Math.max(
    ...[new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)].map((axis) =>
      axis.clone().applyQuaternion(a).distanceTo(axis.applyQuaternion(b)),
    ),
  )
}
export function fixed(s: ReturnSample) {
  const q = rotation(s.time).invert(),
    ship = s.ship
  const position = v(ship.position).applyQuaternion(q)
  const velocity = v(ship.velocity).applyQuaternion(q).sub(omega.clone().cross(position))
  const attitude = q.clone().multiply(new Quaternion().copy(ship.attitude))
  const spin = v(ship.angularVelocity).applyQuaternion(attitude).sub(omega)
  return { position, velocity, attitude, spin }
}
export function audit(g: Ground) {
  const peak = { m: 0, mps: 0, axis: 0, radps: 0, height: 0, up: 0, drift: 0 }
  let tick = 0
  function accept(s: ReturnSample) {
    check(
      s.tick === ++tick && s.bodyId === 'earth' && s.ship.frameId === 'earth' && !s.ship.landed,
      'Nonconsecutive Earth sample',
    )
    const a = fixed(s),
      ship = s.ship
    const q = new Quaternion().copy(s.bodyRotation)
    const up = a.position.clone().normalize()
    const r = a.position.clone().applyQuaternion(q)
    const rel = a.velocity.clone().applyQuaternion(q)
    const radial = up.dot(a.velocity)
    const h = g.height(up)
    peak.m = Math.max(
      peak.m,
      r.distanceTo(ship.position),
      up.distanceTo(s.bodyFixedUp) * earth.radius,
    )
    peak.mps = Math.max(
      peak.mps,
      rel.distanceTo(s.relativeVelocity),
      rel.add(inertialRate.clone().cross(r)).distanceTo(ship.velocity),
    )
    const attitude = q.clone().multiply(a.attitude)
    peak.axis = Math.max(
      peak.axis,
      distance(attitude, new Quaternion().copy(ship.attitude)),
      Math.abs(1 - attitude.lengthSq()),
    )
    peak.radps = Math.max(
      peak.radps,
      a.spin
        .clone()
        .applyQuaternion(q)
        .add(inertialRate)
        .applyQuaternion(attitude.invert())
        .distanceTo(ship.angularVelocity),
    )
    peak.up = Math.max(peak.up, Math.abs(radial - s.up))
    peak.drift = Math.max(
      peak.drift,
      Math.abs(a.velocity.clone().addScaledVector(up, -radial).length() - s.drift),
    )
    const altitude = a.position.length() - earth.radius
    peak.height = Math.max(
      peak.height,
      Math.abs(altitude - h - s.clearance),
      Math.abs(altitude - s.altitude),
    )
    check(
      peak.m < 1e-7 &&
        peak.mps < 1e-8 &&
        peak.axis < 1e-12 &&
        peak.radps < 1e-11 &&
        peak.height < 1e-6 &&
        peak.up < 1e-8 &&
        peak.drift < 1e-8,
      'Fixed frame mismatch at ' + s.tick + ' ' + JSON.stringify(peak),
    )
  }
  return { accept, peak }
}

export function windowCheck(p: Patch, samples: ReturnSample[]) {
  check(samples.length === 601, 'Incomplete window')
  const last = samples[600]!
  check(
    last.phase === 'airborne' &&
      p.seed === 596 &&
      v(p.up).distanceTo(last.bodyFixedUp) < 1e-12 &&
      Math.abs(p.height + last.clearance - last.altitude) < 1e-6,
    'Stale ground anchor',
  )
  const parent = { id: earth.id, parent: null, position: new Vector3(), velocity: new Vector3() }
  const bridge = createLocalPose(earth, parent, 0, p.up, p.height, last.time)
  const enu = basis(p.east, p.north, p.up).invert()
  const anchor = v(p.up).multiplyScalar(p.radius + p.height)
  const peak = { m: 0, mps: 0, axis: 0, radps: 0, finiteDifferenceMps: 0 }
  const start = fixed(samples[0]!)
  let prior = start
  const track = samples.map((s, i) => {
    check(
      s.tick === last.tick - 600 + i &&
        s.stable >= 0 &&
        Math.abs(s.stable - i / 60) < 1e-9 &&
        s.accepted === 1 / 60 &&
        s.air.bodyId === 'earth' &&
        s.throttle > 0 &&
        s.warp === 1 &&
        Math.abs(s.time - last.time + (600 - i) / 60) < 1e-8,
      'Window time or thrust',
    )
    const a = fixed(s)
    const toLocal = (u: Vec3) => v(u).applyQuaternion(enu)
    const position = toLocal(a.position.clone().sub(anchor))
    const velocity = toLocal(a.velocity)
    const attitude = enu.clone().multiply(a.attitude)
    const spin = toLocal(a.spin)
    const local = {
      position: new Vector3(),
      velocity: new Vector3(),
      attitude: new Quaternion(),
      angularVelocity: new Vector3(),
    }
    const back = { ...local, frameId: 'earth' }
    bridge.sample(s.time)
    bridge.toLocal(s.ship, local)
    peak.m = Math.max(peak.m, position.distanceTo(local.position))
    peak.mps = Math.max(peak.mps, velocity.distanceTo(local.velocity))
    peak.axis = Math.max(peak.axis, distance(attitude, local.attitude))
    peak.radps = Math.max(peak.radps, spin.distanceTo(local.angularVelocity))
    bridge.toInertial({ position, velocity, attitude, angularVelocity: spin }, back)
    peak.m = Math.max(peak.m, back.position.distanceTo(s.ship.position))
    peak.mps = Math.max(peak.mps, back.velocity.distanceTo(s.ship.velocity))
    peak.axis = Math.max(peak.axis, distance(back.attitude, new Quaternion().copy(s.ship.attitude)))
    peak.radps = Math.max(peak.radps, back.angularVelocity.distanceTo(s.ship.angularVelocity))
    if (i) {
      const chord = a.position.clone().sub(prior.position).divideScalar(s.accepted)
      peak.finiteDifferenceMps = Math.max(
        peak.finiteDifferenceMps,
        chord.distanceTo(a.velocity.clone().lerp(prior.velocity, 0.5)),
      )
    }
    prior = a
    return {
      tick: s.tick,
      time: s.time,
      position,
      velocity,
      attitude,
      spin,
      fuel: s.fuel,
      temperature: s.temperature,
      midMass: s.midMass,
      throttle: s.throttle,
    }
  })
  check(
    peak.m < 1e-7 &&
      peak.mps < 1e-9 &&
      peak.axis < 1e-12 &&
      peak.radps < 1e-11 &&
      peak.finiteDifferenceMps < 0.0003,
    'Tangent frame mismatch ' + JSON.stringify(peak),
  )
  const begin = samples[0]!
  return {
    peak,
    track,
    start: track[0]!,
    end: track[600]!,
    inertialTravel: v(last.ship.position).distanceTo(begin.ship.position),
    fixedTravel: prior.position.distanceTo(start.position),
    horizontalTravel: Math.hypot(track[0]!.position.x, track[0]!.position.y),
    surfaceSpeed: omega.clone().cross(anchor).length(),
    transport: omega.clone().cross(prior.position).length(),
    inertialSpeed: v(last.ship.velocity).length(),
    relativeSpeed: prior.velocity.length(),
  }
}
