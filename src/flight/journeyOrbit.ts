import { Quaternion, Vector3 } from 'three/webgpu'
import { troubleAhead } from '../autopilot/flightPlan'
import { bodyRotation, relativeState } from '../core'
import type {
  Body,
  Destination,
  FlightRecord,
  Frame,
  Mode,
  SandboxOrbit,
  SaveTrajectory,
  Ship,
  StarSystem,
} from '../core/contracts'
import { stagingRange } from '../core/ports'
import { createEphemeris } from '../physics'
import { flightGround, flightReliefBound } from '../planet/flightGround'
import { copyAttitude, rotate } from '../ship/attitude'
import { arrivalTime, circularStart } from './arrival'
import { translation } from './telemetry'

// Live flight, presentation replay and both forecast paths share the same
// seed and analytic surface. No renderer, terrain worker or mesh is needed.
export function flightSurface(seed: number) {
  return { ...flightGround(seed), reliefBound: flightReliefBound }
}

function starlight(body: Body, star: Frame, frame: Frame, time: number) {
  const light = translation()
  relativeState(star, frame, light)
  const rotation = new Quaternion()
  bodyRotation(body, time, rotation)
  return new Vector3().copy(light.position).applyQuaternion(rotation.invert())
}

// Match the conservative air and terrain envelope used by the flight
// computer. The maximum displacement scales down on smaller worlds.
function clearance(body: Body) {
  return body.radius + Math.max(body.atmosphere?.top ?? 0, flightReliefBound(body))
}

export function checkOrbit(system: StarSystem, ship: Ship, time: number) {
  const tree = createEphemeris(system)
  tree.sample(time)
  const primary = tree.sources.find((source) => source.body.id === ship.frameId)
  const { x, y, z } = ship.position
  const radius = Math.hypot(x, y, z)
  const speed = Math.hypot(ship.velocity.x, ship.velocity.y, ship.velocity.z)
  if (
    !primary ||
    ship.landed ||
    ship.hold === 'pilot' ||
    !(ship.integrity > 0) ||
    !Number.isFinite(radius + speed) ||
    radius >= primary.soi ||
    !(radius > clearance(primary.body)) ||
    !(Math.hypot(ship.angularVelocity.x, ship.angularVelocity.y, ship.angularVelocity.z) < 100)
  )
    throw new RangeError('Choose a flight in open space')
  const relative = translation()
  for (const source of tree.sources) {
    if (primary === source) continue
    relativeState(source.frame, primary.frame, relative)
    const p = relative.position
    const r = Math.hypot(x - p.x, y - p.y, z - p.z)
    if (
      !(r > clearance(source.body)) ||
      (source.body.parentId === primary.body.id && r <= source.soi)
    )
      throw new RangeError('Saved flight is inside another body or sphere of influence')
  }
  return tree
}

// Only the unpowered continuation is relevant to recovery. A draft burn
// may never be armed and a docked ship follows its station.
export function approaching(
  system: StarSystem,
  ship: Ship,
  time: number,
  seed: number,
  docked: boolean,
): SaveTrajectory {
  const tree = checkOrbit(system, ship, time)
  if (docked) return false
  const danger = troubleAhead({ ship, tree, terrain: flightSurface(seed) })
  return danger === null ? 'unchecked' : danger !== ''
}

function earthArrival(body: Body, time: number, height: number) {
  const ship = circularStart(body, arrivalTime, height, 35, -79, 47)
  if (time === arrivalTime) return ship

  // Meridian trails the coastal dawn start by stagingRange. Advance that
  // orbit in inertial space, leaving a 20 km arc ahead of the collar for
  // a paid transfer. Equal radii keep the gap open during a two-body coast.
  const radius = body.radius + height
  const rate = Math.sqrt(body.mu / radius) / radius
  const period = (2 * Math.PI) / rate
  const phase = ((time - arrivalTime) % period) * rate + (20_000 - stagingRange) / radius
  const normal = new Vector3().crossVectors(ship.position, ship.velocity).normalize()
  const turn = new Quaternion().setFromAxisAngle(normal, phase)
  rotate(turn, ship.position, ship.position)
  rotate(turn, ship.velocity, ship.velocity)
  copyAttitude(ship.attitude, new Quaternion().copy(ship.attitude).premultiply(turn).normalize())
  return ship
}

