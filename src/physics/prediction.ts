import type {
  Burn,
  Dynamics,
  Frame,
  GravitySource,
  OrbitStepper,
  PathPoint,
  StarSystem,
  State,
  StepResult,
  Surface,
  Trajectory,
  Vec3,
} from '../core/contracts'
import type { TrialTree } from './compact'
import { createCompactEphemeris, createEphemeris, switchFrame } from './ephemeris'
import { createForecastArc } from './forecastArc'
import { coast, dot, empty, length } from './integration'
import { localCoasts, localPair } from './localCoast'
import { createCompactStepper, createOrbitStepper, createPropagation } from './stepper'

const day = 86400
const maxPoints = 2048
const idle = { active: false, accelerationAt() {} }

function point(state: State, frameId: string, time: number): PathPoint {
  const { position: p, velocity: v } = state
  return {
    time,
    frameId,
    position: { x: p.x, y: p.y, z: p.z },
    velocity: { x: v.x, y: v.y, z: v.z },
  }
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x }
}

function impulse({ position: r, velocity: v }: State, node: Burn) {
  const h = cross(r, v)
  const speed = length(v),
    momentum = length(h)
  if (!(momentum > 32 * Number.EPSILON * length(r) * speed))
    throw new RangeError('Undefined manoeuvre basis')
  const outward = cross(v, h)
  const p = node.prograde / speed
  const n = node.normal / momentum
  const a = node.radial / (speed * momentum)
  v.x += p * v.x + n * h.x + a * outward.x
  v.y += p * v.y + n * h.y + a * outward.y
  v.z += p * v.z + n * h.z + a * outward.z
  if (!Number.isFinite(length(v))) throw new RangeError('Invalid impulse')
}

// One osculating period after the last manoeuvre or patch. Unbound paths
// need time for a flyby and escape, including interplanetary departures.
function duration(state: State, mu: number, stellar: boolean) {
  const radius = length(state.position)
  const inverseAxis = 2 / radius - dot(state.velocity, state.velocity) / mu
  return inverseAxis > (16 * Number.EPSILON) / radius
    ? (2 * Math.PI) / Math.sqrt(mu * inverseAxis ** 3)
    : (stellar ? 365 : 30) * day
}

export function createDynamics(system: StarSystem, surface: Surface): Dynamics {
  return createForecast(system, surface).dynamics
}

interface PredictionRequest {
  step(maxProbes: number): Trajectory | null
  cancel(): void
}

// A suspended iterator owns the input snapshot and partial path. Drop it on
// every terminal transition, even when the UI still holds a stale handle.
class ForecastRequest implements PredictionRequest {
  private work: Generator<string, Trajectory> | null
  private remaining = 0
  phase = 'pending'
  probes = 0
  stepping = false

  constructor(create: (budget: ForecastRequest) => Generator<string, Trajectory>) {
    const work = create(this)
    this.work = work
    // Validate and copy before returning. Each yield precedes one epoch.
    const first = work.next()
    if (first.done) throw new Error('Missing initial epoch')
    this.phase = first.value
  }

  // A run of simple coasts can consume the rest of this slice directly.
  // Count every trial and suspend before the first one outside the budget.
  reserve() {
    if (!this.remaining) return false
    this.remaining--
    this.probes++
    return true
  }

  cancel() {
    if (this.work) {
      this.work = null
      this.phase = 'cancelled'
      this.remaining = 0
    }
  }

  step(maxProbes: number): Trajectory | null {
    if (this.phase === 'cancelled') throw new DOMException('Prediction cancelled', 'AbortError')
    if (!this.work) throw new Error('Prediction already ended')
    if (!Number.isSafeInteger(maxProbes) || maxProbes < 1)
      throw new RangeError('Expected a positive integer probe budget')
    if (this.stepping) throw new Error('Reentrant prediction')
    this.stepping = true
    try {
      this.remaining = maxProbes
      while (this.reserve()) {
        const next = this.work.next()
        if (!this.work) throw new DOMException('Prediction cancelled', 'AbortError')
        if (next.done) {
          this.work = null
          this.phase = 'complete'
          return next.value
        }
        this.phase = next.value
      }
      return null
    } catch (error) {
      if (this.work) {
        this.work = null
        this.phase = 'error'
      }
      throw error
    } finally {
      this.stepping = false
    }
  }
}

// Both entry points replace the previous request and share
// one forecast tree, independent of flight and presentation.
export function createForecast(system: StarSystem, surface: Surface) {
  return forecast(createOrbitStepper(system, surface), createEphemeris(system), surface)
}

export function createCompactForecast(system: StarSystem, surface: Surface) {
  return forecast(createCompactStepper(system, surface), createCompactEphemeris(system), surface)
}

