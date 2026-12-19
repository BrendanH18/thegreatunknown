import type {
  OrbitStepper,
  Propulsion,
  StarSystem,
  State,
  StepResult,
  Surface,
  Vec3,
} from '../core/contracts'
import {
  createEncounterReader,
  inside,
  owns,
  snapshot,
  terrainSpeed,
  terrainStride,
  type Snapshot,
} from './encounter'
import type { TrialTree } from './compact'
import { createCompactEphemeris, createFlightTrees, switchFrame } from './ephemeris'
import { coast, createIntegrator, empty, length } from './integration'
import { localCoasts } from './localCoast'

function copy(out: Vec3, value: Vec3) {
  out.x = value.x
  out.y = value.y
  out.z = value.z
}

function same(a: Vec3, b: Vec3) {
  return a.x === b.x && a.y === b.y && a.z === b.z
}

type Reason = StepResult['reason']

// Leave room in the encounter budget for other guards and root refinement.
// This bounds terrain work per advance without widening any sampling stride.
export const terrainProbeLimit = 1024

export function createOrbitStepper(system: StarSystem, surface: Surface): OrbitStepper {
  const { tree, presentation } = createFlightTrees(system)
  return stepper(tree, presentation, surface)
}

export function createCompactStepper(system: StarSystem, surface: Surface): OrbitStepper {
  return stepper(createCompactEphemeris(system), createCompactEphemeris(system), surface)
}

function stepper(tree: TrialTree, presentation: TrialTree, surface: Surface): OrbitStepper {
  const { frame, sample, sources } = tree
  return {
    frame,
    sample,
    sources,
    presentation,
    ...createPropagation(tree, surface, 'flight'),
  }
}

