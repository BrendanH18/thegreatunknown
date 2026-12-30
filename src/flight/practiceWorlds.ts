import type { Body, BodyKind, Coordinates, LandingMap, LandingReading } from '../core/contracts'
import { offsetPoint, siteDistance } from '../planet/footing'

const solids = new Set<BodyKind>(['rocky', 'ice', 'ocean', 'desert', 'volcanic', 'lava'])

// Phobos's sphere of influence ends below its surface. At pad height
// the stepper would immediately hand the ship back to the Mars frame.
export function practiceWorld(body: Body) {
  return body.id !== 'phobos' && solids.has(body.kind)
}

export const practiceGap = 25

// A sloped landing tilts the 8 m tall pad-to-centre axis.
// Allow another 15 cm for the feet to move as the suspension settles.
function marginHazard(
  map: LandingMap,
  body: Body,
  site: Coordinates,
  slope: number,
  point = { latitude: 0, longitude: 0 },
  scratch = { height: 0, slope: 0, hazard: '' },
) {
  if (!slope) return ''
  const margin = 0.15 + 8 * Math.sin((slope * Math.PI) / 180)
  for (let bearing = 0; bearing < 360; bearing += 45) {
    offsetPoint(body.radius, site, bearing, margin, point)
    const { hazard } = map.inspect(body, point, scratch)
    if (hazard) return hazard
  }
  return ''
}

export function inspectApproach(map: LandingMap, body: Body, site: Coordinates) {
  const centre = map.inspect(body, site)
  if (centre.hazard) return centre
  const hazard = marginHazard(map, body, site, centre.slope)
  return hazard ? { ...centre, hazard } : centre
}

/** Reuse the survey while hovering, independent of the contact map's cache. */
export function createSiteSurvey(map: LandingMap) {
  const anchor = { latitude: 0, longitude: 0 }
  const point = { ...anchor }
  const centre = { height: 0, slope: 0, hazard: '' }
  const scratch = { ...centre }
  let surveyed: Body | undefined
  let hazard = ''
  return (body: Body, ground: LandingReading) => {
    if (ground.hazard || !ground.slope) return ground.hazard
    // While translating, sample at most once per half pad radius. Tighten
    // the tolerance as drift dies away so Zero rates can stop on an edge.
    const tolerance = Math.hypot(ground.east, ground.north) < 0.08 ? 0.001 : 0.125
    if (surveyed !== body || siteDistance(body.radius, anchor, ground) > tolerance) {
      surveyed = body
      anchor.latitude = ground.latitude
      anchor.longitude = ground.longitude
      const result = map.inspect(body, anchor, centre)
      hazard = result.hazard || marginHazard(map, body, anchor, result.slope, point, scratch)
    }
    return hazard
  }
}
