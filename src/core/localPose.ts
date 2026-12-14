import type { Body, Borrowed, Frame, Quaternion, Ship, State, Vec3 } from './contracts'
import { createTangent } from './tangent.ts'

type OrbitPose = Pick<Ship, keyof State | 'frameId' | 'attitude' | 'angularVelocity'>

/** Active ship-to-ENU attitude. Both velocities are ground-relative in ENU. */
export interface LocalPose extends State {
  attitude: Quaternion
  angularVelocity: Vec3
}

function vector(): Vec3 {
  return { x: 0, y: 0, z: 0 }
}

function copy(out: Vec3, v: Vec3) {
  out.x = v.x
  out.y = v.y
  out.z = v.z
}

function write(out: Vec3, x: number, y: number, z: number) {
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z))
    throw new RangeError('Non-finite vector')
  out.x = x
  out.y = y
  out.z = z
}

function unit(out: Quaternion, x: number, y: number, z: number, w: number) {
  const scale = 1 / Math.sqrt(x * x + y * y + z * z + w * w)
  out.x = x * scale
  out.y = y * scale
  out.z = z * scale
  out.w = w * scale
}

// The columns of the active ENU-to-inertial rotation are [east north up].
// Recover a multiple of the quaternion using a large component, even at π.
function basis(e: Vec3, n: Vec3, u: Vec3, out: Quaternion) {
  const trace = e.x + n.y + u.z
  if (trace > 0) unit(out, n.z - u.y, u.x - e.z, e.y - n.x, 1 + trace)
  else if (e.x >= n.y && e.x >= u.z) unit(out, 1 + e.x - n.y - u.z, n.x + e.y, u.x + e.z, n.z - u.y)
  else if (n.y >= u.z) unit(out, n.x + e.y, 1 - e.x + n.y - u.z, u.y + n.z, u.x - e.z)
  else unit(out, u.x + e.z, u.y + n.z, 1 - e.x - n.y + u.z, e.y - n.x)
}

function compose(a: Quaternion, sign: 1 | -1, b: Quaternion, out: Quaternion) {
  const { x, y, z, w } = b
  // Accept single-precision contact readings, renormalize in double precision.
  if (!(Math.abs(x * x + y * y + z * z + w * w - 1) < 1e-5))
    throw new RangeError('Expected a unit attitude')
  unit(
    out,
    a.w * x + sign * (a.x * w + a.y * z - a.z * y),
    a.w * y + sign * (a.y * w + a.z * x - a.x * z),
    a.w * z + sign * (a.z * w + a.x * y - a.y * x),
    a.w * w - sign * (a.x * x + a.y * y + a.z * z),
  )
}

function rotate(q: Quaternion, sign: 1 | -1, v: Vec3, out: Vec3) {
  const { x, y, z, w } = q
  const scale = 2 / (x * x + y * y + z * z + w * w)
  const i = scale * (y * v.z - z * v.y)
  const j = scale * (z * v.x - x * v.z)
  const k = scale * (x * v.y - y * v.x)
  write(
    out,
    v.x + sign * w * i + y * k - z * j,
    v.y + sign * w * j + z * i - x * k,
    v.z + sign * w * k + x * j - y * i,
  )
}

/** One bridge per patch. Sample at the tree epoch. Use separate caller-owned
 * outputs, with the orbital state already in the anchor body's frame. */
export function createLocalPose(
  body: Body,
  parent: Frame,
  index: number,
  direction: Readonly<Vec3>,
  height: number,
  time: number,
) {
  const patch = createTangent(body, parent, index, direction, height, time)
  const { east, north, up, origin } = patch
  const axes = { x: 0, y: 0, z: 0, w: 1 }
  const attitude = { ...axes }
  const rate = vector()
  const point = { id: 'ship', parent, position: vector(), velocity: vector() }
  const state = { position: vector(), velocity: vector() }
  basis(east, north, up, axes)

  // The signed rotation vector is constant in this body-fixed patch.
  const spin = vector()
  const { x, y, z } = body.pole
  const scale = body.spinRate / Math.hypot(x, y, z)
  write(spin, x * scale, y * scale, z * scale)
  rotate(axes, -1, spin, spin)

  function sample(epoch: number) {
    patch.sample(epoch)
    basis(east, north, up, axes)
  }

  function publish(out: LocalPose | OrbitPose) {
    const { position: p, velocity: v, angularVelocity: w, attitude: q } = out
    if (p === v || p === w || v === w) throw new RangeError('Expected distinct output vectors')
    copy(p, state.position)
    copy(v, state.velocity)
    copy(w, rate)
    q.x = attitude.x
    q.y = attitude.y
    q.z = attitude.z
    q.w = attitude.w
  }

  function toLocal(ship: Borrowed<OrbitPose>, out: LocalPose) {
    if (ship.frameId !== parent.id) throw new RangeError('Wrong orbital frame')
    copy(point.position, ship.position)
    copy(point.velocity, ship.velocity)
    patch.toLocal(point, state)
    compose(axes, -1, ship.attitude, attitude)
    rotate(attitude, 1, ship.angularVelocity, rate)
    write(rate, rate.x - spin.x, rate.y - spin.y, rate.z - spin.z)
    publish(out)
  }

  function toInertial(local: Borrowed<LocalPose>, out: OrbitPose) {
    if (out.frameId !== parent.id) throw new RangeError('Wrong orbital frame')
    patch.toInertial(local, state)
    compose(axes, 1, local.attitude, attitude)
    const w = local.angularVelocity
    write(rate, w.x + spin.x, w.y + spin.y, w.z + spin.z)
    rotate(local.attitude, -1, rate, rate)
    publish(out)
  }

  // Free vectors have neither an origin offset nor a transport term.
  function impulseToInertial(local: Readonly<Vec3>, out: Vec3) {
    rotate(axes, 1, local, out)
  }

  function impulseToLocal(inertial: Readonly<Vec3>, out: Vec3) {
    rotate(axes, -1, inertial, out)
  }

  return { origin, sample, toLocal, toInertial, impulseToInertial, impulseToLocal }
}
