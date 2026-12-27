import type { Star } from '../../core/contracts'
import { regions } from '../../universe/atlasRegions'
import { sideMetres } from '../../universe/starSchema'
import { Projection } from '../systemGeometry'

export const ly = 9_460_730_472_580_800
export const centre = (8200 * 10) / 3.066013937855506
export const limit = 20_000
export const name = (star: Star) => (star.id === 'sun' ? 'Sol' : star.name)
export const normalize = (s: string) =>
  s.normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase()

// The regional sampler searches up to two adjacent cells on each axis.
// Its caption belongs to a real returned member, never the cell midpoint.
function region(star: Star) {
  if (!star.id.startsWith('gen/')) return
  const x = Math.floor(star.position.x / sideMetres)
  const y = Math.floor(star.position.y / sideMetres)
  const z = Math.floor(star.position.z / sideMetres)
  for (const [label, [i, j, k]] of regions)
    if (Math.abs(x - i) <= 2 && Math.abs(y - j) <= 2 && Math.abs(z - k) <= 2) return label
}

// W3 density frame, but with +X from Sol towards l=0°, +Y towards l=90°.
// Orthographic chart coordinates in light-years. Keep the SI records intact.
export function marker(star: Star, origin: Star, visited: ReadonlySet<string>, canVisit = true) {
  const { x, y, z } = star.position
  const dx = x - origin.position.x,
    dy = y - origin.position.y,
    dz = z - origin.position.z
  const t = star.temperature
  const normalizedName = normalize(name(star))
  return {
    star,
    canVisit,
    region: region(star),
    visited: visited.has(star.id),
    normalizedName,
    search: normalizedName + ' ' + star.id,
    distance: Math.hypot(dx, dy, dz) / ly,
    u: (-0.054875560416 * x - 0.993821379062 * y - 0.096476626128 * z) / ly,
    v: (0.494109427876 * x - 0.110990733417 * y + 0.86228587509 * z) / ly,
    w: (-0.867666149019 * x - 0.000351589905 * y + 0.497147191716 * z) / ly,
    tint: !t
      ? '#a4afbe'
      : t < 3900
        ? '#ffa77e'
        : t < 5300
          ? '#ffd5a1'
          : t < 6800
            ? '#fff4de'
            : '#b6deff',
    x: 0,
    y: 0,
    visible: false,
    left: 0,
    right: 0,
    top: 0,
  }
}
export type Mark = ReturnType<typeof marker>

export function range(distance: number) {
  return (
    (distance < 0.01 && distance > 0
      ? distance.toPrecision(3)
      : distance.toFixed(distance >= 100 ? 0 : 2)) + ' ly'
  )
}
export function course(from: Mark, to: Mark) {
  if (!to.distance) return 'Coincident · no bearing'
  const x = to.u - from.u,
    y = to.v - from.v,
    z = to.w - from.w
  const r = Math.hypot(x, y)
  const lon =
    r < to.distance * 1e-10
      ? '—'
      : ((360 + (Math.atan2(y, x) * 180) / Math.PI) % 360).toFixed(1) + '°'
  return 'Lon ' + lon + ' · Lat ' + ((Math.atan2(z, r) * 180) / Math.PI).toFixed(1) + '°'
}

export class AtlasView extends Projection {
  fit(points: Mark[], exclude?: Mark) {
    let left = Infinity,
      right = -Infinity,
      bottom = Infinity,
      top = -Infinity
    for (const m of points) {
      if (m === exclude) continue
      left = Math.min(left, m.u)
      right = Math.max(right, m.u)
      bottom = Math.min(bottom, m.v)
      top = Math.max(top, m.v)
    }
    if (left > right) return
    this.x = (left + right) / 2
    this.y = (bottom + top) / 2
    this.scale = Math.min(
      this.width / Math.max(30, (right - left) * 1.25),
      this.height / Math.max(30, (top - bottom) * 1.6),
    )
  }
  override pan(dx: number, dy: number) {
    super.pan(dx, dy)
    // All signed W3 cells fit inside a sphere of radius sqrt(3) * 327680 ly.
    this.x = Math.min(570000, Math.max(-570000, this.x))
    this.y = Math.min(570000, Math.max(-570000, this.y))
  }
  override zoom(factor: number, dx = 0, dy = 0) {
    const before = this.scale
    this.scale = Math.min(1e6, Math.max(0.0001, this.scale * factor))
    this.pan(dx * (1 - this.scale / before), dy * (1 - this.scale / before))
  }
  screenX(u: number) {
    return this.width / 2 + (u - this.x) * this.scale
  }
  screenY(v: number) {
    return this.height / 2 - (v - this.y) * this.scale
  }
  project(m: Mark) {
    m.x = this.screenX(m.u)
    m.y = this.screenY(m.v)
    m.visible = m.x >= 0 && m.y >= 0 && m.x < this.width && m.y < this.height
  }
}
