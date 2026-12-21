import type { Body, BodyKind, Coordinates, LandingMap } from '../core/contracts'
import { offsetPoint } from '../planet/footing'

const solids = new Set<BodyKind>(['rocky', 'ice', 'ocean', 'desert', 'volcanic', 'lava'])

// Phobos's sphere of influence ends below its surface. At pad height
// the stepper would immediately hand the ship back to the Mars frame.
export function practiceWorld(body: Body) {
  return body.id !== 'phobos' && solids.has(body.kind)
}

export const practiceGap = 25

// A sloped landing tilts the 8 m tall pad-to-centre axis. Check the
// surrounding footprints once at link creation and approach preparation.
// Allow another 15 cm for the feet to move as the suspension settles.
export function inspectApproach(map: LandingMap, body: Body, site: Coordinates) {
  const centre = map.inspect(body, site)
  if (centre.hazard || !centre.slope) return centre
  const margin = 0.15 + 8 * Math.sin((centre.slope * Math.PI) / 180)
  const point = { latitude: 0, longitude: 0 }
  const scratch = { height: 0, slope: 0, hazard: '' }
  for (let bearing = 0; bearing < 360; bearing += 45) {
    offsetPoint(body.radius, site, bearing, margin, point)
    const { hazard } = map.inspect(body, point, scratch)
    if (hazard) return { ...centre, hazard }
  }
  return centre
}
