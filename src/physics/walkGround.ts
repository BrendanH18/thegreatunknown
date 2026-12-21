import type {
  Body,
  Coordinates,
  LandingMap,
  LandingSite,
  Surface,
  WalkPose,
} from '../core/contracts'
import { boardingRadius, gearRadius } from '../core/field'
import { offsetPoint, siteBearing, siteDistance } from '../planet/footing'

const rad = Math.PI / 180
const slopeLimit = 25
export const maxWalkGrade = Math.tan(slopeLimit * rad)
const boot = 0.25

/** Borrowed result. Keep the map's coast and surface exclusions, but assess
 * the slope under the boots independently of the lander's pad tolerances. */
export function createWalkGround(body: Body, surface: Surface, map: LandingMap) {
  const result = { height: 0, slope: 0, hazard: '' }
  const point = { latitude: 0, longitude: 0 }
  const ray = { x: 0, y: 0, z: 0 }

  function rise(site: Coordinates, bearing: number) {
    offsetPoint(body.radius + result.height, site, bearing, boot, point)
    const lat = point.latitude * rad
    const lon = point.longitude * rad
    ray.x = Math.cos(lat) * Math.cos(lon)
    ray.y = Math.cos(lat) * Math.sin(lon)
    ray.z = Math.sin(lat)
    const height = surface.height(body, ray)
    if (body.kind === 'ocean' && body.id !== 'earth' && height <= 6)
      result.hazard = 'Water or shoreline'
    return Math.abs(height - result.height)
  }

  return (site: Coordinates) => {
    try {
      const reading = map.inspect(body, site, result)
      if (reading !== result) Object.assign(result, reading)
      const { height, slope, hazard } = result
      if (hazard && hazard !== 'Slope too steep' && hazard !== 'Uneven ground') return result
      if (!(Number.isFinite(height) && body.radius + height > 0 && slope >= 0)) {
        result.hazard = 'Ground unavailable'
        return result
      }
      result.hazard = ''
      // Use both sides so a narrow ledge cannot average out to level.
      const east = Math.max(rise(site, 90), rise(site, 270))
      const north = Math.max(rise(site, 0), rise(site, 180))
      result.slope = Math.max(slope, Math.atan(Math.hypot(east, north) / boot) / rad)
      if (!result.hazard && !(result.slope <= slopeLimit)) result.hazard = 'Slope too steep'
    } catch {
      result.hazard = 'Ground unavailable'
    }
    return result
  }
}

/** Try east, then alternate clockwise and counterclockwise around the ship.
 * A shorter exit still within boarding range can clear a nearby obstruction. */
export function findEgress(
  body: Body,
  ship: LandingSite,
  ground: ReturnType<typeof createWalkGround>,
): WalkPose {
  const point = { latitude: 0, longitude: 0 }
  for (const range of [6.8, 5.6]) {
    const steps = Math.ceil((range - gearRadius) / boot)
    const stride = (range - gearRadius) / steps
    for (let i = 0; i < 16; i++) {
      const bearing = 90 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 22.5
      // Check the short route from the gear as well as the destination.
      let previous = 0
      for (let k = 0; k <= steps; k++) {
        offsetPoint(body.radius, ship, bearing, gearRadius + k * stride, point)
        const { height, hazard } = ground(point)
        if (hazard || (k && Math.abs(height - previous) > stride * maxWalkGrade)) break
        previous = height
        if (k !== steps) continue
        const distance = siteDistance(body.radius, ship, point)
        if (distance < gearRadius || distance > boardingRadius) break
        return {
          bodyId: body.id,
          ...point,
          altitude: height,
          heading: (siteBearing(point, ship) + 180) % 360,
          distance: 0,
        }
      }
    }
  }
  throw RangeError('No safe ground beside the ship')
}
