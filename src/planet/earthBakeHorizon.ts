import {
  DataTexture,
  DataUtils,
  HalfFloatType,
  LinearFilter,
  RedFormat,
  Vector3,
  type Quaternion,
} from 'three/webgpu'
import { earthRadius, type earthGround } from './ground/earth'

type Site = { point: Vector3; q: Quaternion; pose: { fov: number } }
type Floor = Pick<ReturnType<typeof earthGround>, 'height'>
// At the supported site the entire crest varies less than a native
// pixel at 720p. Linear interpolation handles the slow curvature well.
export const horizonSamples = 32

// The fixed sunset camera is level in roll. Reconstruct the subpixel
// silhouette from the same registered floor, once per visit. Freely
// rotating flight views never run this solve or use this display resolve.
export function ridgeProfile(site: Site, floor: Floor, aspect: number) {
  const up = site.point.clone().normalize()
  const forward = new Vector3(0, 0, -1).applyQuaternion(site.q)
  const right = new Vector3(1, 0, 0).applyQuaternion(site.q)
  const sin = forward.dot(up)
  const cos = Math.sqrt(1 - sin * sin)
  forward.addScaledVector(up, -sin).normalize()
  const eye = site.point.length()
  const scale = Math.tan((site.pose.fov * Math.PI) / 360)
  const dir = new Vector3(),
    axis = new Vector3()
  const rows = new Float32Array(horizonSamples)
  for (let i = 0; i < rows.length; i++) {
    const x = ((2 * i) / (rows.length - 1) - 1) * scale * aspect
    dir
      .copy(forward)
      .addScaledVector(right, x * cos)
      .normalize()
    let slope = -Infinity
    // Sample by arc length. Include the near field and both sides of
    // the geometric tangent (~21 km at 36 m), with curvature in doubles.
    for (let d = 160; d <= 76000; d *= 1.085) {
      const a = d / earthRadius
      axis.copy(up).multiplyScalar(Math.cos(a)).addScaledVector(dir, Math.sin(a))
      const r = earthRadius + floor.height(axis)
      slope = Math.max(slope, (r * Math.cos(a) - eye) / (r * Math.sin(a)))
    }
    let y = -sin / cos
    for (let j = 0; j < 2; j++) y = (slope * Math.hypot(cos - y * sin, x) - sin) / cos
    rows[i] = 0.5 - y / (2 * scale)
  }
  return rows
}

export function ridgeTexture(site: Site, floor: Floor, aspect: number) {
  const rows = ridgeProfile(site, floor, aspect)
  // Store offsets about the level horizontal for binary16 precision.
  const origin = rows[0]!
  const data = Uint16Array.from(rows, (v) => DataUtils.toHalfFloat(v - origin))
  const map = new DataTexture(data, rows.length, 1, RedFormat, HalfFloatType)
  map.minFilter = map.magFilter = LinearFilter
  map.needsUpdate = true
  return { map, origin }
}
