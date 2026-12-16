import { Quaternion, Vector3 } from 'three'
import type { Body, Vec3 } from '../core/contracts'
import { bodyRotation } from '../core/frames'
import { createLocalPose, type LocalPose } from '../core/localPose'
import { preparePatch, type Patch } from '../planet/ground/contact'
import { groundSurface } from '../planet/ground/relief'
import { handoverSurface } from './handoverSurface'
import { same, surfaceAdmission, type Owner, type Expected } from './surfaceSessionAdmission'

export type Anchor = {
  seed: number
  direction: Vec3
  height: number
  epoch: number
  engineLevel: number
  generation: number
}
export function meshAt(moon: Body, direction: Vec3) {
  const job = preparePatch(moon.kind, moon.radius, 1106, direction)
  let p
  do p = job.advance(128)
  while (!p)
  return p
}
export function poseAt(moon: Body, p: Pick<Patch, 'up' | 'height'>, epoch: number) {
  const zero = { x: 0, y: 0, z: 0 }
  return createLocalPose(
    moon,
    { id: moon.id, position: zero, velocity: zero, parent: null },
    0,
    p.up,
    p.height,
    epoch,
  )
}
function requireSite(ok: unknown, why: string): asserts ok {
  if (!ok) throw RangeError(why)
}
const vec = (p: Vec3) => new Vector3().copy(p)

// Use the rendering rotation and explicitly include the full orbital
// transport velocity. A local pose alone is insufficient to admit a ship.
function checkPose(moon: Body, p: Patch, owner: Owner, origin: Vec3, local: LocalPose) {
  const q = new Quaternion()
  bodyRotation(moon, owner.time, q)
  const up = vec(p.up).applyQuaternion(q)
  const east = vec(p.east).applyQuaternion(q),
    north = vec(p.north).applyQuaternion(q)
  const anchor = up.clone().multiplyScalar(p.radius + p.height)
  const expand = (v: Vec3) =>
    east.clone().multiplyScalar(v.x).addScaledVector(north, v.y).addScaledVector(up, v.z)
  const position = expand(local.position).add(anchor)
  const omega = vec(moon.pole).normalize().multiplyScalar(moon.spinRate)
  const velocity = expand(local.velocity).add(new Vector3().crossVectors(omega, position))
  const { ship } = owner
  const attitude = new Quaternion().copy(ship.attitude)
  const relative = new Quaternion().copy(local.attitude)
  requireSite(Math.abs(relative.lengthSq() - 1) < 1e-8, 'Invalid local attitude')
  for (const axis of [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)])
    requireSite(
      expand(axis.clone().applyQuaternion(relative)).distanceTo(axis.applyQuaternion(attitude)) <
        1e-8,
      'Unverified attitude',
    )
  const spin = expand(local.angularVelocity).add(omega)
  requireSite(
    anchor.distanceTo(origin) < 1e-8 &&
      position.distanceTo(ship.position) < 1e-8 &&
      velocity.distanceTo(ship.velocity) < 1e-9 &&
      spin.distanceTo(vec(ship.angularVelocity).applyQuaternion(attitude)) < 1e-10,
    'Unverified rotating pose',
  )
}

function sameBytes(a: ArrayBufferView, b: ArrayBufferView) {
  if (a.constructor !== b.constructor || a.byteLength !== b.byteLength) return false
  const x = new Uint8Array(a.buffer, a.byteOffset, a.byteLength)
  const y = new Uint8Array(b.buffer, b.byteOffset, b.byteLength)
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false
  return true
}

