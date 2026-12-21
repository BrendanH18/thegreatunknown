import type { Coordinates } from '../core/contracts'

const rad = Math.PI / 180

/** Short local ranges need the differences, even on a very large primary. */
export function siteDistance(radius: number, a: Coordinates, b: Coordinates) {
  const lat = Math.sin(((b.latitude - a.latitude) * rad) / 2)
  const lon = Math.sin(((b.longitude - a.longitude) * rad) / 2)
  const h = lat * lat + Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * lon * lon
  return 2 * radius * Math.asin(Math.sqrt(Math.min(1, h)))
}

export function siteBearing(a: Coordinates, b: Coordinates) {
  const p = a.latitude * rad
  const q = b.latitude * rad
  const delta = (b.longitude - a.longitude) * rad
  const east = Math.sin(delta) * Math.cos(q)
  const north = Math.cos(p) * Math.sin(q) - Math.sin(p) * Math.cos(q) * Math.cos(delta)
  return (Math.atan2(east, north) / rad + 360) % 360
}

/** Rotate the radial direction towards the requested tangent by a surface arc. */
export function offsetPoint(
  radius: number,
  from: Coordinates,
  bearing: number,
  metres: number,
  out: { latitude: number; longitude: number },
) {
  const p = from.latitude * rad
  const delta = metres / radius
  const east = Math.sin(bearing * rad) * Math.sin(delta)
  const north = Math.cos(bearing * rad) * Math.sin(delta)
  const radial = Math.cos(delta)
  const x = radial * Math.cos(p) - north * Math.sin(p)
  const z = radial * Math.sin(p) + north * Math.cos(p)
  out.latitude = Math.atan2(z, Math.hypot(x, east)) / rad
  out.longitude = ((from.longitude + Math.atan2(east, x) / rad + 540) % 360) - 180
  return out
}
