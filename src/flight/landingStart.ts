import type {
  Body,
  FlightRecord,
  LandingMap,
  LandingSite,
  PracticeApproach,
  Ship,
  StarSystem,
} from '../core/contracts'
import { createEphemeris } from '../physics'
import { restoreLandingGear } from '../physics/landingGear'
import { createTraverse } from '../physics/traverse'
import { createLandingMap, shipSite } from '../planet/landingMap'
import { flightSurface } from './journeyOrbit'
import { practiceApproach, prepareTerrain } from './practiceApproach'

/** Never trust a site description in place of the stored inertial ship. */
export function verifyParkedShip(
  body: Body,
  ship: Ship,
  time: number,
  site: LandingSite,
  map: LandingMap,
) {
  const ground = map.read(body, ship, time)
  const parked = shipSite(body, ship, ground)
  const w = ship.angularVelocity
  const dLon = (ground.longitude - site.longitude) * Math.cos((ground.latitude * Math.PI) / 180)
  const lonError = Math.abs(ground.longitude - site.longitude)
  if (!(
    ship.landed &&
    ship.frameId === body.id &&
    site.bodyId === body.id &&
    ground.eligible &&
    !ground.hazard &&
    Math.abs(ground.latitude - site.latitude) < 1e-5 &&
    (Math.abs(dLon) < 1e-5 || Math.abs(lonError - 360) < 1e-5) &&
    Math.abs(parked.altitude - site.altitude) < 0.001 &&
    Math.abs(ground.gap) < 0.5 &&
    ground.tilt <= 12 &&
    Math.hypot(ground.vertical, ground.east, ground.north) < 0.04 &&
    Math.hypot(w.x, w.y, w.z) < 0.1
  ))
    throw new RangeError('Inconsistent landing site')
  return parked
}

/** Validate the saved ship and walker against the original terrain. */
export async function parkedStart(
  system: StarSystem,
  seed: number,
  record: FlightRecord | undefined,
  signal: AbortSignal,
) {
  const surface = flightSurface(seed)
  const map = createLandingMap(surface)
  try {
    if (!record || record.version === 3 || !record.surface)
      throw new RangeError('Missing landing site')
    const { time, ship, system: star } = record.voyage.snapshot
    if (star.id !== system.star.id) throw new RangeError('Wrong system')
    const primary = createEphemeris(system).sources.find((s) => s.body.id === ship.frameId)
    if (!primary || record.surface.altitude + primary.body.radius >= primary.soi)
      throw new RangeError('No surface in this frame')
    signal.throwIfAborted()
    await prepareTerrain(primary.body, map, signal)
    signal.throwIfAborted()
    const restored = structuredClone(ship)
    const parked = verifyParkedShip(primary.body, restored, time, record.surface, map)
    if ('expedition' in record && record.expedition.walker) {
      try {
        createTraverse(primary.body, surface, map, parked, record.expedition.walker).dispose()
      } catch {
        throw new RangeError('Inconsistent surface walk')
      }
    }
    return { ship: restored, time, map, body: primary.body, surface }
  } catch (error) {
    map.dispose()
    throw error
  }
}

/** Prepare the new world in isolation. Failure leaves the current flight intact. */
export async function nearSurfaceStart(
  system: StarSystem,
  seed: number,
  request: PracticeApproach | undefined,
  record: FlightRecord | undefined,
  signal: AbortSignal,
) {
  if (request) {
    const map = createLandingMap(flightSurface(seed))
    try {
      return { ...(await practiceApproach(system, request, map, signal)), map, practice: true }
    } catch (error) {
      map.dispose()
      throw error
    }
  }
  const { ship, time, map, body, surface } = await parkedStart(system, seed, record, signal)
  try {
    const gear = await restoreLandingGear(ship, surface, body, time, signal)
    return { ship, time, map, gear, practice: false }
  } catch (error) {
    map.dispose()
    throw error
  }
}
