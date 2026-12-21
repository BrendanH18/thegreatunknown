import { Matrix4, Quaternion, Vector3 } from 'three/webgpu'
import { bodyRotation, relativeState } from '../core'
import type {
  Body,
  Coordinates,
  LandingMap,
  PracticeApproach,
  Ship,
  StarSystem,
} from '../core/contracts'
import { createEphemeris } from '../physics'
import { createPilot, createShip } from '../ship'
import { thrust } from '../ship/burn'
import { arrivalTime } from './arrival'
import { inspectApproach, practiceGap, practiceWorld } from './practiceWorlds'
import { translation } from './telemetry'

export class PracticeError extends Error {
  override name = 'PracticeError'
}

const rad = Math.PI / 180

// Preparation can be waiting on a coast download when the flight is
// withdrawn. Release the caller so it can dispose its map immediately.
export async function prepareTerrain(body: Body, map: LandingMap, signal: AbortSignal) {
  signal.throwIfAborted()
  let abort!: () => void
  const stopped = new Promise<never>((_, reject) => {
    abort = () => reject(signal.reason)
    signal.addEventListener('abort', abort, { once: true })
  })
  try {
    await Promise.race([map.prepare(body), stopped])
  } finally {
    signal.removeEventListener('abort', abort)
  }
}

function radial({ latitude, longitude }: Coordinates) {
  const lat = latitude * rad
  const lon = longitude * rad
  return new Vector3(Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat))
}

function chooseSite(system: StarSystem, body: Body, rotation: Quaternion, map: LandingMap) {
  const tree = createEphemeris(system)
  tree.sample(arrivalTime)
  const light = translation()
  relativeState(tree.frame('sun'), tree.frame(body.id), light)
  const sun = new Vector3()
    .copy(light.position)
    .normalize()
    .applyQuaternion(rotation.clone().invert())
  const noon = Math.atan2(sun.y, sun.x) / rad

  // Prefer oblique light to show the relief. Keep the Sun at least 30°
  // above the horizon, including at high subsolar latitudes on Triton.
  let best: { site: Coordinates; height: number; slope: number } | undefined
  for (const offset of [-35, 35, -20, 20, 0, -50, 50]) {
    const longitude = ((Math.round(noon) + offset + 540) % 360) - 180
    for (const latitude of [15, -15, 0, 30, -30, 45, -45, 60, -60]) {
      const site = { latitude, longitude }
      if (radial(site).dot(sun) < 0.5) continue
      const { height, slope, hazard } = map.inspect(body, site)
      if (hazard || !Number.isFinite(height) || !Number.isFinite(slope)) continue
      if (!best || slope < best.slope) best = { site, height, slope }
      if (slope <= 1) return best
    }
  }
  if (!best)
    throw new PracticeError('No suitable sunlit site found. Try coordinates or another world.')
  return best
}

/** Only a fresh Sandbox may request this starting state. The caller owns the map. */
export async function practiceApproach(
  system: StarSystem,
  request: PracticeApproach,
  map: LandingMap,
  signal: AbortSignal,
): Promise<{ ship: Ship; time: number }> {
  signal.throwIfAborted()
  const body = system.bodies.find((candidate) => candidate.id === request.bodyId)
  if (body?.id === 'phobos')
    throw new PracticeError('The sphere of influence of Phobos ends below its surface. Try Deimos.')
  const remote = system.star.id !== 'sun'
  if (!body || !practiceWorld(body) || (remote && !request.site))
    throw new PracticeError('Choose a solid planet or moon.')
  const site = request.site === null ? null : { ...request.site }
  if (
    site &&
    (!Number.isFinite(site.latitude) ||
      Math.abs(site.latitude) > 90 ||
      !Number.isFinite(site.longitude) ||
      Math.abs(site.longitude) > 180)
  )
    throw new PracticeError('Use latitude from −90° to 90° and longitude from −180° to 180°.')

  const rotation = new Quaternion()
  bodyRotation(body, arrivalTime, rotation)
  let chosen: { site: Coordinates; height: number }
  try {
    await prepareTerrain(body, map, signal)
    signal.throwIfAborted()
    if (site) {
      const { height, slope, hazard } = inspectApproach(map, body, site)
      if (hazard) throw new PracticeError(`${body.name} · ${hazard}. Try another site.`)
      if (!Number.isFinite(height) || !Number.isFinite(slope)) throw new Error()
      chosen = { site, height }
    } else chosen = chooseSite(system, body, rotation, map)
  } catch (error) {
    signal.throwIfAborted()
    if (error instanceof PracticeError) throw error
    throw new PracticeError(
      `Could not check the surface of ${body.name}. Retry or choose another world.`,
    )
  }
  signal.throwIfAborted()

  // Local −Z is the thrust axis. Build north from longitude even at a pole.
  const up = radial(chosen.site).applyQuaternion(rotation)
  const lon = chosen.site.longitude * rad
  const east = new Vector3(-Math.sin(lon), Math.cos(lon), 0).applyQuaternion(rotation)
  const north = up.clone().cross(east)
  const attitude = new Quaternion()
    .setFromRotationMatrix(new Matrix4().lookAt(new Vector3(), up, north))
    .normalize()
  const position = up.multiplyScalar(body.radius + chosen.height + 8 + practiceGap)
  const spin = new Vector3().copy(body.pole).multiplyScalar(body.spinRate)
  const ship = createShip(body.id, { position, velocity: spin.clone().cross(position) })
  const { x, y, z, w } = attitude
  ship.attitude = { x, y, z, w }
  Object.assign(ship.angularVelocity, spin.applyQuaternion(attitude.invert()))

  // Leave throttle margin for landing. On Earth also leave enough
  // propellant for a prompt launch to open space after the default settle.
  if (body.id === 'earth') ship.fuel = 16_000
  if (body.id === 'venus') ship.fuel = 9_000
  if (remote) {
    const primary = createEphemeris(system).sources.find((s) => s.body.id === body.id)
    const r = position.length()
    if (!primary || !(r < primary.soi)) throw new PracticeError('Outside the landing frame.')
    // Heavy planets can exceed full-tank hover thrust. Leave 10% control authority.
    const allowance = Math.floor((0.9 * thrust * r * r) / body.mu - ship.dryMass)
    if (!(allowance > 0)) throw new PracticeError('Too much gravity to hover here.')
    ship.fuel = Math.min(ship.fuel, allowance)
  }
  const pilot = createPilot()
  pilot.refresh(ship, 3)
  pilot.dispose()
  return { ship, time: arrivalTime }
}
