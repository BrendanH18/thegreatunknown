import { Matrix4, Quaternion, Vector3 } from 'three'
import type { LocalPose } from '../../../src/core/localPose'
import { createLocalPose } from '../../../src/core/localPose'
import { arrivalTime } from '../../../src/flight/arrival'
import type { Patch } from '../../../src/planet/ground/contact'
import { earthPatch } from '../../../src/planet/ground/earthContact'
import { engineExhaust, thrust } from '../../../src/ship/burn'
import type { ReturnSample } from '../../flight/return-guidance'
import { check, earth, fixed, omega, rotation, v, type Ground } from '../earth-envelope/frame'
import { field } from '../earth-envelope/motion'
import { footprint, inspect, terrain } from '../earth-envelope/terrain'

export interface Owner {
  readonly generation: number
  sample(): ReturnSample
}

// Compare the complete detached callback (including decisions and air), or
// an entire patch. Do not rely on a header, extrema or JSON's NaN handling.
function same(a: unknown, b: unknown): boolean {
  if (typeof a === 'number') return Number.isFinite(a) && a === b
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return a === b
  if (Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return false
  if (a instanceof Float32Array || a instanceof Uint32Array || a instanceof Uint8Array) {
    if (!ArrayBuffer.isView(b) || a.byteLength !== b.byteLength) return false
    const bytes = new Uint8Array(b.buffer, b.byteOffset, b.byteLength)
    return new Uint8Array(a.buffer, a.byteOffset, a.byteLength).every((x, i) => x === bytes[i])
  }
  const keys = Object.keys(a)
  return (
    keys.length === Object.keys(b).length &&
    keys.every((k) => Object.hasOwn(b, k) && same(Reflect.get(a, k), Reflect.get(b, k)))
  )
}

export function toPatch(p: Patch, s: ReturnSample) {
  const a = fixed(s)
  const turn = new Quaternion()
    .setFromRotationMatrix(new Matrix4().makeBasis(v(p.east), v(p.north), v(p.up)))
    .invert()
  const position = a.position
    .clone()
    .addScaledVector(v(p.up), -p.radius - p.height)
    .applyQuaternion(turn)
  const velocity = a.velocity.clone().applyQuaternion(turn)
  const attitude = turn.clone().multiply(a.attitude)
  const spin = a.spin.clone().applyQuaternion(turn)
  const forces = field(a.position, a.velocity, s.ship.dryMass + s.fuel)
  const down = forces.effective.clone().applyQuaternion(turn).normalize()
  return { position, velocity, attitude, spin, down }
}

export function bridge(p: Patch, s: ReturnSample) {
  const parent = { id: earth.id, parent: null, position: new Vector3(), velocity: new Vector3() }
  const converter = createLocalPose(earth, parent, 0, p.up, p.height, s.time)
  return (x: ReturnSample) => {
    const zero = () => ({ x: 0, y: 0, z: 0 })
    const local: LocalPose = {
      position: zero(),
      velocity: zero(),
      attitude: { ...zero(), w: 1 },
      angularVelocity: zero(),
    }
    converter.sample(x.time)
    converter.toLocal(x.ship, local)
    const a = toPatch(p, x)
    check(
      a.position.distanceTo(local.position) < 1e-7 &&
        a.velocity.distanceTo(local.velocity) < 1e-9 &&
        a.spin.distanceTo(local.angularVelocity) < 1e-10 &&
        Math.abs(1 - Math.abs(a.attitude.dot(new Quaternion().copy(local.attitude)))) < 1e-12,
      'Frame disagreement',
    )
    return local
  }
}

export function power(s: ReturnSample) {
  const c = s.controls
  check(
    s.throttle > 0 &&
      s.throttle <= 1 &&
      c.throttle === s.throttle &&
      c.roll === 0 &&
      c.surge === 0 &&
      c.strafe === 0 &&
      c.lift === 0 &&
      Math.hypot(c.pitch, c.yaw) <= 1 + 1e-10,
    'Unexpected command',
  )
  const main = thrust * s.throttle
  const reaction = 3000 * (Math.abs(c.pitch) + Math.abs(c.yaw))
  const flow = main / engineExhaust(0) + reaction / (300 * 9.80665)
  const mass = s.ship.dryMass + s.fuel
  check(
    s.ship.dryMass === 5976 + s.ablator &&
      s.ship.fuel === s.fuel &&
      s.fuel >= 2501 &&
      s.fuel <= 18000 &&
      Math.abs(s.ship.deltaV - engineExhaust(0) * Math.log1p(s.fuel / s.ship.dryMass)) < 1e-7 &&
      Math.abs(mass + (flow * s.accepted) / 2 - s.midMass) < 1e-7 &&
      Math.abs(v(s.acceleration).length() * s.midMass - main) < 1e-6,
    'Fuel or thrust',
  )
  const air = s.air,
    gas = earth.atmosphere!
  check(
    s.shield.integrity === 1 &&
      s.ship.integrity === 1 &&
      s.integrity === 1 &&
      s.ablator > 0 &&
      s.ablator <= 24 &&
      s.shield.shieldKg === s.ablator &&
      s.ship.heat === s.shield.heat &&
      Math.abs((s.temperature - 300) / 1200 - s.ship.heat) < 1e-12 &&
      !s.shield.proxy &&
      s.shield.shieldKgS === 0 &&
      s.shield.damage === 0 &&
      Math.abs(s.shield.convectiveWm2 - 1.74153e-4 * Math.sqrt(air.density) * air.speed ** 3) <
        1e-7 &&
      Math.abs(s.shield.radiativeWm2 - 0.85 * 5.670374419e-8 * (s.temperature ** 4 - 300 ** 4)) <
        1e-7 &&
      s.shield.temperatureK === s.temperature &&
      s.temperature > 300 &&
      s.temperature < 1200 &&
      air.bodyId === 'earth' &&
      air.density > 0 &&
      air.speed >= 0 &&
      air.speed < 12 &&
      Math.abs(air.pressurePa - (gas.pressure * air.density) / gas.density) < 1e-7 &&
      Math.abs(air.dynamicPa - 0.5 * air.density * air.speed ** 2) < 1e-8 &&
      Math.abs(air.dissipationW - 6 * air.density * air.speed ** 3) < 1e-7,
    'Thermal or gas',
  )
  return { main, reaction, flow, mass }
}

// Bound all points in the 12 m ball through the following tick. At these
// latitudes the surrounding C905 cells are over 2 km wide. On a constant
// land stencil the C305 <4 gradient is scaled by 0.015, rounded out for
// projection. Neither this bound nor the facet residual implies support.
export function margin(
  g: Ground,
  s: Pick<ReturnSample, 'bodyFixedUp' | 'relativeSpeed' | 'clearance'>,
) {
  const { x, y, z } = s.bodyFixedUp
  const cell = Math.PI / 4096
  check(g.seed === 596 && Math.hypot(x, y) > 0.5 && g.dry(x, y, z), 'Wet or polar')
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++) {
      const lon = (Math.floor(Math.atan2(y, x) / cell) + i + 0.5) * cell
      const lat = (Math.floor(Math.asin(z) / cell) + j + 0.5) * cell
      check(
        g.dry(Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)),
        'Wet stencil',
      )
    }
  const radius = 12 + s.relativeSpeed / 60 + 100 / 3600
  const lower = s.clearance - radius * 1.063
  check(s.relativeSpeed >= 0 && s.relativeSpeed < 12 && lower > 3, 'Unsafe sweep')
  return lower
}