// A jump is an explicit assisted insertion. Prefer a planet with a
// conservative, ring-free orbit. Empty systems use a stellar parking orbit
// inside the first planet's periapsis. Arrival never consumes simulation time.
export function insertion(system: StarSystem, destination: Destination, time = arrivalTime) {
  if (!destination.available || destination.star.id !== system.star.id)
    throw new RangeError('Unavailable destination')
  const preferred = system.star.id === 'sun' ? 'earth' : destination.startId
  const tree = createEphemeris(system)
  tree.sample(time)
  const host = tree.sources.find((source) => source.body.id === system.star.id)
  if (!host) throw new Error('Unknown host')
  for (const source of tree.sources) {
    const { body, soi } = source
    if (body.kind === 'star') continue
    if (preferred ? body.id !== preferred : body.parentId !== system.star.id) continue
    const height = Math.max(400_000, (body.atmosphere?.top ?? 0) + 100_000)
    const r = body.radius + height
    if (r >= 0.3 * soi || (body.rings && r >= body.rings[0])) continue
    if (
      tree.sources.some(
        ({ body: moon, soi: extent }) =>
          moon.parentId === body.id && moon.orbit && moon.orbit.periapsis - extent <= r,
      )
    )
      continue
    let ship: Ship
    if (system.star.id === 'sun') ship = earthArrival(body, time, height)
    else {
      // Choose a daytime orbit 35° west of the substellar meridian.
      const direction = starlight(body, host.frame, source.frame, time)
      const latitude =
        (Math.atan2(direction.z, Math.hypot(direction.x, direction.y)) * 180) / Math.PI
      const longitude = (Math.atan2(direction.y, direction.x) * 180) / Math.PI - 35
      ship = circularStart(body, time, height, latitude, longitude, 47)
    }
    checkOrbit(system, ship, time)
    return ship
  }
  if (preferred) throw new RangeError('Home orbit unavailable')
  const star = host.body
  const radius = Math.min(
    100 * star.radius,
    ...tree.sources
      .filter(({ body }) => body.parentId === star.id)
      .map(({ body, soi }) => 0.5 * (body.orbit!.periapsis - soi)),
  )
  if (!(radius >= 3 * star.radius)) throw new RangeError('No safe parking orbit')
  const ship = circularStart(star, time, radius - star.radius, 0, 0, 90)
  checkOrbit(system, ship, time)
  return ship
}

// Radius in body radii, planetocentric latitude and longitude relative
// to local noon in degrees. Park outside the rings and away from the
// moons' orbital bands. These are starting states, never jump arrivals.
const overlooks = {
  moon: { radii: 3.52, latitude: 8, longitude: 63, heading: 38 },
  mars: { radii: 3.57, latitude: 12, longitude: 47, heading: 56 },
  jupiter: { radii: 3.52, latitude: -9, longitude: 42, heading: 42 },
  saturn: { radii: 5.98, latitude: 26, longitude: 46, heading: 35 },
} satisfies Record<
  SandboxOrbit,
  { radii: number; latitude: number; longitude: number; heading: number }
>

// Saves contain a ship and a target, not a chase camera. Recover the
// overlook around these worlds on load and after service. At 2–10 radii
// the globe spans 11–60 degrees. Keep the usual horizon view during a
// low pass and don't point away from the flight path for a distant dot.
export function frameSandboxOrbit(system: StarSystem, mode: Mode, ship: Ship, shared = false) {
  if (
    mode !== 'sandbox' ||
    (!shared && (system.star.id !== 'sun' || !Object.hasOwn(overlooks, ship.frameId)))
  )
    return false
  const body = system.bodies.find((candidate) => candidate.id === ship.frameId)
  if (!body) return false
  const { x, y, z } = ship.position
  const radii = Math.hypot(x, y, z) / body.radius
  return radii >= 2 && radii <= 10
}

