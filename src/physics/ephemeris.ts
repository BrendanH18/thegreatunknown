import { relativeState } from '../core'
import type {
  Body,
  Borrowed,
  Ephemeris,
  Frame,
  GravitySource,
  StarSystem,
  State,
  Vec3,
} from '../core/contracts'
import { fixedOrbit, propagate } from './conics'
import { createWeakField } from './compact'
import { binaryOrbit } from './binaryOrbit'

function positive(value: number): boolean {
  return Number.isFinite(value) && value > 0
}

function finite(v: Vec3): boolean {
  return Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z)
}

function zero(): State {
  return { position: { x: 0, y: 0, z: 0 }, velocity: { x: 0, y: 0, z: 0 } }
}

function copy(from: Vec3, to: Vec3): void {
  to.x = from.x
  to.y = from.y
  to.z = from.z
}

function validateBody(body: Body): void {
  const { id, pole } = body
  if (typeof id !== 'string' || !id.trim() || id === 'galaxy' || id.startsWith('local/'))
    throw new RangeError('Invalid or reserved body ID')
  if (!positive(body.radius) || !positive(body.mass) || !positive(body.mu))
    throw new RangeError(`Invalid radius, mass or GM for ${id}`)
  if (
    !finite(pole) ||
    pole.z < 0 ||
    Math.abs(Math.hypot(pole.x, pole.y, pole.z) - 1) > 1e-12 ||
    !Number.isFinite(body.spinRate) ||
    !Number.isFinite(body.primeMeridian)
  )
    throw new RangeError(`Invalid rotation for ${id}`)
}

interface Track {
  solve(): void
  frame: Frame
  next: State
}

interface Stage {
  time: number
  tracks: Track[]
}

/**
 * Build one tree per consumer, initially stamped at J2000.
 * All positions are already in metres, including the fixed galaxy address.
 * Returned frames and their vectors are borrowed and updated in place.
 */
export function createEphemeris(system: StarSystem): Ephemeris {
  const tree = buildTree(system, false)
  tree.sample(0)
  return tree
}

// The two trees own all their storage. A presentation right at a tick
// boundary may read the matching, completed private solve, never the
// borrowed frames that callers can overwrite. No sharing between flights.
export function createFlightTrees(system: StarSystem) {
  const stage: Stage = { time: NaN, tracks: [] }
  const tree = buildTree(system, false, stage)
  const presentation = buildTree(system, false, undefined, stage)
  tree.sample(0)
  presentation.sample(0)
  return { tree, presentation }
}

// Private C1104 trial. Never expose the generic tree without its flight limits.
export function createCompactEphemeris(system: StarSystem) {
  const tree = buildTree(system, true)
  const field = createWeakField(tree.sources)
  tree.sample(0)
  return { ...tree, field }
}