function qualify(g: Ground, s: ReturnSample) {
  check(
    s.bodyId === 'earth' &&
      s.ship.frameId === 'earth' &&
      !s.ship.landed &&
      !s.paused &&
      s.accepted === 1 / 60 &&
      s.warp === 1 &&
      s.stable >= 10 &&
      Number.isSafeInteger(s.tick) &&
      s.tick > 0 &&
      s.time - arrivalTime === s.elapsed &&
      Number.isFinite(s.time) &&
      s.event === 'thrust' &&
      s.actions.length > 0,
    'Inactive flight',
  )
  const low = s.phase === 'gate'
  check(
    low
      ? s.actions.includes('climb') &&
          s.clearance >= 15.99 &&
          s.clearance <= 16.01 &&
          s.up >= -0.25 &&
          s.up <= -0.15
      : ((s.phase === 'checkpoint' && s.actions.includes('lower')) || s.phase === 'climbing') &&
          Math.abs(s.clearance - 54) <= 0.01 &&
          Math.abs(s.up) <= 0.001,
    'Outside split',
  )
  const a = fixed(s),
    up = a.position.clone().normalize()
  const q = rotation(s.time)
  const altitude = a.position.length() - earth.radius
  const supplied = new Quaternion().copy(s.bodyRotation)
  check(
    Math.min(
      Math.hypot(q.x - supplied.x, q.y - supplied.y, q.z - supplied.z, q.w - supplied.w),
      Math.hypot(q.x + supplied.x, q.y + supplied.y, q.z + supplied.z, q.w + supplied.w),
    ) < 1e-12 &&
      Math.abs(1 - a.attitude.lengthSq()) < 1e-12 &&
      up.distanceTo(s.bodyFixedUp) < 1e-12 &&
      Math.abs(altitude - s.altitude) < 1e-7 &&
      Math.abs(altitude - g.height(up) - s.clearance) < 1e-6 &&
      a.velocity.clone().applyQuaternion(q).distanceTo(s.relativeVelocity) < 1e-8 &&
      Math.abs(a.velocity.length() - s.relativeSpeed) < 1e-8 &&
      Math.abs(up.dot(a.velocity) - s.up) < 1e-8 &&
      Math.abs(a.velocity.clone().projectOnPlane(up).length() - s.drift) < 1e-8 &&
      s.drift >= 0 &&
      s.drift <= 0.05 &&
      a.spin.length() < 0.005,
    'Frame or terrain',
  )
  const swept = margin(g, s)
  const load = power(s)
  const f = field(a.position, a.velocity, load.mass)
  const engine = v(s.acceleration).applyQuaternion(rotation(s.time - s.accepted / 2).invert())
  const nozzle = new Vector3(0, 0, -1).applyQuaternion(a.attitude)
  const net = f.effective.clone().add(f.coriolis).add(f.drag).add(engine)
  check(
    Math.abs(f.rho - s.air.density) < 1e-6 &&
      Math.abs(s.relativeSpeed - s.air.speed) < 0.001 &&
      net.length() < 0.05 &&
      nozzle.distanceTo(engine.normalize()) < 0.001,
    'Unsteady or misaligned',
  )
  return {
    kind: low ? ('gate' as const) : ('checkpoint' as const),
    contact: false as const,
    tick: s.tick,
    time: s.time,
    swept,
    load,
    net,
    transport: omega.clone().cross(a.position).length(),
  }
}

