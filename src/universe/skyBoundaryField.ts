import type { GalacticPacket } from './galacticLight'
import { galactic, integrate, near, pc, rotate } from './galacticLightField'
import type { NebulaPacket } from './nebulaWindow'
import { sideMetres } from './starSchema'

const radius = (10 * sideMetres) / pc
const split = near / pc

// Integrate only the intersection of the distant field and the Sol-centred
// HYG sphere. C1803 starts both rays at the same dust origin. Differencing
// two prefixes keeps foreground optical depth, even outside the sphere.
export async function substitute(
  local: NebulaPacket,
  far: GalacticPacket,
  target: number,
  signal: AbortSignal,
) {
  const { width, height, eye, data } = far
  if (!target) return { packet: far, available: 0, removed: 0, fraction: 0, rays: 0 }
  const origin = galactic(eye)
  const x = eye.x / pc,
    y = eye.y / pc,
    z = eye.z / pc
  const offset = x * x + y * y + z * z - radius * radius
  const prefix = new Float64Array(4),
    end = new Float64Array(4)
  const change = new Float32Array(data.length)
  let available = 0,
    removed = 0,
    rays = 0
  const step = Math.PI / height
  const area = (j: number) =>
    ((2 * Math.PI) / width) * (Math.cos(step * j) - Math.cos(step * (j + 1)))
  let last = performance.now()
  for (let j = 0; j < height; j++) {
    if (performance.now() - last > 4) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0))
      last = performance.now()
    }
    signal.throwIfAborted()
    const phi = Math.PI * ((j + 0.5) / height - 0.5),
      radial = Math.cos(phi),
      dz = Math.sin(phi)
    const omega = area(j)
    for (let i = 0; i < width; i++) {
      const theta = 2 * Math.PI * ((i + 0.5) / width - 0.5)
      const dx = radial * Math.cos(theta),
        dy = radial * Math.sin(theta)
      const centre = -(x * dx + y * dy + z * dz)
      const square = centre * centre - offset
      if (square <= 0) continue
      const half = Math.sqrt(square)
      const from = Math.max(split, centre - half)
      const to = centre + half
      if (to <= from) continue
      const d = rotate(dx, dy, dz)
      if (from > split) integrate(origin, d, prefix, 0, from)
      else prefix.fill(0)
      integrate(origin, d, end, 0, to)
      const k = (j * width + i) * 4
      // Clip quadrature roundoff. No changes to the local gas, unrelated
      // sight lines or diagnostic tau. Use true pixel solid angle at poles.
      for (let c = 0; c < 3; c++)
        change[k + c] = Math.min(data[k + c]!, Math.max(0, end[c]! - prefix[c]!))
      available += change[k + 1]! * local.data[k + 3]! * omega
      rays++
    }
  }
  // A smooth minimum avoids hard clipping when the resolved catalogue
  // demands more than the intersection contains. Measure actual f32 debit.
  const fraction = target / Math.hypot(target, available)
  for (let j = 0; j < height; j++) {
    const omega = area(j)
    for (let k = j * width * 4; k < (j + 1) * width * 4; k += 4) {
      for (let c = 0; c < 3; c++) change[k + c] = data[k + c]! - fraction * change[k + c]!
      change[k + 3] = data[k + 3]!
      removed += (data[k + 1]! - change[k + 1]!) * local.data[k + 3]! * omega
    }
  }
  return { packet: Object.freeze({ ...far, data: change }), available, removed, fraction, rays }
}