function buildTree(
  system: StarSystem,
  compact: boolean,
  stage: Stage = { time: NaN, tracks: [] },
  live?: Stage,
): Ephemeris {
  const { star, bodies, belt } = system
  const root = bodies[0]
  if (
    !root ||
    root.id !== star.id ||
    (!compact && root.kind !== 'star') ||
    root.parentId !== null ||
    root.orbit !== null ||
    root.mass !== star.mass ||
    !finite(star.position) ||
    (compact && system.companions.length !== 0)
  )
    throw new RangeError('Expected a parentless star matching the system')

  const binary = system.companions.length ? binaryOrbit(system, root) : undefined
  const galaxy: Frame = { id: 'galaxy', parent: null, ...zero() }
  const byId = new Map<string, GravitySource>()
  const { tracks } = stage
  const sources: GravitySource[] = []
  let pendingTime = 0
  for (const source of bodies) {
    validateBody(source)
    if (byId.has(source.id)) throw new RangeError(`Duplicate body ID ${source.id}`)
    // Own orbital and rotation records as well as translations. The original
    // catalogue and any prediction or presentation tree can outlive this one.
    const body = structuredClone(source)
    const { id, orbit, parentId } = body
    let frame: Frame
    let soi = Infinity
    if (parentId === null) {
      if (source !== root) throw new RangeError(`Unexpected root ${id}`)
      frame = { id, parent: galaxy, ...zero() }
      copy(star.position, frame.position)
    } else {
      // The parent-first contract rules out cycles without recursive traversal.
      const parent = byId.get(parentId)
      const companion = source === binary?.secondary
      if (!parent || (body.kind === 'star' && !companion))
        throw new RangeError(`Invalid hierarchy at ${id}`)
      if (
        !orbit ||
        !(orbit.periapsis > parent.body.radius + body.radius) ||
        !(orbit.eccentricity >= 0 && orbit.eccentricity < 1)
      )
        throw new RangeError(`Expected a bound, non-intersecting orbit for ${id}`)

      // Fixed Laplace SOI for patched conics. Use the mass ratio here and
      // the independently supplied gravitational parameters for propagation.
      const a = orbit.periapsis / (1 - orbit.eccentricity)
      soi = companion ? binary.soi : a * (body.mass / parent.body.mass) ** (2 / 5)
      if (!positive(soi)) throw new RangeError(`Invalid sphere of influence for ${id}`)
      if (
        binary &&
        !companion &&
        parentId === root.id &&
        a * (1 + orbit.eccentricity) + soi >= binary.limit
      )
        throw new RangeError('Primary disk overlaps the companion approach zone')
      frame = { id, parent: parent.frame, ...zero() }
      // Capture GM once and share the pending timestamp. Passing both
      // through the inner loop boxed doubles per body on V8.
      const mu = parent.body.mu + body.mu
      const next = zero()
      const path = fixedOrbit(orbit, mu)
      tracks.push({ frame, next, solve: () => propagate(path, mu, pendingTime, next) })
      if (companion) {
        // Stage reflex motion after the relative conic and before publication.
        // Local frame differences never subtract two galaxy-scale positions.
        const reflex = zero()
        tracks.push({ frame: parent.frame, next: reflex, solve: () => binary.reflex(next, reflex) })
      }
    }
    const entry = { body, frame, soi }
    sources.push(entry)
    byId.set(id, entry)
  }
  if (belt && !byId.has(belt.parentId)) throw new RangeError('Unknown belt parent')

  function frame(id: string): Frame {
    if (id === galaxy.id) return galaxy
    const source = byId.get(id)
    if (!source) throw new RangeError(`Unknown frame ${id}`)
    return source.frame
  }

  function sample(time: number): void {
    if (!Number.isFinite(time)) throw new RangeError('Invalid ephemeris time')
    // Stage a full epoch before publishing. A failed solve must never leave
    // a moon and its parent sampled at different times.
    // The accepted endpoint, next tick and first RK stage often coincide.
    // Reuse only a complete private stamp at the exact same time.
    // A failed solve may have overwritten part of it. Always republish into
    // the original borrowed vectors, even when we skip the conic solves.
    if (!Object.is(time, stage.time)) {
      stage.time = NaN
      pendingTime = time
      if (live && Object.is(time, live.time)) {
        for (let i = 0; i < tracks.length; i++) {
          const solved = live.tracks[i]!.next
          const staged = tracks[i]!.next
          copy(solved.position, staged.position)
          copy(solved.velocity, staged.velocity)
        }
      } else {
        for (let i = 0; i < tracks.length; i++) {
          const { solve, next } = tracks[i]!
          solve()
          if (!finite(next.position) || !finite(next.velocity))
            throw new RangeError('Nonfinite ephemeris state')
        }
      }
      stage.time = time
    }
    for (let i = 0; i < tracks.length; i++) {
      const { frame, next } = tracks[i]!
      copy(next.position, frame.position)
      copy(next.velocity, frame.velocity)
    }
  }

  return { sources, frame, sample }
}

/**
 * Translate an inertial state at the tree's sampled epoch. Spin belongs to
 * surface poses only. Supply caller-owned output, optionally the input itself.
 */
export function switchFrame(state: Borrowed<State>, from: Frame, to: Frame, out: State): void {
  if (out.position === out.velocity) throw new RangeError('Expected distinct output vectors')
  const { x, y, z } = state.position
  const { x: vx, y: vy, z: vz } = state.velocity
  relativeState(from, to, out)
  out.position.x += x
  out.position.y += y
  out.position.z += z
  out.velocity.x += vx
  out.velocity.y += vy
  out.velocity.z += vz
}
