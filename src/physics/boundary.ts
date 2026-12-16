import { bodyRotation } from '../core'
import type {
  Borrowed,
  Quaternion,
  Ship,
  StarSystem,
  State,
  Surface,
  Vec3,
} from '../core/contracts'
import { createEphemeris, switchFrame } from './ephemeris'
import { dot, empty, length } from './integration'

type Pose = Borrowed<Pick<Ship, keyof State | 'frameId' | 'attitude' | 'angularVelocity'>>

interface Arc {
  // Certified upper bound on each pad centre's acceleration magnitude in
  // rotating target axes, including frame transport and ship rotation.
  padAcceleration: number
  // Pure dense output of one trial, in parallel inertial axes. Never commit.
  sample(elapsed: number): Pose | null
}

type Outcome = 'clear' | 'enter' | 'release' | 'hold' | 'incomplete'
const maxProbes = 256
const maxDepth = 48
const timeTolerance = 1e-5
const enter = 30
const release = 40

// C704's proxies fit within 11 m of the centre, pad arms within 9 m.
// Within 20 m of a pad centre the radial gap has gradient norm at most
// hypot(1, rise / (radius - 20)). Subtract the pad radius already counted.
function envelope(radius: number, rise: number) {
  return radius > 20 ? 20 * Math.hypot(1, rise / (radius - 20)) - 0.25 : Infinity
}

function reading() {
  return {
    time: 0,
    altitude: 0,
    centreClearance: 0,
    padClearance: 0,
    radius: 0,
    radial: 0,
    tangent: 0,
    separating: 0,
    error: 0,
  }
}
type Reading = ReturnType<typeof reading>

function rotate(q: Quaternion, sign: number, v: Vec3, out: Vec3) {
  const { x, y, z, w } = q
  const i = 2 * (y * v.z - z * v.y)
  const j = 2 * (z * v.x - x * v.z)
  const k = 2 * (x * v.y - y * v.x)
  out.x = v.x + sign * w * i + y * k - z * j
  out.y = v.y + sign * w * j + z * i - x * k
  out.z = v.z + sign * w * k + x * j - y * i
}

function cross(a: Vec3, b: Vec3, out: Vec3) {
  out.x = a.y * b.z - a.z * b.y
  out.y = a.z * b.x - a.x * b.z
  out.z = a.x * b.y - a.y * b.x
}

/** Private, one target per search. Never filter terrain by orbital dominance.
 * rise is a certified Lipschitz constant in metres per great-circle radian.
 * Point heights alone cannot exclude unsampled relief. Results are borrowed. */
