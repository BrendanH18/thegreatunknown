import type { Body, Borrowed, Frame, State, Vec3 } from './contracts'
import { bodyRotation, relativeState } from './frames.ts'

function vector(x = 0, y = 0, z = 0): Vec3 {
  return { x, y, z }
}

function unit({ x, y, z }: Readonly<Vec3>): Vec3 {
  const length = Math.hypot(x, y, z)
  if (!(Math.abs(length - 1) < 1e-12)) throw new RangeError('Expected a unit direction')
  return vector(x / length, y / length, z / length)
}

// Geographic east follows increasing longitude, even on retrograde bodies.
// Inside the polar cap use the zero-meridian limit (+Y), projected tangent
// by crossing with ∓X. The choice is fixed for the lifetime of the patch.
function fixedEast({ x, y, z }: Vec3): Vec3 {
  const horizontal = Math.hypot(x, y)
  if (horizontal >= 1e-8) return vector(-y / horizontal, x / horizontal, 0)
  const scale = Math.sign(z) / Math.hypot(y, z)
  return vector(0, z * scale, -y * scale)
}

export function cross(a: Vec3, b: Vec3, out: Vec3): void {
  out.x = a.y * b.z - a.z * b.y
  out.y = a.z * b.x - a.x * b.z
  out.z = a.x * b.y - a.y * b.x
}

function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z
}

function write(out: State, x: number, y: number, z: number, vx: number, vy: number, vz: number) {
  if (
    out.position === out.velocity ||
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    !Number.isFinite(z) ||
    !Number.isFinite(vx) ||
    !Number.isFinite(vy) ||
    !Number.isFinite(vz)
  ) {
    throw new RangeError('Expected finite state and distinct output vectors')
  }
  out.position.x = x
  out.position.y = y
  out.position.z = z
  out.velocity.x = vx
  out.velocity.y = vy
  out.velocity.z = vz
}

/** Vectors are borrowed until the next sample. Only the origin is an
 * inertially parallel Frame. Supply separate, caller-owned state outputs. */
interface Tangent {
  readonly origin: Borrowed<Frame>
  readonly east: Readonly<Vec3>
  readonly north: Readonly<Vec3>
  readonly up: Readonly<Vec3>
  sample(epoch: number): void
  toLocal(point: Frame, out: State): void
  toInertial(local: State, out: State): void
}

/** Attach a body-fixed unit direction at height metres above mean radius. */
export function createTangent(
  body: Body,
  parent: Frame,
  index: number,
  direction: Readonly<Vec3>,
  height: number,
  time: number,
): Tangent {
  const radius = body.radius + height
  const { spinRate, primeMeridian } = body
  const pole = unit(body.pole)
  if (
    !body.id ||
    parent.id !== body.id ||
    !Number.isSafeInteger(index) ||
    index < 0 ||
    !(body.radius > 0 && radius > 0) ||
    !Number.isFinite(radius) ||
    pole.z < 0 ||
    !Number.isFinite(primeMeridian) ||
    !Number.isFinite(spinRate * radius)
  ) {
    throw new RangeError('Invalid surface anchor')
  }

  const fixedUp = unit(direction)
  const east0 = fixedEast(fixedUp)
  const speed = spinRate * radius
  const drift = vector(-speed * fixedUp.y, speed * fixedUp.x, 0)
  const omega = vector(pole.x * spinRate, pole.y * spinRate, pole.z * spinRate)
  // Preserve bodyRotation's exact meridian cutoff, even if renormalizing
  // the pole for angular velocity moved its projection across 1e-8.
  const rotation = { ...body, pole: { ...body.pole } }
  const q = { x: 0, y: 0, z: 0, w: 1 }
  const east = vector(),
    north = vector(),
    up = vector()
  const origin: Frame = {
    id: `local/${body.id}/${index}`,
    parent,
    position: vector(),
    velocity: vector(),
  }
  const delta = { position: vector(), velocity: vector() }
  const transport = vector()

  // Apply the quaternion's equatorial columns and the known third column
  // directly. A point exactly on the pole stays still at every epoch.
  function rotate(v: Vec3, out: Vec3) {
    const { x, y, z, w } = q
    out.x = (1 - 2 * (y * y + z * z)) * v.x + 2 * (x * y - z * w) * v.y + pole.x * v.z
    out.y = 2 * (x * y + z * w) * v.x + (1 - 2 * (x * x + z * z)) * v.y + pole.y * v.z
    out.z = 2 * (x * z - y * w) * v.x + 2 * (y * z + x * w) * v.y + pole.z * v.z
  }

  function sample(epoch: number) {
    if (!Number.isFinite(primeMeridian + spinRate * epoch)) throw new RangeError('Invalid epoch')
    bodyRotation(rotation, epoch, q)
    rotate(fixedUp, up)
    rotate(east0, east)
    cross(up, east, north)
    rotate(drift, origin.velocity)
    origin.position.x = up.x * radius
    origin.position.y = up.y * radius
    origin.position.z = up.z * radius
  }

  // Translate through the common ancestor before projecting. The origin
  // already includes its own velocity, so only ω × displacement remains.
  function toLocal(point: Frame, out: State) {
    relativeState(point, origin, delta)
    const { position: r, velocity: v } = delta
    cross(omega, r, transport)
    v.x -= transport.x
    v.y -= transport.y
    v.z -= transport.z
    write(out, dot(r, east), dot(r, north), dot(r, up), dot(v, east), dot(v, north), dot(v, up))
  }

  function expand(v: Vec3, out: Vec3) {
    out.x = east.x * v.x + north.x * v.y + up.x * v.z
    out.y = east.y * v.x + north.y * v.y + up.y * v.z
    out.z = east.z * v.x + north.z * v.y + up.z * v.z
  }

  /** Return the point relative to the body centre in inertial axes. */
  function toInertial(local: State, out: State) {
    const { position: r, velocity: v } = delta
    expand(local.position, r)
    expand(local.velocity, v)
    cross(omega, r, transport)
    const { position: p, velocity: u } = origin
    write(
      out,
      p.x + r.x,
      p.y + r.y,
      p.z + r.z,
      u.x + transport.x + v.x,
      u.y + transport.y + v.y,
      u.z + transport.z + v.z,
    )
  }

  relativeState(parent, parent, delta) // Reject cyclic ancestry at attachment.
  sample(time)
  return { origin, east, north, up, sample, toLocal, toInertial }
}
