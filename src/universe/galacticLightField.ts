import type { Vec3 } from '../core/contracts'
import { density } from './density'
import { sideMetres } from './starSchema'

export const pc = 3.085677581491367e16
export const near = 25 * sideMetres
export const far = 220000 * pc
const dustStart = sideMetres / pc
const split = near / pc
const edge = 30000
// Flux of Mv=4.83 at 1 pc, in µW/m². 88 nm rectangular V proxy.
// Source volume per sr contributes s² ds, cancelling inverse square.
const solar = 0.0037049740707509496

export interface SkyRequest {
  readonly eye: Readonly<Vec3>
  readonly width: 256 | 512
}

export function rotate(x: number, y: number, z: number) {
  // C303 basis. +X centre to Sun, +Y l=90°, +Z Galactic north.
  return {
    x: 0.054875560416 * x + 0.993821379062 * y + 0.096476626128 * z,
    y: 0.494109427876 * x - 0.110990733417 * y + 0.86228587509 * z,
    z: -0.867666149019 * x - 0.000351589905 * y + 0.497147191716 * z,
  }
}

export function galactic(eye: Readonly<Vec3>) {
  const p = rotate(eye.x / pc, eye.y / pc, eye.z / pc)
  p.x += 8200
  return p
}

// Extinction follows the same trailing arms as the thin disc. Shift its
// envelope to 4 kpc radial and 134 pc vertical, 1.75 V mag/kpc at Sol.
function opacity(thin: number, r: number, h: number) {
  return (
    ((1.75 * Math.LN10) / 2500 / 0.071) *
    thin *
    Math.exp((r - 8200) * (1 / 2600 - 1 / 4000) - h * (1 / 134 - 1 / 300))
  )
}

// Average transmission across one internally emitting homogeneous slab.
function mixed(t: number, transmission: number) {
  return t < 1e-5 ? 1 - t / 2 : (1 - transmission) / t
}

export function integrate(
  origin: Vec3,
  d: Vec3,
  out: Float32Array | Float64Array,
  index: number,
  limit = far / pc,
) {
  const projection = -(origin.x * d.x + origin.y * d.y + origin.z * d.z)
  const sq = origin.x * origin.x + origin.y * origin.y + origin.z * origin.z
  const half = Math.sqrt(Math.max(0, edge * edge - sq + projection * projection))
  let s = Math.max(dustStart, projection - half)
  const stop = Math.min(limit, projection + half)
  let red = 0,
    green = 0,
    blue = 0,
    tau = 0,
    tr = 1,
    tg = 1,
    tb = 1
  // Keep steps short at plane crossings and in the centre. At high
  // latitude, approach the plane by a fraction of the remaining height.
  // At d.z = 0 the vertical step bound is +Infinity. The other bounds
  // still apply. Step >= 10.5 pc except at the two range cuts.
  while (s < stop) {
    const h0 = Math.abs(origin.z + s * d.z)
    const x0 = origin.x + s * d.x,
      y0 = origin.y + s * d.y
    const r0 = Math.sqrt(x0 * x0 + y0 * y0)
    const step = Math.min(
      2400,
      (28 + 0.17 * h0) / Math.abs(d.z),
      (42 + 0.27 * h0 + Math.min(80, r0 * 0.009) + 0.035 * Math.max(0, r0 - 11000)) /
        (1 + 3 * Math.abs(d.z)),
    )
    const end = Math.min(stop, s + step, s < split ? split : Infinity)
    const span = end - s
    const t = s + span / 2
    const x = origin.x + t * d.x,
      y = origin.y + t * d.y,
      z = origin.z + t * d.z
    const r = Math.sqrt(x * x + y * y),
      h = Math.abs(z)
    const { thin, thick, bar, bulge, halo } = density(x, y, z)
    const dt = span * opacity(thin, r, h)
    const a = Math.exp(-0.82 * dt),
      b = Math.exp(-dt),
      c = Math.exp(-1.3 * dt)
    if (s >= split && tau < 40) {
      // Reweight C303 counts to match Flynn et al. Table 5 for both
      // local volume and full vertical column. Older components share
      // the thick disc light per star, without its vertical correction.
      const young = thin * (0.054 / 0.071) * Math.exp(h * (1 / 300 - 0.108 / 19.92))
      const old =
        (thick * Math.exp(h * (1 / 900 - 0.004 / 4.43)) + bar + bulge + halo) * (0.002 / 0.00852)
      // B_lambda relative to green for 6500 K and 4800 K proxies.
      red += span * tr * mixed(0.82 * dt, a) * (0.818416 * young + 1.008898 * old)
      green += span * tg * mixed(dt, b) * (young + old)
      blue += span * tb * mixed(1.3 * dt, c) * (1.103305 * young + 0.809966 * old)
    }
    tau += dt
    tr *= a
    tg *= b
    tb *= c
    s = end
  }
  out[index] = solar * red
  out[index + 1] = solar * green
  out[index + 2] = solar * blue
  out[index + 3] = tau
}

export function raster({ eye, width }: SkyRequest) {
  const origin = galactic(eye)
  const height = width / 2
  const data = new Float32Array(width * height * 4)
  for (let j = 0; j < height; j++) {
    const phi = Math.PI * ((j + 0.5) / height - 0.5),
      z = Math.sin(phi),
      radial = Math.cos(phi)
    for (let i = 0; i < width; i++) {
      const angle = 2 * Math.PI * ((i + 0.5) / width - 0.5)
      const d = rotate(radial * Math.cos(angle), radial * Math.sin(angle), z)
      integrate(origin, d, data, 4 * (j * width + i))
    }
  }
  return data
}
