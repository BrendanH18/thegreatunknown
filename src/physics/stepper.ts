import type {
  Ephemeris,
  OrbitStepper,
  Propulsion,
  StarSystem,
  State,
  StepResult,
  Surface,
  Vec3,
} from '../core/contracts'
import { createEncounterReader, inside, owns, snapshot, type Snapshot } from './encounter'
import { createEphemeris, switchFrame } from './ephemeris'
import { coast, createIntegrator, empty, length } from './integration'

function copy(out: Vec3, value: Vec3) {
  out.x = value.x
  out.y = value.y
  out.z = value.z
}

function same(a: Vec3, b: Vec3) {
  return a.x === b.x && a.y === b.y && a.z === b.z
}

type Reason = StepResult['reason']

export function createOrbitStepper(system: StarSystem, surface: Surface): OrbitStepper {
  const tree = createEphemeris(system)
  return {
    ...tree,
    presentation: createEphemeris(system),
    ...createPropagation(tree, surface, 'flight'),
  }
}

// Predictions share the contact and dominance rules, but warp warnings
// and atmospheric entry only interrupt live flight.
export function createPropagation(
  tree: Ephemeris,
  surface: Surface,
  mode: 'flight' | 'prediction',
) {
  const planning = mode === 'prediction'
  const numeric = createIntegrator(tree)
  const read = createEncounterReader(surface)
  const direction = empty().position
  const scratch = empty()
  let start = empty(),
    next = empty()
  let epoch = 0,
    elapsed = 0,
    rails = false,
    disposed = false,
    radialReach = 0
  let steps = 0,
    retries = 0,
    probes = 0,
    encounter = ''
  let reason: Reason = 'normal'
  let lastFrame = ''
  // Keep force order unchanged. For overlapping SOIs the smallest containing
  // sphere wins, then the stable, case-sensitive body ID (also for siblings).
  const byId = new Map(tree.sources.map((source) => [source.body.id, source]))
  const guards = tree.sources
    .map((source) => {
      const { body, soi } = source
      const top = body.atmosphere?.top ?? 0
      if (body.atmosphere && !(top > 0 && Number.isFinite(body.radius + top)))
        throw new RangeError('Invalid atmosphere')
      let acceleration = 0
      let b = body
      while (b.orbit) {
        const parent = byId.get(b.parentId!)!.body
        acceleration += (b.mu + parent.mu) / b.orbit.periapsis ** 2
        b = parent
      }
      return {
        source,
        acceleration,
        air: top && !planning ? body.radius + top : 0,
        warning: planning ? 0 : 1.25 * Math.max(soi, body.radius + top),
        armed: false,
        left: snapshot(),
        right: snapshot(),
      }
    })
    .sort((a, b) => {
      if (a === b) return 0
      return a.source.soi - b.source.soi || (a.source.body.id < b.source.body.id ? -1 : 1)
    })
  type Guard = (typeof guards)[number]
  let primary: Guard,
    rank = 0
  const probe = snapshot()

  function nearWarning(g: Guard) {
    return g.left.distance <= g.warning * (1 + 8 * Number.EPSILON) + g.left.uncertainty
  }

  function dominant(): Guard {
    for (let i = 0; i < guards.length; i++) {
      const g = guards[i]!
      if (g.source.soi === Infinity || owns(g.left, g.source.soi, g === primary)) return g
    }
    throw new RangeError('Missing primary')
  }

  function trial(end: number, out: State) {
    if (!rails) return numeric.trial(start, elapsed, end, out)
    radialReach = coast(start, primary.source.body.mu, end - elapsed, out)
    tree.sample(epoch + end)
    return 0
  }

  function at(g: Guard, t: number) {
    if (++probes > 16384) throw new RangeError('Encounter search budget exhausted')
    trial(t, scratch)
    read(primary.source, g.source, scratch, epoch + t, probe)
  }

  function event(i: number, s: Snapshot): Reason {
    const g = guards[i]!
    if (s.clearance <= 8 * Number.EPSILON * s.distance) return 'surface'
    if (
      i <= rank &&
      g.source.soi !== Infinity &&
      owns(s, g.source.soi, g === primary) !== (g === primary)
    )
      return 'approach'
    if (g.air && inside(s, g.air) !== inside(g.left, g.air)) return 'atmosphere'
    // An extremum may be just past the inbound crossing. Two receding
    // samples alone cannot establish an entry, even if their range jitters.
    if (i < rank && g.armed && (g.left.radial < 0 || s.radial < 0) && inside(s, g.warning))
      return 'approach'
    return 'normal'
  }

  // A short arc can enter AND leave a sphere. Split at a bracketed
  // stationary range, including an apoapsis inside the current SOI.
  // Evaluate candidates on fresh force/Kepler solutions.
  function extremum(g: Guard, end: number) {
    let lo = elapsed,
      hi = end
    const descending = g.left.radial < 0
    for (let j = 0; j < 48; j++) {
      const mid = lo + (hi - lo) / 2
      if (mid === lo || mid === hi) break
      at(g, mid)
      const falling = probe.radial < 0
      if (falling === descending) lo = mid
      else hi = mid
    }
    at(g, hi)
    return hi
  }

  function locate(end: number) {
    let first = end
    const primaryReach = radialReach
    for (let i = 0; i < guards.length; i++) {
      const g = guards[i]!
      const { left, right, air, warning, source } = g
      let hi = end
      let hit = event(i, right)
      // Broad phase avoids resolving tiny oscillations of a circular orbit
      // far from any threshold. A stationary point requires radial reversal.
      const reach =
        rails && g === primary ? primaryReach : (end - elapsed) * Math.max(left.speed, right.speed)
      const descending = left.radial < 0
      const nowDescending = right.radial < 0
      if (
        descending !== nowDescending &&
        (left.clearance <= reach ||
          (air && Math.abs(left.distance - air) <= reach) ||
          (i <= rank && Math.abs(left.distance - source.soi) <= reach) ||
          (i < rank && warning && Math.abs(left.distance - warning) <= reach))
      ) {
        const turning = extremum(g, end)
        const there = event(i, probe)
        if (there !== 'normal') {
          hi = turning
          hit = there
        }
      }
      if (hit === 'normal') continue
      let lo = elapsed
      // For monotone numerical crossings, try Newton steps in the bracket.
      // Stop only on the accepted side, within both the radial tolerance
      // and a nanosecond of travel. Keep bisection for grazes and turns.
      const warningEntry = i < rank && g.armed
      const threshold = warningEntry ? warning : source.soi
      const refine =
        !rails &&
        hit === 'approach' &&
        !(warningEntry && nearWarning(g)) &&
        descending === nowDescending &&
        (g === primary ? !descending && left.distance > air : descending && threshold > air)
      let sample = right
      let t = hi
      for (let j = 0; j < 56; j++) {
        // A compensated restamp can itself straddle an armed warning.
        // Resolve that entry to a few clock ulps so Kahan's half-ulp
        // carry still permits progress. Keep the integrated upper bracket.
        if (
          warningEntry &&
          hit === 'approach' &&
          lo === 0 &&
          hi <= 4 * Number.EPSILON * Math.abs(epoch)
        )
          break
        let mid = lo + (hi - lo) / 2
        if (refine && j < 4 && sample.radial !== 0) {
          const gap = sample.distance - threshold
          const correction = (gap * sample.distance) / sample.radial
          if (
            t === hi &&
            Math.abs(gap) <= 8 * Number.EPSILON * threshold &&
            Math.abs(correction) < 1e-9
          )
            break
          const estimate = t - correction
          if (estimate > lo && estimate < hi) mid = estimate
        }
        if (mid === lo || mid === hi) break
        at(g, mid)
        t = mid
        sample = probe
        const candidate = event(i, probe)
        if (candidate === 'normal') lo = mid
        else {
          hi = mid
          hit = candidate
        }
      }
      if (hi < first || (hi === first && (!encounter || hit === 'surface'))) {
        first = hi
        encounter = source.body.id
        reason = hit
      }
    }
    return first
  }

  // Restrict straight-line travel and gravitational curvature before
  // integrating. For a moving centre, include its ancestors' maximum
  // conic accelerations along with the ship's local force estimate.
  function limitStep(limit: number, force: Propulsion, cutoff: number) {
    let acceleration = primary.source.body.mu / primary.left.distance ** 2
    if (!rails) {
      for (let i = 0; i < guards.length; i++) {
        const g = guards[i]!
        if (g !== primary) acceleration += g.source.body.mu / g.left.distance ** 2
      }
      if (force.active && elapsed < cutoff) {
        force.accelerationAt(elapsed, direction)
        acceleration += length(direction)
      }
    }
    for (let i = 0; i < guards.length; i++) {
      const g = guards[i]!
      const d = g.left.distance
      const a = acceleration + (primary === g ? 0 : primary.acceleration + g.acceleration)
      limit = Math.min(limit, (0.35 * d) / Math.max(g.left.speed, Math.sqrt(d * a)))
      // Sample changing body-fixed relief even at constant centre range.
      if (d < 2 * g.source.body.radius) {
        limit = Math.min(limit, 0.1 / Math.abs(g.source.body.spinRate))
        if (g.left.clearance < 0.02 * d) limit = Math.min(limit, (0.05 * d) / g.left.speed)
      }
    }
    return Math.min(elapsed + limit, elapsed < cutoff ? cutoff : Infinity)
  }

  function readEnd(end: number) {
    for (let i = 0; i < guards.length; i++) {
      const g = guards[i]!
      read(primary.source, g.source, next, epoch + end, g.right)
    }
  }

  const advance: OrbitStepper['advance'] = (
    state,
    frameId,
    force,
    time,
    seconds,
    allowRails,
    result,
  ) => {
    const { cutoffSeconds: cutoff = Infinity } = force
    rank = guards.length - 1
    while (rank >= 0 && guards[rank]!.source.body.id !== frameId) rank--
    if (
      disposed ||
      rank < 0 ||
      !Number.isFinite(time + seconds) ||
      !(seconds > 0) ||
      typeof allowRails !== 'boolean' ||
      typeof force.active !== 'boolean' ||
      typeof force.accelerationAt !== 'function' ||
      typeof cutoff !== 'number' ||
      !(cutoff >= 0) ||
      (force.active && cutoff === 0) ||
      state.position === state.velocity ||
      !Number.isFinite(length(state.position) + length(state.velocity))
    )
      throw new RangeError('Invalid orbital trial')

    // Only carry the warning side along the exact accepted trajectory.
    // A seek or different input starts a fresh search.
    const continuous =
      frameId === lastFrame &&
      Math.abs(time - (epoch + elapsed)) <= Number.EPSILON * Math.abs(time) &&
      same(state.position, start.position) &&
      same(state.velocity, start.velocity)
    lastFrame = ''
    primary = guards[rank]!
    epoch = time
    elapsed = steps = retries = probes = 0
    encounter = ''
    reason = force.active ? 'thrust' : 'normal'
    rails = allowRails && !force.active
    copy(start.position, state.position)
    copy(start.velocity, state.velocity)
    numeric.begin(primary.source, force, time, cutoff)
    tree.sample(epoch)
    for (let i = 0; i < guards.length; i++) {
      const g = guards[i]!
      read(primary.source, g.source, start, epoch, g.left)
      // Carry the accepted side through a compensated restamp. Reclassifying
      // an ambiguous start can both lose a slow entry and repeat a prior one.
      if (i < rank && g.warning && !continuous) g.armed = !nearWarning(g)
      if (g.left.clearance <= 8 * Number.EPSILON * g.left.distance) {
        reason = 'surface'
        encounter = g.source.body.id
        break
      }
      if (allowRails && !force.active && g.air && inside(g.left, g.air, true)) {
        reason = 'atmosphere'
        encounter = g.source.body.id
      } else if (rails && i < rank && g.warning && nearWarning(g)) {
        // Occupancy selects the integrator. Only crossing inward is an event.
        // Keep this entire trial numeric so partial presentation coasts agree.
        rails = false
      }
    }
    if (reason !== 'surface') {
      const owner = dominant()
      if (owner !== primary) encounter = owner.source.body.id
    }
    let suggested = seconds
    while (elapsed < seconds && !encounter) {
      let end = Math.min(seconds, limitStep(suggested, force, cutoff))
      for (;;) {
        if (!(end > elapsed) || steps + retries >= 16384)
          throw new RangeError('Orbital step budget exhausted')
        const error = trial(end, next)
        if (!Number.isFinite(error)) throw new RangeError('Invalid integration error')
        suggested = (end - elapsed) * Math.min(4, 0.9 / error ** 0.2)
        if (error <= 1) break
        retries++
        end = elapsed + suggested
      }
      readEnd(end)
      const accepted = locate(end)
      if (encounter) {
        trial(accepted, next)
        readEnd(accepted)
      }
      const old = start
      start = next
      next = old
      for (let i = 0; i < guards.length; i++) {
        const g = guards[i]!
        const swap = g.left
        g.left = g.right
        g.right = swap
        // The nominal predicate is identical to event() at every accepted
        // endpoint. Only a definite departure rearms the warning.
        if (i < rank && g.warning) {
          if (inside(g.left, g.warning)) g.armed = false
          else if (!nearWarning(g)) g.armed = true
        }
      }
      elapsed = accepted
      steps++
      // Return each resolved arc for drawing and closest-point refinement.
      if (planning) break
    }
    if (probes && !encounter) tree.sample(epoch + elapsed)
    const target = reason === 'surface' ? primary : dominant()
    if (primary !== target) {
      switchFrame(start, primary.source.frame, target.source.frame, start)
      reason = 'approach'
      encounter = target.source.body.id
    }
    copy(state.position, start.position)
    copy(state.velocity, start.velocity)
    if (target === primary) lastFrame = target.source.body.id
    result.frameId = target.source.body.id
    result.reason = reason
    result.seconds = elapsed
    // Partial presentation replays the accepted arc with this integrator.
    // The caller drops warp independently when it consumes the boundary.
    result.rails = rails && elapsed > 0
  }
  return {
    advance,
    stats: () => ({
      steps,
      retries,
      probes,
      evaluations: numeric.evaluations(),
      encounter,
      rails,
      disposed,
    }),
    dispose() {
      disposed = true
    },
  }
}