export function sandboxStart(system: StarSystem, mode: Mode, id: SandboxOrbit) {
  if (mode !== 'sandbox' || system.star.id !== 'sun' || !Object.hasOwn(overlooks, id))
    throw new RangeError('Invalid Sandbox orbit')
  const body = system.bodies.find((body) => body.id === id)
  if (!body) throw new RangeError('Starting body unavailable')
  // Jupiter turns its long-lived storm into daylight a little later.
  // Choose the launch epoch, leaving rotation and weather on the same clock.
  const time = id === 'jupiter' ? arrivalTime + 12_000 : arrivalTime
  const tree = createEphemeris(system)
  tree.sample(time)
  const sun = starlight(body, tree.frame('sun'), tree.frame(id), time)
  const noon = (Math.atan2(sun.y, sun.x) * 180) / Math.PI
  const { radii, latitude, longitude, heading } = overlooks[id]
  const lon = ((noon + longitude + 540) % 360) - 180
  // View Saturn from the illuminated side of the rings.
  const lat = body.rings && sun.z < 0 ? -Math.abs(latitude) : latitude
  const ship = circularStart(body, time, body.radius * (radii - 1), lat, lon, heading)
  checkOrbit(system, ship, time)
  return { ship, time }
}

function parkingOrbit(system: StarSystem, id: string) {
  const tree = createEphemeris(system)
  const source = tree.sources.find((s) => s.body.id === id)
  if (!source) return
  const { body, soi } = source
  const minimum = body.radius + Math.max(body.atmosphere?.top ?? 0, 16_000)
  let limit = soi
  for (const child of tree.sources) {
    if (child.body.parentId !== id || !child.body.orbit) continue
    limit = Math.min(limit, child.body.orbit.periapsis - child.soi)
  }
  if (!(limit > minimum)) return
  // Stay inside the innermost moon. If the chosen radius crosses the
  // rings, move to the middle of a clear band on either side of them.
  let radius = Math.min(Math.max(minimum + 40_000, 3.5 * body.radius), (minimum + limit) / 2)
  if (body.rings && radius >= body.rings[0] && radius <= body.rings[1]) {
    if (body.rings[0] > minimum) radius = (minimum + body.rings[0]) / 2
    else if (body.rings[1] < limit) radius = (body.rings[1] + limit) / 2
    else return
  }
  return { tree, source, radius }
}

export function canShareOrbit(system: StarSystem, id: string) {
  return id === 'earth' || Object.hasOwn(overlooks, id) || !!parkingOrbit(system, id)
}

/** A shared location is a fresh, circular insertion at a safe radius.
 * Retain the authored angles and lighting of the five menu presets. */
export function spotOrbit(system: StarSystem, id: string, destination: Destination) {
  if (id === 'earth') return { ship: insertion(system, destination), time: arrivalTime }
  if (id === 'moon' || id === 'mars' || id === 'jupiter' || id === 'saturn')
    return sandboxStart(system, 'sandbox', id)
  const orbit = parkingOrbit(system, id)
  if (!orbit) throw new RangeError('No clear orbit here')
  const { tree, source, radius } = orbit
  const { body } = source
  const time = arrivalTime
  let longitude = 0
  if (id !== system.star.id) {
    tree.sample(time)
    const sun = starlight(body, tree.frame(system.star.id), source.frame, time)
    longitude = (Math.atan2(sun.y, sun.x) * 180) / Math.PI + 42
  }
  const ship = circularStart(body, time, radius - body.radius, 12, longitude, 47)
  checkOrbit(system, ship, time)
  return { ship, time }
}

export function restoredShip(system: StarSystem, record: FlightRecord) {
  const { snapshot } = record.voyage
  if (system.star.id !== snapshot.system.id) throw new Error('Wrong system')
  checkOrbit(system, snapshot.ship, snapshot.time)
  return structuredClone(snapshot.ship)
}