// Predictions share the contact and dominance rules, but warp warnings
// and atmospheric entry only interrupt live flight.
export function createPropagation(
  tree: TrialTree,
  surface: Surface,
  mode: 'flight' | 'prediction',
) {
  const planning = mode === 'prediction'
  const { field } = tree
  const numeric = createIntegrator(tree)
  const read = createEncounterReader(surface)
  const direction = empty().position
  const scratch = empty()
  const midpoint = empty()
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
  let withAir = false
  // Keep force order unchanged. For overlapping SOIs the smallest containing
  // sphere wins, then the stable, case-sensitive body ID (also for siblings).
  const byId = new Map(tree.sources.map((source) => [source.body.id, source]))
  const isolated = !planning && !field ? localCoasts(byId, surface) : null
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
        inGas: false,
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
  const turnSample = snapshot()

  function nearWarning(g: Guard) {
    return g.left.distance <= g.warning * (1 + 8 * Number.EPSILON) + g.left.uncertainty
  }

  function gasSide(g: Guard, s: Snapshot) {
    // A restamp of a moving centre must not undo an accepted entry
    // while still inbound, or an exit while still outbound.
    const inbound = s.radial < 0
    const extra = withAir && g.inGas === inbound ? s.uncertainty : 0
    return inside(s, g.air, false, extra)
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
    // A primary-relative conic probe needs no other bodies. Rotation uses
    // its own explicit epoch. The accepted endpoint still stamps the tree.
    if (rails && g === primary) coast(start, g.source.body.mu, t - elapsed, scratch)
    else trial(t, scratch)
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
    if (g.air && gasSide(g, s) !== g.inGas) return 'atmosphere'
    // An extremum may be just past the inbound crossing. Two receding
    // samples alone cannot establish an entry, even if their range jitters.
    if (i < rank && g.armed && (g.left.radial < 0 || s.radial < 0) && inside(s, g.warning))
      return 'approach'
    return 'normal'
  }

  // A short arc can enter AND leave a sphere. Split at a bracketed
  // stationary range, including an apoapsis inside the current SOI.
  // Evaluate candidates on fresh force/Kepler solutions.
  function extremum(g: Guard, end: number, gasTurn: boolean) {
    let lo = elapsed,
      hi = end
    const descending = g.left.radial < 0
    let lowRate = g.left.radial,
      highRate = g.right.radial
    for (let j = 0; j < 48; j++) {
      let mid = lo + (hi - lo) / 2
      // The range derivative changes almost linearly on a short graze.
      // Keep the bracket if the secant stalls or fails to find tangency.
      if (gasTurn && j < 6) {
        const estimate = lo + ((hi - lo) * lowRate) / (lowRate - highRate)
        if (estimate > lo && estimate < hi) mid = estimate
      }
      if (mid === lo || mid === hi) break
      at(g, mid)
      if (gasTurn && Math.abs(probe.radial) <= 32 * Number.EPSILON * probe.distance * probe.speed)
        return mid
      const falling = probe.radial < 0
      if (falling === descending) {
        lo = mid
        lowRate = probe.radial
      } else {
        hi = mid
        highRate = probe.radial
      }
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
      let sample = right
      let hit = event(i, right)
      // Broad phase avoids resolving tiny oscillations of a circular orbit
      // far from any threshold. A stationary point requires radial reversal.
      const reach =
        rails && g === primary ? primaryReach : (end - elapsed) * Math.max(left.speed, right.speed)
      const descending = left.radial < 0
      const nowDescending = right.radial < 0
      const nearAir = air > 0 && Math.abs(left.distance - air) <= reach
      if (
        descending !== nowDescending &&
        (left.clearance <= reach ||
          nearAir ||
          (i <= rank && Math.abs(left.distance - source.soi) <= reach) ||
          (i < rank && warning && Math.abs(left.distance - warning) <= reach))
      ) {
        const turning = extremum(g, end, withAir && g === primary && nearAir)
        const there = event(i, probe)
        if (there !== 'normal') {
          hi = turning
          hit = there
          sample = Object.assign(turnSample, probe)
        }
      }
      let lo = elapsed
      const speed = terrainSpeed(source.body, left, right, reach)
      if (speed) {
        for (let s = left; ; s = probe) {
          const t = lo + terrainStride(s, speed)
          if (!(t > lo && t < hi)) break
          at(g, t)
          const candidate = event(i, probe)
          if (candidate !== 'normal') {
            hi = t
            hit = candidate
            sample = probe
            break
          }
          lo = t
          if (probes >= terrainProbeLimit) {
            // Only this prefix is clear. Discard the speculative end, keep
            // testing the other bodies for earlier events and replay the
            // winner. Live flight drops warp on the approach warning.
            if (lo < first) {
              first = lo
              encounter = source.body.id
              reason = planning ? 'normal' : 'approach'
            }
            hit = 'normal'
            break
          }
        }
      }
      if (hit === 'normal') continue
      // Keep Newton estimates inside the bracket. At a grazing gas crossing
      // distance can resolve the accepted side but not nanoseconds of travel.
      // Keep the extra time tolerance for the original approach search.
      const warningEntry = i < rank && g.armed
      // A monotone numerical crossing of the primary has the same
      // spherical threshold even when the caller does not request drag.
      const airCrossing =
        g === primary &&
        hit === 'atmosphere' &&
        (withAir || (!rails && descending === nowDescending))
      const threshold = airCrossing ? air : warningEntry ? warning : source.soi
      const refine =
        airCrossing ||
        (!rails &&
          hit === 'approach' &&
          !(warningEntry && nearWarning(g)) &&
          descending === nowDescending &&
          (g === primary ? !descending && left.distance > air : descending && threshold > air))
      let t = hi
      for (let j = 0; j < 56; j++) {
        // A compensated restamp can itself straddle an armed warning.
        // Resolve that entry to a few clock ulps so Kahan's half-ulp
        // carry still permits progress. Keep the integrated upper bracket.
        if (
          ((warningEntry && hit === 'approach') || (withAir && hit === 'atmosphere')) &&
          lo === 0 &&
          hi <= 4 * Number.EPSILON * Math.abs(epoch)
        )
          break
        let mid = lo + (hi - lo) / 2
        if (refine && j < (airCrossing ? 12 : 4) && sample.radial !== 0) {
          const gap = sample.distance - threshold
          const correction = (gap * sample.distance) / sample.radial
          if (
            t === hi &&
            Math.abs(gap) <= 8 * Number.EPSILON * threshold &&
            ((airCrossing && withAir) || Math.abs(correction) < 1e-9)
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

  // A high-warp tick can contain many certified arcs around one body.
  // Keep the ordinary step lengths, including growth and cutoffs. Stage
  // the whole tick in scratch so any doubt falls back from the same start.
  function tryLocal(seconds: number, cutoff: number) {
    const clear = isolated?.(primary.source)
    if (!clear) return
    const { mu, radius, spinRate } = primary.source.body
    let ship = start
    let out = next
    let t = 0
    let count = 0
    let suggested = seconds
    while (t < seconds) {
      const r = length(ship.position)
      const v = length(ship.velocity)
      let limit = Math.min(suggested, (0.35 * r) / Math.max(v, Math.sqrt(r * (mu / r ** 2))))
      if (r < 2 * radius) limit = Math.min(limit, 0.1 / Math.abs(spinRate))
      const end = Math.min(seconds, t + limit, t < cutoff ? cutoff : Infinity)
      const h = end - t
      if (
        ++count > 64 ||
        !(h > 0) ||
        !clear.eligible(r, v, epoch + t, h) ||
        !clear.trial(ship, r, h, out)
      )
        return
      ship = out
      out = out === next ? scratch : next
      t = end
      suggested = h * 4
    }
    tree.sample(epoch + seconds)
    acceptLocal(ship, count, seconds)
    return true
  }

  // Even at 1× tracing every atmospheric and SOI boundary twice each
  // tick can cost more than the force sum. Certify a single whole
  // numerical step, retaining all RK stages and their original order.
  // A cutoff, retry or uncertain endpoint goes through the full sweep
  // from the untouched start. As on a retry, propulsion is read-only.
  function tryNumeric(seconds: number, cutoff: number, force: Propulsion) {
    if (seconds > 2 || seconds > cutoff) return
    const clear = isolated?.(primary.source)
    if (!clear) return
    const r = length(start.position)
    const v = length(start.velocity)
    if (!clear.eligible(r, v, epoch, seconds)) return
    let thrust = 0
    if (force.active) {
      tree.sample(epoch)
      force.accelerationAt(0, direction)
      thrust = length(direction)
    }
    if (!clear.numericLimit(r, v, seconds, thrust)) return
    numeric.begin(primary.source, force, epoch, cutoff)
    if (!(numeric.trial(start, 0, seconds, next) <= 1)) return
    if (!clear.numericEnd(r, v, seconds, next)) return
    acceptLocal(next, 1, seconds)
    return true
  }

  function acceptLocal(ship: State, count: number, seconds: number) {
    for (let i = 0; i < guards.length; i++) {
      const g = guards[i]!
      // Only warning and gas sides carry across calls. Every certified
      // point is outside each warning and atmosphere, including the start.
      g.inGas = false
      if (i < rank && g.warning) g.armed = true
    }
    copy(start.position, ship.position)
    copy(start.velocity, ship.velocity)
    steps = count
    elapsed = seconds
  }

  // A cutoff, retry or early event can move the accepted midpoint into
  // any substep. Start at the saved substep if possible. If an event moved
  // the midpoint earlier, replay from the caller's still-unmodified state.
  function replayMidpoint(initial: State, cutoff: number, saved: number) {
    const mid = elapsed / 2
    let t = saved,
      h = mid
    if (!saved || saved > mid) {
      t = 0
      copy(midpoint.position, initial.position)
      copy(midpoint.velocity, initial.velocity)
    }
    for (let i = 0; t < mid; i++) {
      const end = Math.min(mid, t + h, t < cutoff ? cutoff : Infinity)
      if (i >= 16384 || !(end > t)) throw new RangeError('Midpoint step budget exhausted')
      const error = numeric.trial(midpoint, t, end, scratch)
      h = (end - t) * Math.min(4, 0.9 / error ** 0.2)
      if (error <= 1) {
        copy(midpoint.position, scratch.position)
        copy(midpoint.velocity, scratch.velocity)
        t = end
      }
    }
    tree.sample(epoch + elapsed)
    return midpoint
  }

  const advance: OrbitStepper['advance'] = (
    state,
    frameId,
    force,
    time,
    seconds,
    allowRails,
    result,
    air,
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
      (air !== undefined && typeof force.massAt !== 'function') ||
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
    const carryAir = continuous && withAir
    withAir = air !== undefined
    lastFrame = ''
    primary = guards[rank]!
    epoch = time
    elapsed = steps = retries = probes = 0
    encounter = ''
    reason = force.active ? 'thrust' : 'normal'
    rails = allowRails && !force.active
    copy(start.position, state.position)
    copy(start.velocity, state.velocity)
    let gas: Guard | undefined
    const local = rails ? tryLocal(seconds, cutoff) : tryNumeric(seconds, cutoff, force)
    if (!local) tree.sample(epoch)
    field?.check(start, primary.source)
    for (let i = 0; !local && i < guards.length; i++) {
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
      if (g.air && !(withAir && carryAir)) g.inGas = inside(g.left, g.air)
      if (withAir && g.inGas) {
        // Like SOI selection, prefer the smallest sphere then stable ID.
        gas ??= g
        rails = false
        if (allowRails || seconds > 1 / 60) {
          seconds = Math.min(seconds, 1 / 60)
          reason = 'atmosphere'
        }
      } else if (!withAir && allowRails && !force.active && g.air && inside(g.left, g.air, true)) {
        reason = 'atmosphere'
        encounter = g.source.body.id
      } else if (rails && i < rank && g.warning && nearWarning(g)) {
        // Occupancy selects the integrator. Only crossing inward is an event.
        // Keep this entire trial numeric so partial presentation coasts agree.
        rails = false
      }
    }
    if (!local && reason !== 'surface') {
      const owner = dominant()
      if (owner !== primary) encounter = owner.source.body.id
    }
    const profile = field?.propulsion(force) ?? force
    if (!local || rails) numeric.begin(primary.source, profile, time, cutoff, gas?.source)
    let suggested = seconds
    let saved = 0
    while (elapsed < seconds && !encounter) {
      let end = Math.min(seconds, limitStep(suggested, profile, cutoff))
      if (field) {
        if (probes) tree.sample(epoch + elapsed)
        end = field.limit(start, primary.source, elapsed, end, rails, profile.active)
      }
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
      field?.check(next, primary.source)
      readEnd(end)
      const accepted = locate(end)
      if (encounter) {
        trial(accepted, next)
        readEnd(accepted)
      }
      if (gas && elapsed > 0 && elapsed <= seconds / 2 && accepted >= seconds / 2) {
        saved = elapsed
        copy(midpoint.position, start.position)
        copy(midpoint.velocity, start.velocity)
      }
      const old = start
      start = next
      next = old
      for (let i = 0; i < guards.length; i++) {
        const g = guards[i]!
        const swap = g.left
        g.left = g.right
        g.right = swap
        if (g.air) g.inGas = gasSide(g, g.left)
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
    field?.check(start, primary.source)
    if (air) {
      // The last trial owns a clean half step only on a single accepted
      // arc without later extremum probes (events replay their final arc).
      const sample =
        gas && elapsed > 0 && (steps > 1 || (probes && !encounter))
          ? replayMidpoint(state, cutoff, saved)
          : numeric.half
      numeric.publish(air, sample, elapsed / 2)
      if (!encounter && reason === 'atmosphere' && gas) encounter = gas.source.body.id
    }
    const target = local || reason === 'surface' ? primary : dominant()
    if (primary !== target) {
      switchFrame(start, primary.source.frame, target.source.frame, start)
      field?.check(start, target.source)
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
  const guarded: OrbitStepper['advance'] = (
    state,
    id,
    force,
    time,
    seconds,
    allow,
    result,
    air,
  ) => {
    try {
      advance(state, id, force, time, seconds, allow, result, air)
    } catch (error) {
      lastFrame = ''
      if (Number.isFinite(time)) tree.sample(time)
      throw error
    }
  }
  return {
    advance: field ? guarded : advance,
    stats: () => ({
      steps,
      retries,
      probes,
      evaluations: numeric.evaluations(),
      encounter,
      rails,
      disposed,
      ...(field && { weakFieldMinimumM: field.minimum, weakFieldMaxSpeed: field.maxSpeed }),
    }),
    dispose() {
      disposed = true
    },
  }
}
