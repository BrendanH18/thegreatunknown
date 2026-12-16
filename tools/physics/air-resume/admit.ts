import { Quaternion } from 'three'
import { arrivalTime } from '../../../src/flight/arrival'
import { digest, partLimit } from '../../../src/game/chunkedDigest'
import { airSample, evaluateAir, publishAir } from '../../../src/physics/air'
import { maskBytes } from '../../../src/planet/ground/earth'
import { earthStand } from '../../../src/ship/departure'
import type { PrepareAir } from '../../flight/air-link'
import type { EarthFrame } from '../../flight/earth-link'
import { idle } from '../../flight/earth-support/forces'
import { check, dt, same } from '../../flight/earth-support/rig'
import { earth, rotation, v } from '../earth-envelope/frame'
import { kg, site } from '../earth-handoff/site'

// A085 is synchronous. Commit to the concatenated lowercase SHA-256 hex
// digests of successive 384 KiB slices of the verified C905 bytes. The
// independent probe checks both this construction and the whole-file hash.
export const root = 'a362941f22377a6b5e44d90bd25028c6799261e617cc127d090684d7046022cc'

// At this exit C904 has taken four equal substeps. Its last mass is
// sampled half a substep before the endpoint. Only the main and three
// steering couples can be drawing fuel. Bound the L1 torque by sqrt(3)
// times the C706 limit. The source still has to verify the full ledger.
export function plausibleDebit(lastKg: number, finalKg: number, throttle: number) {
  const main = (240000 * throttle) / (450 * 9.80665)
  const jets = (Math.sqrt(3) * 36000 * 0.25) / (3 * 300 * 9.80665)
  const extra = lastKg - finalKg - (main * dt) / 8
  return extra >= -1e-10 && extra <= (jets * dt) / 8 + 1e-10
}

function mask(input: Uint8Array) {
  check(input instanceof Uint8Array && input.length === maskBytes, 'Mask size')
  const copy = new Uint8Array(input)
  let hex = ''
  for (let i = 0; i < copy.length; i += partLimit) hex += digest(copy.subarray(i, i + partLimit))
  check(digest(new TextEncoder().encode(hex)) === root, 'Mask digest')
  return copy
}

function immutable(x: unknown): boolean {
  if (typeof x === 'number') return Number.isFinite(x)
  if (!x || typeof x !== 'object') return typeof x === 'string' || typeof x === 'boolean'
  return (
    Object.isFrozen(x) &&
    Reflect.ownKeys(x).every((k) => {
      const d = Object.getOwnPropertyDescriptor(x, k)
      return typeof k === 'string' && d?.enumerable && 'value' in d && immutable(d.value)
    })
  )
}

export function admit(x: EarthFrame, anchor: Parameters<PrepareAir>[2], terrain: Uint8Array) {
  check(immutable(x), 'Mutable or invalid exit')
  const { ship: s, contact: c, shield: h } = x
  const a = c.stats
  check(
    x.phase === 'away' &&
      x.departure === false &&
      x.permitted === false &&
      Number.isSafeInteger(x.offTicks) &&
      x.offTicks >= earthStand.ticks &&
      x.offTicks <= earthStand.timeout &&
      Number.isSafeInteger(x.streak) &&
      x.streak >= earthStand.ticks &&
      x.streak <= x.offTicks &&
      Number.isSafeInteger(x.firstPermit) &&
      x.firstPermit > x.offTicks &&
      x.firstPermit < c.ticks &&
      c.ticks - x.firstPermit <= 240 &&
      x.permitLosses === 0 &&
      x.driftMetres >= 0 &&
      x.driftMetres < earthStand.drift &&
      x.peakDepth >= 0 &&
      x.peakDepth <= earthStand.depth &&
      Number.isSafeInteger(x.generation) &&
      x.generation > 0 &&
      Number.isSafeInteger(x.tick + 60) &&
      x.tick > c.ticks &&
      Number.isSafeInteger(c.ticks) &&
      c.ticks > x.offTicks &&
      x.time === c.time &&
      x.elapsed === x.time - arrivalTime &&
      anchor.time + c.ticks / 60 === x.time &&
      Math.abs(v(anchor.bodyFixedUp).length() - 1) < 1e-12,
    'History or clock',
  )
  check(
    a.padClearance >= 5 &&
      c.local.velocity.z > 4 &&
      a.separationSeconds > 1 &&
      a.hull === false &&
      a.penetration === 0 &&
      a.loadedPads === 0 &&
      a.firstLoad === -1 &&
      a.contactSeconds === 0 &&
      a.upNs === 0 &&
      a.eastNs === 0 &&
      a.northNs === 0 &&
      a.impulseSeconds === 0 &&
      s.hold === 'target' &&
      s.frameId === 'earth' &&
      s.landed === false &&
      Number.isFinite(x.throttle) &&
      x.throttle > 0 &&
      x.throttle <= 1 &&
      same(x.controls, { ...idle, throttle: x.throttle }),
    'Departure',
  )
  check(
    x.fuel === s.fuel &&
      s.fuel > 1000 &&
      s.dryMass === 5976 + x.ablator &&
      x.ablator > 0 &&
      a.substeps === 4 &&
      plausibleDebit(a.kg, kg(s), x.throttle) &&
      Math.abs(s.deltaV - 450 * 9.80665 * Math.log1p(s.fuel / s.dryMass)) < 1e-8 &&
      x.temperature === h.temperatureK &&
      x.temperature > 300 &&
      x.temperature < 1200 &&
      x.ablator === h.shieldKg &&
      x.integrity === 1 &&
      s.integrity === 1 &&
      h.integrity === 1 &&
      'heat' in h &&
      'damage' in h &&
      'shieldKgS' in h &&
      'proxy' in h &&
      'damagePerSecond' in h &&
      s.heat === h.heat &&
      h.heat === (x.temperature - 300) / 1200 &&
      h.damage === 0 &&
      h.shieldKgS === 0 &&
      h.proxy === false &&
      h.damagePerSecond === 0,
    'Mass or thermal state',
  )
  const gas = airSample(),
    reading = { ...x.air }
  evaluateAir(earth, s, kg(s), gas)
  publishAir(reading, 'earth', gas)
  check(
    same(reading, x.air) &&
      Math.abs(new Quaternion().copy(s.attitude).length() - 1) < 1e-12 &&
      Math.abs(new Quaternion().copy(c.local.attitude).length() - 1) < 1e-6 &&
      v(s.position)
        .normalize()
        .applyQuaternion(rotation(x.time).invert())
        .distanceTo(x.bodyFixedUp) < 1e-10,
    'Air or attitude',
  )
  const local = site(mask(terrain), anchor.bodyFixedUp, anchor.time)
  const point = local.sample(s, x.time, x)
  check(
    Math.abs(point.up - x.up) < 1e-8 &&
      Math.abs(point.relative.length() - x.relativeSpeed) < 1e-8 &&
      Math.abs(point.relative.clone().cross(v(s.position).normalize()).length() - x.drift) < 1e-8,
    'Radial speed',
  )
  local.sweep(point, dt)
  return { local, point }
}
