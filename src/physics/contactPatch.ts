import type { Quaternion, Vec3 } from '../core/contracts'

export interface Patch {
  kind: string
  seed: number
  radius: number
  height: number
  east: Vec3
  north: Vec3
  up: Vec3
  vertices: Float32Array
  indices: Uint32Array
  excluded: Uint8Array
}

const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z

// Require a complete C805 patch. Conservative trial policy: no masked
// facets anywhere, even under a moving hull or a tumbling vehicle.
export function prepare(p: Patch, radius: number) {
  const { east: e, north: n, up: u, vertices: v, indices: t, excluded } = p
  const handed =
    (e.y * n.z - e.z * n.y) * u.x + (e.z * n.x - e.x * n.z) * u.y + (e.x * n.y - e.y * n.x) * u.z
  if (!(
    p.radius === radius &&
    Math.abs(p.height) < 1e5 &&
    Math.abs(handed - 1) < 1e-12 &&
    [e, n, u].every((a) => Math.abs(dot(a, a) - 1) < 1e-12) &&
    Math.max(Math.abs(dot(e, n)), Math.abs(dot(n, u)), Math.abs(dot(u, e))) < 1e-12 &&
    v instanceof Float32Array &&
    t instanceof Uint32Array &&
    excluded instanceof Uint8Array &&
    v.length === 129 * 129 * 3 &&
    t.length === 32768 * 3 &&
    excluded.length === 32768
  ))
    throw RangeError('Invalid patch')
  for (let i = 0; i < v.length / 3; i++) {
    if (
      v[i * 3] !== (i % 129) / 4 - 16 ||
      v[i * 3 + 1] !== Math.floor(i / 129) / 4 - 16 ||
      !Number.isFinite(v[i * 3 + 2])
    )
      throw RangeError('Invalid vertex')
  }
  for (let i = 0; i < excluded.length; i++) {
    const cell = i >> 1,
      sign = i % 2 ? -1 : 1
    const a = cell + Math.floor(cell / 128) + (sign === 1 ? 0 : 130)
    if (
      excluded[i] ||
      t[3 * i] !== a ||
      t[3 * i + 1] !== a + sign ||
      t[3 * i + 2] !== a + 129 * sign
    )
      throw RangeError('Excluded or missing facet')
  }
  return {
    ...p,
    east: { ...e },
    north: { ...n },
    up: { ...u },
    vertices: v.slice(),
    indices: t.slice(),
  }
}

// Frozen epoch change between two co-rotating frames on the same body.
// Both rates are already ground-relative. No second transport subtraction.
export function basisChange(a: Patch, b: Patch) {
  if (a.kind !== b.kind || a.seed !== b.seed || a.radius !== b.radius)
    throw RangeError('Different terrain')
  const column = (d: Vec3) => ({ x: dot(d, b.east), y: dot(d, b.north), z: dot(d, b.up) })
  const e = column(a.east),
    n = column(a.north),
    u = column(a.up)
  const w = Math.sqrt(1 + e.x + n.y + u.z) / 2
  if (!(w > 0.99)) throw RangeError('Discontinuous patch axes')
  const x = (n.z - u.y) / (4 * w),
    y = (u.x - e.z) / (4 * w),
    z = (e.y - n.x) / (4 * w)
  function vector(v: Vec3) {
    return {
      x: v.x * e.x + v.y * n.x + v.z * u.x,
      y: v.x * e.y + v.y * n.y + v.z * u.y,
      z: v.x * e.z + v.y * n.z + v.z * u.z,
    }
  }
  function position(p: Vec3) {
    const r = a.radius + a.height
    const d = vector(p)
    d.x += r * u.x
    d.y += r * u.y
    d.z += r * u.z - (b.radius + b.height)
    return d
  }
  function attitude(q: Quaternion) {
    return {
      x: w * q.x + x * q.w + y * q.z - z * q.y,
      y: w * q.y + y * q.w + z * q.x - x * q.z,
      z: w * q.z + z * q.w + x * q.y - y * q.x,
      w: w * q.w - x * q.x - y * q.y - z * q.z,
    }
  }
  return { position, vector, attitude }
}

// Uniform spin around body +Z, isotropic inertia. Gravity is specified at
// the anchor. Include the acceleration of the moving origin in -Ω×(Ω×r).
export function rotatingField(patch: Patch, rate: number, gravity: number) {
  const r = patch.radius + patch.height
  const x = rate * patch.east.z,
    y = rate * patch.north.z,
    z = rate * patch.up.z
  const g = { x: 0, y: 0, z: 0 },
    torque = { ...g }
  function sample(p: Vec3, v: Vec3, spin: Vec3) {
    const h = r + p.z
    const k = rate * rate - (gravity * r * r) / Math.hypot(p.x, p.y, h) ** 3
    const d = x * p.x + y * p.y + z * h
    g.x = k * p.x - d * x - 2 * (y * v.z - z * v.y)
    g.y = k * p.y - d * y - 2 * (z * v.x - x * v.z)
    g.z = k * h - d * z - 2 * (x * v.y - y * v.x)
    torque.x = z * spin.y - y * spin.z
    torque.y = x * spin.z - z * spin.x
    torque.z = y * spin.x - x * spin.y
  }
  return { g, angularAcceleration: torque, sample }
}