// Bind one independent approach receipt before the candidate mesh arrives.
// Rebuild the entire quantised shape. A sample statistic, grade or checksum
// of a few pad locations alone cannot authenticate an arbitrary triangle.
export function reserveSite(
  moon: Body,
  anchor: Anchor,
  local: LocalPose,
  owner: Owner,
  expected: Expected,
) {
  const key = structuredClone(anchor),
    pose = structuredClone(local)
  const lease = surfaceAdmission(owner, expected)
  requireSite(
    moon.id === 'moon' &&
      moon.kind === 'rocky' &&
      moon.radius === 1737400 &&
      !moon.atmosphere &&
      key.seed === 1106 &&
      Math.abs(vec(key.direction).lengthSq() - 1) < 1e-12 &&
      key.generation === lease.generation &&
      key.epoch === lease.epoch &&
      key.engineLevel === lease.engineLevel,
    'Unmatched site receipt',
  )
  let used = false
  return (delivery: Anchor, input: Patch) => {
    requireSite(!used, 'Retired site')
    used = true
    requireSite(
      lease.unchanged(owner, expected) &&
        delivery.seed === key.seed &&
        delivery.generation === key.generation &&
        delivery.epoch === key.epoch &&
        delivery.engineLevel === key.engineLevel &&
        same(delivery.direction, key.direction) &&
        delivery.height === key.height,
      'Stale site',
    )
    const p = meshAt(moon, key.direction)
    requireSite(
      p.height === key.height &&
        input.kind === p.kind &&
        input.seed === p.seed &&
        input.radius === p.radius &&
        input.height === p.height &&
        input.peakGrade === p.peakGrade &&
        input.peakError === p.peakError &&
        same(input.up, p.up) &&
        same(input.east, p.east) &&
        same(input.north, p.north) &&
        sameBytes(input.vertices, p.vertices) &&
        sameBytes(input.indices, p.indices) &&
        sameBytes(input.excluded, p.excluded),
      'Noncoincident terrain',
    )
    requireSite(
      !p.excluded.some(Boolean) && p.peakError <= 0.001 && p.peakGrade <= 0.18,
      'Excluded terrain',
    )
    const bridge = poseAt(moon, p, lease.epoch)
    requireSite(same(bridge.origin.position, lease.site), 'Moving origin')
    checkPose(moon, p, owner, lease.site, pose)
    const metrics = shape(moon, p, lease.epoch)
    requireSite(lease.unchanged(owner, expected), 'Stale approach')
    // Return owned geometry, never the caller's buffers.
    return { patch: p, metrics }
  }
}

// Independent radial residual. Evaluate every vertex, every unique edge
// midpoint (including the perimeter and diagonals) and every centroid.
// Inset samples and later epochs exercise the rotating map and C1204 ray
// inversion. The outermost rays are deliberately outside C1204's domain.
function shape(moon: Body, p: Patch, epoch: number) {
  const oracle = groundSurface(() => p.seed)
  const contact = handoverSurface(moon, p)
  const u = vec(p.up),
    e = vec(p.east),
    n = vec(p.north)
  const r = p.radius + p.height,
    v = p.vertices
  const point = new Vector3()
  let vertexM = 0,
    edgeM = 0,
    centroidM = 0,
    perimeterM = 0,
    rayM = 0,
    rotationM = 0,
    samples = 0
  function residual(x: number, y: number, z: number) {
    point
      .copy(u)
      .multiplyScalar(r + z)
      .addScaledVector(e, x)
      .addScaledVector(n, y)
    const length = point.length()
    samples++
    return Math.abs(length - p.radius - oracle.height(moon, point.multiplyScalar(1 / length)))
  }
  for (let j = 0; j <= 128; j++)
    for (let i = 0; i <= 128; i++) {
      const k = 3 * (j * 129 + i),
        x = v[k]!,
        y = v[k + 1]!,
        z = v[k + 2]!
      vertexM = Math.max(vertexM, residual(x, y, z))
      if (i < 128) {
        const d = residual(x + 0.125, y, (z + v[k + 5]!) / 2)
        edgeM = Math.max(edgeM, d)
        if (!j || j === 128) perimeterM = Math.max(perimeterM, d)
      }
      if (j < 128) {
        const d = residual(x, y + 0.125, (z + v[k + 389]!) / 2)
        edgeM = Math.max(edgeM, d)
        if (!i || i === 128) perimeterM = Math.max(perimeterM, d)
      }
      if (i === 128 || j === 128) continue
      const sum = v[k + 5]! + v[k + 389]!
      edgeM = Math.max(edgeM, residual(x + 0.125, y + 0.125, sum / 2))
      centroidM = Math.max(
        centroidM,
        residual(x + 1 / 12, y + 1 / 12, (z + sum) / 3),
        residual(x + 1 / 6, y + 1 / 6, (v[k + 392]! + sum) / 3),
      )
    }
  const bridge = poseAt(moon, p, epoch)
  const q = new Quaternion()
  for (const t of [epoch, epoch + 60, epoch + 120]) {
    bridge.sample(t)
    bodyRotation(moon, t, q)
    q.invert()
    for (let i = 1; i < 129; i += 7)
      for (let j = 1; j < 129; j += 7) {
        const k = 3 * (j * 129 + i)
        bridge.impulseToInertial({ x: v[k]!, y: v[k + 1]!, z: v[k + 2]! }, point)
        point.add(bridge.origin.position).applyQuaternion(q)
        const h = point.length() - moon.radius
        point.normalize()
        rayM = Math.max(rayM, Math.abs(contact.height(moon, point) - h))
        rotationM = Math.max(rotationM, Math.abs(oracle.height(moon, point) - h))
      }
  }
  requireSite(
    vertexM < 1e-6 && rayM < 1e-7 && rotationM < 1e-6 && edgeM <= 0.001 && centroidM <= 0.001,
    'Oracle disagreement',
  )
  return { vertexM, edgeM, centroidM, perimeterM, rayM, rotationM, samples }
}