function forecast(flight: OrbitStepper, tree: TrialTree, surface: Surface) {
  const { field } = tree
  const solver = createPropagation(tree, surface, 'prediction')
  const sources = new Map(tree.sources.map((s) => [s.body.id, s]))
  const trial = empty(),
    offset = empty()
  const isolated = field ? null : localCoasts(sources, surface)
  const result: StepResult = { frameId: '', reason: 'normal', seconds: 0, rails: false }
  let predictionEnd = 'idle',
    predictionPoints = 0,
    predictionBurns = 0
  let disposed = false
  let request: ForecastRequest | undefined
  let arc: ReturnType<typeof createForecastArc> | undefined

  function* project(
    incremental: ForecastRequest | null,
    ...[state, frameId, time, targetId, input]: Parameters<Dynamics['predict']>
  ): Generator<string, Trajectory> {
    predictionEnd = 'error'
    predictionPoints = predictionBurns = 0
    let primary = sources.get(frameId)
    if (
      disposed ||
      !primary ||
      !Number.isFinite(time) ||
      !(length(state.position) > 0) ||
      !Number.isFinite(length(state.position) + length(state.velocity))
    )
      throw new RangeError('Invalid prediction state')
    let last = time
    const nodes: Burn[] = []
    for (const node of input) {
      if (
        !node ||
        !(node.time > last) ||
        ![node.time, node.prograde, node.normal, node.radial].every(Number.isFinite)
      )
        throw new RangeError('Expected strictly ordered future manoeuvres')
      last = node.time
      nodes.push({ time: last, prograde: node.prograde, normal: node.normal, radial: node.radial })
    }

    const destination = targetId === null ? undefined : sources.get(targetId)
    const target = destination?.frame
    let ship = empty()
    Object.assign(ship.position, state.position)
    Object.assign(ship.velocity, state.velocity)
    let ahead = empty()
    // Reuse the exact endpoint norms for the next arc and for a target
    // at the origin of the current frame. A patch or impulse refreshes them.
    const norms = { r: length(ship.position), v: length(ship.velocity) }
    const points = [point(ship, frameId, time)]
    const deadline = time + 730 * day
    let horizon = time + duration(ship, primary.body.mu, primary.soi === Infinity)
    let bestTime = time,
      bestDistance = Infinity
    let marker: PathPoint | undefined
    let insertAt = 0
    let local = false
    let track: ReturnType<typeof localPair> | undefined
    let targetDistance = 0,
      targetSpeed = 0
    function range(
      s: State,
      frame: Frame,
      t: number,
      sample: 'point' | 'tracked' | 'probe' | 'minimum' = 'point',
    ) {
      if (!target) return 0
      const relative = frame === target ? s : offset
      if (frame !== target && sample !== 'tracked') {
        if (local || (!field && sample !== 'point')) {
          track ??= localPair(sources, sources.get(frame.id)!, destination!)
          track.range(s, t, offset)
        } else switchFrame(s, frame, target, offset)
      }
      const distance = relative === ship ? norms.r : length(relative.position)
      const speed = relative === ship ? norms.v : length(relative.velocity)
      if (sample === 'point' || sample === 'tracked') {
        targetDistance = distance
        targetSpeed = speed
      }
      if (sample !== 'probe' && distance < bestDistance) {
        bestTime = t
        bestDistance = distance
        marker = sample === 'minimum' ? point(s, frame.id, t) : undefined
        insertAt = points.length
      }
      const radial = dot(relative.position, relative.velocity)
      return Math.abs(radial) <= 64 * Number.EPSILON * distance * speed ? 0 : radial
    }

    yield 'initial'
    let clear = isolated?.(primary, destination)
    local = !!clear && Math.abs(time) <= 1e12
    if (!local) tree.sample(time)
    field?.check(ship, primary)
    let slope = range(ship, primary.frame, time)
    let correctedFrame = false
    let endReason = 'pointLimit'
    // Reserve space for a paired frame change, an impulse and the closest vertex.
    while (points.length <= maxPoints - 4) {
      const limit = Math.min(deadline, Math.max(last, horizon))
      if (time >= limit) {
        endReason = limit === deadline ? 'timeLimit' : 'horizon'
        break
      }
      const node = nodes[predictionBurns]
      const mu = primary.body.mu
      const { r, v } = norms
      // Resolve both angular motion and near-radial infall, even at rest.
      const circularSpeed = Math.sqrt(mu / r)
      const dt = Math.min(day, (0.05 * r) / Math.max(v, circularSpeed))
      let end = Math.min(time + dt, node?.time ?? Infinity, limit)
      if (field && end > time) end = field.limit(ship, primary, time, end, true)
      if (!(end > time)) {
        endReason = 'precision'
        break
      }
      const start = points[points.length - 1]!
      // Even after rounding the 0.05 step must fit inside the primary's
      // 0.35 limit. Only take the shortcut at the exact trial epoch.
      const h = end - time
      local = false
      if (clear && h <= 2 * dt && time + h === end && clear.eligible(r, v, time, h)) {
        if (incremental && !incremental.reserve()) yield 'end'
        local = clear.trial(ship, r, h, ahead, norms, circularSpeed)
        if (local && destination && destination !== primary) {
          track ??= localPair(sources, primary, destination)
          track.range(ahead, end, offset)
          local = clear.distant(r, h, targetDistance, targetSpeed, offset)
        }
      }
      if (local) {
        const previous = ship
        ship = ahead
        ahead = previous
        result.seconds = end - time
        result.frameId = frameId
        result.reason = 'normal'
        result.rails = true
      } else if (incremental) {
        arc ??= createForecastArc(tree, surface)
        yield* arc(ship, primary, time, end - time, result)
      } else solver.advance(ship, frameId, idle, time, end - time, true, result)
      if (!local) {
        norms.r = length(ship.position)
        norms.v = length(ship.velocity)
      }
      const nextTime = result.seconds === end - time ? end : time + result.seconds
      const next: GravitySource = local ? primary : sources.get(result.frameId)!
      field?.check(ship, next)
      const changed = next !== primary
      const right = range(ship, next.frame, nextTime, local ? 'tracked' : 'point')
      // Refine a minimum on the old conic against a moving target. Both
      // position and velocity are continuous across an SOI transition.
      if (slope < 0 && right > 0 && nextTime > time) {
        let lo = 0,
          hi = result.seconds
        for (let i = 0; i < 48; i++) {
          const mid = (lo + hi) / 2
          if (time + mid === time + lo || time + mid === time + hi) break
          yield 'closest'
          coast(start, mu, mid, trial)
          if (field) tree.sample(time + mid)
          if (range(trial, primary.frame, time + mid, 'probe') < 0) lo = mid
          else hi = mid
        }
        const t = time + (lo + hi) / 2
        if (t > time && t < nextTime) {
          yield 'minimum'
          coast(start, mu, t - time, trial)
          if (field) tree.sample(t)
          field?.check(trial, primary)
          range(trial, primary.frame, t, 'minimum')
        }
        if (field) {
          yield 'restore'
          tree.sample(nextTime)
        }
      }
      if (changed && nextTime > time) {
        switchFrame(ship, next.frame, primary.frame, trial)
        points.push(point(trial, frameId, nextTime))
      }
      if (nextTime > time || changed) points.push(point(ship, result.frameId, nextTime))
      if (result.reason === 'surface') {
        endReason = 'surface'
        break
      }
      if (nextTime === time && (!changed || correctedFrame)) {
        endReason = 'precision'
        break
      }
      correctedFrame = nextTime === time
      if (changed) {
        track = undefined
        clear = isolated?.(next, destination)
      }
      primary = next
      frameId = result.frameId
      time = nextTime
      slope = right
      if (node?.time === time) {
        impulse(ship, node)
        norms.v = length(ship.velocity)
        field?.check(ship, primary)
        predictionBurns++
        points.push(point(ship, frameId, time))
        slope = range(ship, primary.frame, time)
      }
      if (changed || node?.time === time)
        horizon = time + duration(ship, primary.body.mu, primary.soi === Infinity)
    }
    if (marker) points.splice(insertAt, 0, marker)
    predictionEnd = endReason
    predictionPoints = points.length
    return { points, closest: target ? { time: bestTime, distance: bestDistance } : null }
  }
  // A surface callback must never enter the shared search scratch recursively.
  let synchronous = false
  function replace() {
    if (synchronous || request?.stepping) throw new Error('Reentrant prediction')
    request?.cancel()
    request = undefined
  }
  function beginPrediction(...args: Parameters<Dynamics['predict']>): PredictionRequest {
    replace()
    request = new ForecastRequest((budget) => project(budget, ...args))
    return request
  }
  const dynamics: Dynamics = {
    ...flight,
    predict(...args) {
      replace()
      synchronous = true
      try {
        const work = project(null, ...args)
        for (;;) {
          const next = work.next()
          if (next.done) return next.value
        }
      } finally {
        synchronous = false
      }
    },
    stats: () => ({
      ...flight.stats(),
      predictionEnd: request && request.phase !== 'complete' ? request.phase : predictionEnd,
      predictionPoints,
      predictionBurns,
      predictionProbes: request?.probes ?? 0,
    }),
    dispose() {
      disposed = true
      request?.cancel()
      solver.dispose()
      flight.dispose()
    },
  }
  return { dynamics, beginPrediction }
}
