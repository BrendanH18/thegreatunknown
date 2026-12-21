import type { Vector3 } from 'three/webgpu'
import type { WalkPose } from '../core/contracts'

const rad = Math.PI / 180

/** Body-fixed basis at the boots. Keep the longitude's meridian at either pole. */
export function walkAxes(walker: WalkPose, up: Vector3, forward?: Vector3, yaw = 0) {
  const lat = walker.latitude * rad
  const lon = walker.longitude * rad
  const x = Math.cos(lon)
  const y = Math.sin(lon)
  const rho = Math.cos(lat)
  const z = Math.sin(lat)
  up.set(x * rho, y * rho, z)
  if (!forward) return
  // Headings increase clockwise from north. Look yaw turns left.
  const angle = walker.heading * rad - yaw
  const north = Math.cos(angle)
  const east = Math.sin(angle)
  forward.set(-north * x * z - east * y, -north * y * z + east * x, north * rho)
}

/** During a cold load, fit the proxy sphere to both known ground points.
 * The centre C lies in the boots' tangent plane through the planet centre.
 * Equal radii at the boots B and ship S give 2 S·C = |S|² - |B|². */
export function walkDatum(up: Vector3, boots: number, ship: number, centre: Vector3) {
  centre.setLength(ship).projectOnPlane(up)
  const span2 = centre.lengthSq()
  if (span2 < 1) {
    centre.setScalar(0)
    return boots
  }
  centre.multiplyScalar(((ship - boots) * (ship + boots)) / (2 * span2))
  return Math.hypot(boots, centre.length())
}
