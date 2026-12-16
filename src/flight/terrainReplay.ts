import { Quaternion, Vector3 } from 'three/webgpu'
import { bodyRotation } from '../core'
import type { Session, Stats } from '../core/contracts'
import { flightGround, flightSeeds, hasFlightGround } from '../planet/flightGround'

// Fixed High projection, 1440 physical lines. At 10 m this site resolves
// to L18 with the flight split budget. The tile format's L22 is not a
// claim about the cover reached by this camera.
const deepest = 18
const orbit = 1_200_000
const low = 10
const steps = 192

function open(input: Session) {
  const primary = input.flight.sources.find((source) => source.body.id === 'moon')
  if (!primary || !hasFlightGround(primary.body)) throw Error('Missing lunar terrain')
  const { body, frame } = primary
  // Sunlit, off the cube axes. Focus straight down the same radial for
  // both legs. Ground height uses the exact seed and relief of the visit.
  const radial = new Vector3(-1, -0.283, -0.178).normalize()
  const radius = body.radius + flightGround(1).height(body, radial)
  const spin = new Quaternion()
  bodyRotation(body, 0, spin)
  radial.applyQuaternion(spin)
  const pose = {
    frame,
    position: new Vector3(),
    attitude: new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), radial),
    fov: input.settings.fov,
  }
  const flight = { ...input.flight, primary }
  const session = { ...input, flight }
  return { session, pose, radial, radius, seed: flightSeeds(1)(body) }
}

/** A graphics traverse in a frozen ephemeris. Only the render copy gets
 * a lunar primary. The ship, simulation, journal and save stay untouched.
 * Prepare, draw and acknowledge exactly once per measured display frame. */
export function terrainReplay() {
  let view: ReturnType<typeof open> | undefined
  let pending = false
  let step = 0
  let frames = 0
  let draws = 0
  let tail = 0
  let height = orbit
  const reading = {
    terrainLevel: -1,
    terrainMaxLevel: deepest,
    terrainPainted: 0,
    terrainDrawn: 0,
    terrainClearance: 0,
    terrainGpuBytes: 0,
    terrainDirection: 0 as -1 | 0 | 1,
    terrainCrossing: false,
    valid: true,
    routeComplete: false,
  }

  function prepare(input: Session) {
    if (pending || !reading.valid || reading.routeComplete) throw Error('Inactive terrain replay')
    if (
      input.journal.mode !== 'sandbox' ||
      input.journal.seed !== 1 ||
      input.flight.time !== 0 ||
      input.flight.primary.body.id !== 'earth' ||
      input.settings.preset !== 'high' ||
      input.settings.scale !== 1 ||
      input.settings.fov !== 51
    )
      throw Error('Unexpected terrain replay inputs')
    view ??= open(input)
    const { session, pose, radial, radius } = view
    if (input.flight.sources !== session.flight.sources) throw Error('Terrain ephemeris replaced')
    height = low * (orbit / low) ** (Math.abs(steps - step) / steps)
    pose.position.copy(radial).multiplyScalar(radius + height)
    pending = true
    return view
  }

  function submitted(stats: Stats) {
    if (!view || !pending) throw Error('Missing terrain frame')
    pending = false
    const { surfaceLevel: level, surfacePainted: painted, surfaceTerrain: terrain } = stats
    if (
      ++frames > 3600 ||
      stats.width !== 2560 ||
      stats.height !== 1440 ||
      stats.effectiveScale !== 1 ||
      typeof stats.draws !== 'number' ||
      !Number.isSafeInteger(stats.draws) ||
      stats.draws <= draws ||
      stats.surfaceBody !== 'moon' ||
      stats.surfaceSeed !== view.seed ||
      stats.surfaceReason !== 'visit' ||
      stats.surfaceSubmitted !== true ||
      stats.surfaceFailed !== 0 ||
      stats.surfaceMissedDraws !== 0 ||
      typeof stats.surfaceGpuBytes !== 'number' ||
      typeof terrain !== 'boolean' ||
      typeof stats.surfaceEyeClearance !== 'number' ||
      !(Math.abs(stats.surfaceEyeClearance - height) < 0.01) ||
      typeof level !== 'number' ||
      !Number.isInteger(level) ||
      level > deepest ||
      typeof painted !== 'number' ||
      !Number.isSafeInteger(painted) ||
      painted !== stats.surfaceDrawn ||
      (terrain ? level < 0 || painted <= 0 : level !== -1 || painted !== 0) ||
      (step === 0 && terrain) ||
      (height <= 500_000 && !terrain)
    ) {
      reading.valid = false
      return reading
    }
    draws = stats.draws
    reading.terrainPainted = painted
    reading.terrainDrawn = stats.surfaceDrawn
    reading.terrainClearance = stats.surfaceEyeClearance
    reading.terrainGpuBytes = stats.surfaceGpuBytes
    const delta = level - reading.terrainLevel
    reading.terrainDirection = delta > 0 ? 1 : delta < 0 ? -1 : 0
    reading.terrainCrossing = delta !== 0
    reading.terrainLevel = level

    // Include every worker wait and dissolve in timing. Hold for the
    // initial cut, the first handoff, and a settled turnaround at 10 m.
    if (step === 2 * steps) {
      if (terrain) reading.valid = false
      else if (++tail >= 3) reading.routeComplete = true
    } else if (step === steps) {
      if (stats.surfaceCurrent && level === deepest) step++
    } else if (step === 0 ? stats.surfaceCurrent : terrain || height > 670_000 || step > steps) {
      step++
    }
    return reading
  }
  return { prepare, submitted }
}
