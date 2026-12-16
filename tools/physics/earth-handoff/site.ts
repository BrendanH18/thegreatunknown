import { Quaternion, Vector3 } from 'three'
import type { Ship, Vec3 } from '../../../src/core/contracts'
import type { LocalPose } from '../../../src/core/localPose'
import { earthGround } from '../../../src/planet/ground/earth'
import { earthPatch } from '../../../src/planet/ground/earthContact'
import { frames } from '../../flight/earth-support/forces'
import { check } from '../../flight/earth-support/rig'
import type { EarthFrame } from '../../flight/earth-link'
import { earth, rotation, v } from '../earth-envelope/frame'
import { padDistances } from '../solver-distance/geometry'

export const rate = v(earth.pole).normalize().multiplyScalar(earth.spinRate)
export const kg = (s: Ship) => s.dryMass + s.fuel
export const nozzle = (q: Ship['attitude']) => new Vector3(0, 0, -1).applyQuaternion(q)
export function radians(a: Ship['attitude'], b: Ship['attitude']) {
  const q = new Quaternion().copy(a).invert().multiply(new Quaternion().copy(b))
  return 2 * Math.atan2(Math.hypot(q.x, q.y, q.z), Math.abs(q.w))
}

export function site(bits: Uint8Array, up: Vec3, epoch: number) {
  const ground = earthGround(bits, 596)
  const patch = earthPatch(ground, up)
  check(!patch.excluded.some(Boolean), 'Excluded patch')
  const { bridge, enu, gravity, radius } = frames(patch, epoch)
  const distances = padDistances(patch)
  let ceiling = -Infinity
  for (let i = 2; i < patch.vertices.length; i += 3) ceiling = Math.max(ceiling, patch.vertices[i]!)
  // Same dry 3 x 3 mask stencil as C2404. Bound the continuous field
  // separately from the triangle ceiling and the mean orbital sphere.
  const cell = Math.PI / 4096
  check(Math.hypot(up.x, up.y) > 0.5, 'Polar')
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++) {
      const lon = (Math.floor(Math.atan2(up.y, up.x) / cell) + i + 0.5) * cell
      const lat = (Math.floor(Math.asin(up.z) / cell) + j + 0.5) * cell
      check(
        ground.dry(Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)),
        'Wet stencil',
      )
    }
  function sample(ship: Ship, time: number, accepted?: EarthFrame) {
    const { position: p, velocity: u, attitude: q, angularVelocity: w } = ship
    const a = enu(time)
    const inv = a.clone().invert()
    const local: LocalPose = {
      position: new Vector3(),
      velocity: new Vector3(),
      attitude: { x: 0, y: 0, z: 0, w: 1 },
      angularVelocity: new Vector3(),
    }
    bridge.sample(time)
    bridge.toLocal(ship, local)
    const l = accepted?.contact.local ?? local
    const transport = rate.clone().cross(p),
      relative = v(u).sub(transport)
    const spin = v(w).applyQuaternion(q)
    const rotated = spin.clone().sub(rate).applyQuaternion(inv)
    const x = v(p).applyQuaternion(inv)
    x.z -= radius
    const reverse = {
      m: x.distanceTo(l.position),
      mps: relative.clone().applyQuaternion(inv).distanceTo(l.velocity),
      rad: radians(inv.clone().multiply(new Quaternion().copy(q)), l.attitude),
      radps: rotated.distanceTo(l.angularVelocity),
    }
    const restored = structuredClone(ship)
    bridge.toInertial(l, restored)
    const forward = {
      m: v(p).distanceTo(restored.position),
      mps: v(u).distanceTo(restored.velocity),
      rad: radians(q, restored.attitude),
      radps: v(w).distanceTo(restored.angularVelocity),
    }
    for (const diff of [forward, reverse])
      check(
        diff.m < 1e-7 && diff.mps < 1e-8 && diff.rad < 1e-10 && diff.radps < 1e-10,
        'Frame mismatch ' + JSON.stringify(diff),
      )
    const radial = v(p).normalize()
    const normal = radial.clone().applyQuaternion(rotation(time).invert())
    const altitude = v(p).length() - earth.radius,
      clearance = altitude - ground.height(normal)
    const gaps = distances(l).mesh,
      gap = Math.min(...gaps)
    if (accepted) {
      check(
        Math.abs(accepted.clearance - clearance) < 1e-6 &&
          Math.abs(accepted.altitude - altitude) < 1e-7 &&
          Math.abs(gap - accepted.contact.stats.padClearance) < 1e-5 &&
          relative.distanceTo(accepted.relativeVelocity) < 1e-8 &&
          radians(rotation(time), accepted.bodyRotation) < 1e-10,
        'Endpoint geometry',
      )
    }
    return {
      time,
      local: l,
      enu: a,
      gravity,
      altitude,
      clearance,
      gaps,
      gap,
      relative,
      transport,
      spin,
      up: relative.dot(radial),
      orbitalL: v(p).cross(u).multiplyScalar(kg(ship)),
      spinL: spin.clone().multiplyScalar(36000),
      forward,
      reverse,
    }
  }
  function sweep(s: ReturnType<typeof sample>, dt: number) {
    // All seven boxes and four spherical feet fit a rotation-independent
    // 11 m ball. 100 m/s² bounds translation here even at full thrust.
    const p = s.local.position,
      speed = s.relative.length()
    check(speed < 12 && dt > 0 && dt <= 1 / 60 && s.gap > 0, 'Outside sweep domain')
    const reach = 11 + speed * dt + 50 * dt * dt
    const bound = Math.min(
      s.clearance - 1.063 * reach,
      p.z - ceiling - reach,
      16 - Math.max(Math.abs(p.x), Math.abs(p.y)) - reach,
    )
    check(bound > 0, 'No positive swept margin')
    return bound
  }
  return {
    sample,
    sweep,
    gravity,
    enu,
    anchor: { epoch, up: patch.up, height: patch.height, radius, ceiling, grade: patch.peakGrade },
  }
}
export type Site = ReturnType<typeof site>
export type Point = ReturnType<Site['sample']>