// Private off-thread observer. The live session, not a serialised sample,
// is the authority. Capture a private copy and spend the attempt on any
// check, including failure. Neither operation issues a flight command.
export async function earthSplit(bits: Uint8Array) {
  const g = await terrain(bits)
  return (owner: Owner, accepted: ReturnSample) => {
    const generation = owner.generation
    const s = structuredClone(accepted)
    function live(current: Owner) {
      check(
        current === owner &&
          Number.isSafeInteger(generation) &&
          generation > 0 &&
          same(s, owner.sample()) &&
          owner.generation === generation,
        'Stale acceptance',
      )
    }
    live(owner)
    const report = qualify(g, s)
    const patch = earthPatch(g, s.bodyFixedUp)
    const mesh = inspect(g, patch)
    check(mesh.reasons.length === 0, 'Unregistered mesh')
    const local = bridge(patch, s)(s)
    const a = toPatch(patch, s)
    const pads = footprint(patch, a.position, a.attitude, a.down)
    check(!pads.flags && pads.lowest > 7 && pads.radius > 2.5 && pads.margin > 10, 'Pad shadow')
    let used = false
    return {
      patch: structuredClone(patch),
      local: structuredClone(local),
      check(current: Owner, candidate: Patch, pose: LocalPose) {
        check(!used, 'Consumed ticket')
        used = true
        check(same(patch, candidate), 'Patch mismatch')
        check(same(local, pose), 'Local pose mismatch')
        live(current)
        return { ...report, mesh, pads }
      },
    }
  }
}
