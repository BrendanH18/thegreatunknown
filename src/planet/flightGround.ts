import type { Body, Surface } from '../core/contracts'
import { createRandom } from '../core/random'
import { groundSurface, kinds, scale } from './ground/relief'

// Earth uses its own registered map during Return. The other flight
// surfaces share this body-fixed seed across the renderer and dynamics.
const solids = new Set<string>(kinds)

export function hasFlightGround(body: Body) {
  return body.id !== 'earth' && solids.has(body.kind) && body.radius >= 1 && body.radius <= 1e8
}

/** Maximum absolute displacement in metres, including negative terrain.
 * Same conservative envelope as the LOD horizon and near-eye hold. */
export function flightReliefBound(body: Body) {
  return hasFlightGround(body) ? 16_000 * scale(body.radius) : 0
}

export function flightSeeds(seed: number) {
  const worlds = createRandom(seed).fork('terrain')
  let id: string | undefined
  let value = 0
  return (body: Body) => {
    if (body.id !== id) {
      id = body.id
      value = worlds.fork(id).uint32()
    }
    return value
  }
}

export function flightGround(seed: number): Surface {
  const surface = groundSurface(flightSeeds(seed))
  return {
    height(body, direction) {
      return hasFlightGround(body) ? surface.height(body, direction) : 0
    },
  }
}