export function createBoundary(system: StarSystem, id: string, surface: Surface, rise?: number) {
  const tree = createEphemeris(system)
  const source = tree.sources.find((s) => s.body.id === id)
  if (!source) throw new RangeError('Unknown boundary target')
  const { body, frame } = source
  const slope = rise ?? NaN
  const relative = empty()
  const { position: point, velocity } = empty()
  const { position: arm, velocity: spin } = empty()
  const { position: direction, velocity: transport } = empty()
  const axes = { x: 0, y: 0, z: 0, w: 1 }
  const pad = { x: 0, y: 0, z: 7.75 }
  const first = reading(),
    last = reading(),
    witness = reading()
  const stack = Array.from({ length: maxDepth }, reading)
  const result = {
    outcome: 'incomplete' as Outcome,
    reason: '',
    seconds: 0,
    bracketSeconds: 0,
    altitude: NaN,
    centreClearance: NaN,
    padClearance: NaN,
    probes: 0,
  }
  type Result = Readonly<typeof result>

  function finish(outcome: Outcome, at?: Reading, width = 0): Result {
    result.outcome = outcome
    if (outcome !== 'incomplete') result.reason = ''
    result.seconds = at?.time ?? 0
    result.bracketSeconds = width
    result.altitude = at?.altitude ?? NaN
    result.centreClearance = at?.centreClearance ?? NaN
    result.padClearance = at?.padClearance ?? NaN
    return result
  }

  function fail(reason: string) {
    result.reason = reason
    return finish('incomplete')
  }

  function gap(p: Vec3, r: number) {
    rotate(axes, -1, p, direction)
    const n = length(direction)
    direction.x /= n
    direction.y /= n
    direction.z /= n
    const ground = body.radius + surface.height(body, direction)
    return ground > 0 ? r - ground : NaN
  }

  function read(pose: Pose | null, epoch: number, t: number, out: Reading) {
    result.probes++
    if (!pose || !Number.isFinite(epoch + t)) return false
    const q = pose.attitude
    if (!(Math.abs(Math.hypot(q.x, q.y, q.z, q.w) - 1) < 1e-12)) return false
    tree.sample(epoch + t)
    switchFrame(pose, tree.frame(pose.frameId), frame, relative)
    bodyRotation(body, epoch + t, axes)
    const { position: p, velocity: v } = relative
    const r = length(p)
    if (!(r > 10)) return false
    out.time = t
    out.altitude = r - body.radius
    out.centreClearance = gap(p, r)
    out.padClearance = out.radius = out.radial = out.separating = Infinity
    out.tangent = 0
    // Reserve roundoff for frame cancellation, epoch quantization and spin.
    const frameSpeed = Math.hypot(
      v.x - pose.velocity.x,
      v.y - pose.velocity.y,
      v.z - pose.velocity.z,
    )
    out.error =
      32 *
      Number.EPSILON *
      ((length(pose.position) + r + Math.abs(epoch + t) * frameSpeed) * (1 + slope / (r - 9)) +
        slope * (1 + Math.abs(body.primeMeridian) + Math.abs(body.spinRate * (epoch + t))))
    rotate(q, 1, pose.angularVelocity, spin)
    for (let i = 0; i < 4; i++) {
      pad.x = i & 1 ? 3 : -3
      pad.y = i & 2 ? 3 : -3
      rotate(q, 1, pad, arm)
      point.x = p.x + arm.x
      point.y = p.y + arm.y
      point.z = p.z + arm.z
      cross(spin, arm, velocity)
      cross(body.pole, point, transport)
      velocity.x += v.x - body.spinRate * transport.x
      velocity.y += v.y - body.spinRate * transport.y
      velocity.z += v.z - body.spinRate * transport.z
      const d = length(point)
      const radial = dot(point, velocity) / d
      cross(point, velocity, transport)
      const tangent = length(transport) / d
      out.padClearance = Math.min(out.padClearance, gap(point, d) - 0.25)
      out.radius = Math.min(out.radius, d)
      out.radial = Math.min(out.radial, radial)
      out.tangent = Math.max(out.tangent, tangent)
      out.separating = Math.min(out.separating, radial - (slope * tangent) / d)
    }
    return Number.isFinite(out.centreClearance + out.padClearance + out.separating + out.error)
  }

  function search(
    arc: Arc,
    epoch: number,
    a: Reading,
    b: Reading,
    depth: number,
    budget: number,
  ): Result | null {
    const h = b.time - a.time
    const bend = 0.5 * arc.padAcceleration * h * h
    // Project each pad onto its initial radial axis. The minimum of the
    // concave lower parabola occurs at an endpoint. Transverse displacement
    // divided by positive projection bounds angular excursion (atan x <= x).
    const drop = Math.max(0, bend - a.radial * h)
    const floor = a.radius - drop
    const relief = (slope * (a.tangent * h + bend)) / floor
    if (
      floor > 20 &&
      a.padClearance - drop - relief - a.error > Math.max(enter, envelope(floor, slope)) &&
      b.padClearance - b.error > enter
    )
      return null
    if (a.padClearance - a.error <= envelope(a.radius, slope)) return fail('envelope')
    // Only accept the outside endpoint. Earlier intervals have all been
    // certified, even when a subsequent crossing has a much deeper minimum.
    if (h <= timeTolerance && a.padClearance - enter <= 1e-4) {
      if (b.padClearance <= enter) return finish('enter', a, h)
      // At a shallow graze, rounding may prevent certifying a tiny prefix
      // just before a crossing. Seek a witness, never advance over the gap.
      const end = Math.min(last.time, a.time + timeTolerance)
      if (end > b.time && b.padClearance - enter <= 2 * b.error) {
        if (result.probes >= budget) return fail('budget')
        if (!read(arc.sample(end), epoch, end, witness)) return fail('sample')
        if (witness.padClearance <= enter) return finish('enter', a, end - a.time)
      }
    }
    const mid = a.time + h / 2
    if (depth === maxDepth || mid === a.time || mid === b.time) return fail('refinement')
    if (result.probes >= budget) return fail('budget')
    const m = stack[depth]!
    if (!read(arc.sample(mid), epoch, mid, m)) return fail('sample')
    return (
      search(arc, epoch, a, m, depth + 1, budget) ?? search(arc, epoch, m, b, depth + 1, budget)
    )
  }

  function sweep(arc: Arc, epoch: number, seconds: number, budget = maxProbes): Result {
    result.probes = 0
    // A throwing provider must not leave an old acceptance in borrowed stats.
    fail('sample')
    if (!(
      Number.isInteger(budget) &&
      budget >= 2 &&
      budget <= maxProbes &&
      slope >= 0 &&
      Number.isFinite(slope) &&
      seconds > 0 &&
      arc.padAcceleration >= 0 &&
      Number.isFinite(Math.abs(epoch) + seconds + arc.padAcceleration)
    ))
      return fail('bounds')
    if (!read(arc.sample(0), epoch, 0, first)) return fail('sample')
    // Missed boundary or already local. Do not reconstruct a past impact.
    if (first.padClearance <= enter) return finish('hold', first)
    if (first.padClearance - first.error <= enter) return fail('precision')
    if (!read(arc.sample(seconds), epoch, seconds, last)) return fail('sample')
    return search(arc, epoch, first, last, 0, budget) ?? finish('clear', last)
  }

  // Evaluate only at an accepted local epoch. No contact step or time debit.
  function departure(pose: Pose, epoch: number): Result {
    result.probes = 0
    fail('sample')
    if (!(slope >= 0 && Number.isFinite(slope))) return fail('bounds')
    if (!read(pose, epoch, 0, first)) return fail('sample')
    return finish(
      first.padClearance - first.error > Math.max(release, envelope(first.radius, slope)) &&
        first.separating > 1e-9
        ? 'release'
        : 'hold',
      first,
    )
  }

  return { sweep, departure, stats: (): Result => result }
}
