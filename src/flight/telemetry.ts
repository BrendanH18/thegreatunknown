import { emptyShipLog } from '../core/ports'
import { relativeState } from '../core'
import type {
  Body,
  Burn,
  Controls,
  Ephemeris,
  ExcursionDisplay,
  Flight,
  GravitySource,
  Orbit,
  Outfit,
  StationView,
  Ship,
  State,
  Surface,
  Trajectory,
  Vec3,
} from '../core/contracts'
import { describe } from '../physics'
import { createEncounterReader, snapshot } from '../physics/encounter'

export interface Terrain extends Surface {
  reliefBound(body: Body): number
}

export function vector(): Vec3 {
  return { x: 0, y: 0, z: 0 }
}

export function translation(): State {
  return { position: vector(), velocity: vector() }
}

export function copyTranslation(out: State, from: State) {
  out.position.x = from.position.x
  out.position.y = from.position.y
  out.position.z = from.position.z
  out.velocity.x = from.velocity.x
  out.velocity.y = from.velocity.y
  out.velocity.z = from.velocity.z
}

export function zeroControls(): Controls {
  return { throttle: 0, pitch: 0, yaw: 0, roll: 0, strafe: 0, lift: 0, surge: 0 }
}

// A radial trajectory is a degenerate conic. describe deliberately rejects
// this singular plane, but the energy and radial turning point remain useful.
function elements(ship: Ship, radius: number, mu: number, out: Orbit) {
  const p = ship.position
  const v = ship.velocity
  if (p.y * v.z !== p.z * v.y || p.z * v.x !== p.x * v.z || p.x * v.y !== p.y * v.x) {
    describe(ship, mu, out)
    return
  }
  const energy = (v.x * v.x + v.y * v.y + v.z * v.z) / 2 - mu / radius
  out.energy = energy
  out.eccentricity = 1
  out.periapsis = 0
  out.apoapsis = energy < 0 ? -mu / energy : null
  out.period = energy < 0 ? (2 * Math.PI * mu) / (-2 * energy) ** 1.5 : null
}

export interface Navigation {
  warp: number
  paused: boolean
  rails: boolean
  target: string | null
  controls: Controls
  nodes: readonly Burn[]
  trajectory: Trajectory | null
}

/** There is one of these per ephemeris, with no shared body references. */
export function telemetry(tree: Ephemeris, nav: Navigation, initial: Ship, surface?: Terrain) {
  const sample = surface && createEncounterReader(surface)
  const ground = snapshot()
  const sources = new Map<string, GravitySource>()
  for (const item of tree.sources) sources.set(item.frame.id, item)
  const orbit: Orbit = { periapsis: 0, apoapsis: null, period: null, eccentricity: 0, energy: 0 }
  const offset = translation()
  const direction = vector()
  const stock = emptyShipLog().outfit
  const view = {
    outfit: stock,
    merit: 0,
    station: null as StationView | null,
    excursion: null as ExcursionDisplay | null,
    time: 0,
    warp: 1,
    paused: false,
    rails: false,
    ship: initial,
    controls: nav.controls,
    primary: tree.sources[0]!,
    sources: tree.sources,
    target: null as GravitySource | null,
    orbit,
    altitude: 0,
    clearance: undefined as number | undefined,
    reliefBound: 0,
    density: 0,
    nodes: nav.nodes,
    trajectory: nav.trajectory,
  }

  function source(id: string) {
    const item = sources.get(id)
    if (!item) throw new RangeError('Unknown primary ' + id)
    return item
  }
  function read(
    ship: Ship,
    time: number,
    excursion: ExcursionDisplay | null = null,
    station: StationView | null = null,
    outfit: Outfit = stock,
    merit = 0,
  ): Flight {
    view.station = station
    view.outfit = outfit
    view.merit = merit
    view.excursion = excursion
    const primary = source(ship.frameId)
    const { x, y, z } = ship.position
    const radius = Math.sqrt(x * x + y * y + z * z)
    if (!(radius > 0 && Number.isFinite(radius))) throw new RangeError('Invalid orbital radius')
    elements(ship, radius, primary.body.mu, orbit)
    view.primary = primary
    view.target = nav.target === null ? null : source(nav.target)
    view.altitude = radius - primary.body.radius
    view.reliefBound = surface?.reliefBound(primary.body) ?? 0
    // Never substitute the distant collision bound for a measured height.
    view.clearance = undefined
    if (sample && view.reliefBound > 0 && view.altitude <= view.reliefBound) {
      sample(primary, primary, ship, time, ground)
      view.clearance = ground.clearance
    }
    const air = primary.body.atmosphere
    view.density =
      air && view.altitude < air.top
        ? air.density * Math.exp(-Math.max(0, view.altitude) / air.scaleHeight)
        : 0
    view.time = time
    view.ship = ship
    view.warp = nav.warp
    view.rails = nav.rails
    view.paused = nav.paused
    view.nodes = nav.nodes
    view.trajectory = nav.trajectory
    return view
  }
  function aim(ship: Ship) {
    if (nav.target === null) {
      direction.x = direction.y = direction.z = 0
      return direction
    }
    relativeState(source(nav.target).frame, source(ship.frameId).frame, offset)
    const x = offset.position.x - ship.position.x
    const y = offset.position.y - ship.position.y
    const z = offset.position.z - ship.position.z
    const square = x * x + y * y + z * z
    const inv = square > 0 ? 1 / Math.sqrt(square) : 0
    direction.x = x * inv
    direction.y = y * inv
    direction.z = z * inv
    return direction
  }
  return { read, aim, source }
}
