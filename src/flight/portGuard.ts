import type { Borrowed, DockReading, PortPose, Ship } from '../core/contracts'
import {
  collarOffset,
  stationFenderRadius as radius,
  stationFenderBack as back,
} from '../core/ports'

// The rotating station's keep-out volume encloses the arrays and the
// swept wings of the approaching ship. The front face is a soft fender,
// with a small opening for a centred, slow approach to the seal.
const front = collarOffset

export function portGuard() {
  const normal = { x: 0, y: 0, z: 0 }
  let x = 0
  let y = 0
  let z = 0
  function remember(d: DockReading) {
    x = d.right
    y = d.up
    z = d.gap + front
  }

  // Test the swept line in the port frame. A fast closing ship can cross
  // both faces in one accepted step. The station takes the normal impulse.
  function protect(ship: Ship, pose: Borrowed<PortPose>, d: DockReading) {
    const end = d.gap + front
    // Subtracting two planet-relative positions can put a ship seated
    // at the lip a few nanometres inside it. Allow exit, never entry.
    if ((z >= front - 1e-5 && end >= front) || (z <= back && end <= back)) return false
    if (d.ready && z >= front - 0.3) return false
    const dx = d.right - x
    const dy = d.up - y
    const dz = end - z
    const a = dx * dx + dy * dy
    const b = x * dx + y * dy
    const c = x * x + y * y - radius * radius
    const disc = b * b - a * c
    if (disc < 0 || (a === 0 && c >= 0)) return false
    const edge = Math.sqrt(disc)
    const start = a ? (-b - edge) / a : -Infinity
    const stop = a ? (-b + edge) / a : Infinity
    const enter = dz ? ((dz > 0 ? back : front) - z) / dz : -Infinity
    const leave = dz ? ((dz > 0 ? front : back) - z) / dz : Infinity
    const t = Math.max(0, start, enter)
    if (t > Math.min(1, stop, leave)) return false

    let px = x + t * dx
    let py = y + t * dy
    let pz = z + t * dz
    const r = Math.hypot(px, py)
    const nearFace = front - pz
    const farFace = pz - back
    let nx = 0,
      ny = 0,
      nz = 0
    if (r > 0 && radius - r < Math.min(nearFace, farFace)) {
      nx = px / r
      ny = py / r
      px = nx * (radius + 0.05)
      py = ny * (radius + 0.05)
    } else {
      nz = nearFace <= farFace ? 1 : -1
      pz = nz > 0 ? front + 0.05 : back - 0.05
    }
    const { out, right, up, velocity, position, spin } = pose
    const p = ship.position
    const v = ship.velocity
    for (const k of axes) {
      normal[k] = nx * right[k] + ny * up[k] + nz * out[k]
      p[k] = position[k] + px * right[k] + py * up[k] + pz * out[k]
    }
    const vx = p.x - position.x,
      vy = p.y - position.y,
      vz = p.z - position.z
    const speed =
      (v.x - velocity.x - (spin.y * vz - spin.z * vy)) * normal.x +
      (v.y - velocity.y - (spin.z * vx - spin.x * vz)) * normal.y +
      (v.z - velocity.z - (spin.x * vy - spin.y * vx)) * normal.z
    const kick = Math.max(0, Math.min(1.5, 0.4 + 0.15 * Math.abs(speed)) - speed)
    for (const k of axes) v[k] += kick * normal[k]
    return true
  }
  return { remember, protect }
}

const axes = ['x', 'y', 'z'] as const
