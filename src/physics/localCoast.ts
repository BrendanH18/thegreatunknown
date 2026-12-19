import type { Body, Frame, GravitySource, State, Surface } from '../core/contracts'
import { fixedOrbit, propagate } from './conics'
import { switchFrame } from './ephemeris'
import { coast, empty, length } from './integration'

type Sources = ReadonlyMap<string, GravitySource>

// The two orbital paths up to, but excluding, their common ancestor.
function paths(sources: Sources, from: Frame, to: Frame) {
  const path = (frame: Frame) => {
    const steps: Body[] = []
    for (let f = frame; f.parent; f = f.parent) steps.push(sources.get(f.id)!.body)
    return steps
  }
  const a = path(from)
  const b = path(to)
  while (a.length && b.length && a.at(-1) === b.at(-1)) {
    a.pop()
    b.pop()
  }
  return [a, b] as const
}

// A lower bound for the separation of two centres at *every* epoch.
// Take one vector at periapsis and subtract the maximum length of all
// the others. A negative bound simply rules out this optimisation.
function motion(sources: Sources, from: Frame, to: Frame) {
  const [a, b] = paths(sources, from, to)
  let total = 0
  let longest = 0
  let speed = 0
  for (const body of [...a, ...b]) {
    const { periapsis: q, eccentricity: e } = body.orbit!
    const far = (q * (1 + e)) / (1 - e)
    const mu = body.mu + sources.get(body.parentId!)!.body.mu
    speed += Math.sqrt((mu * (1 + e)) / q)
    total += far
    longest = Math.max(longest, q + far)
  }
  // Inflate the subtracted distances well beyond roundoff.
  return { separation: longest - total * 1.000001, speed: 1.000001 * speed }
}

type Terrain = Surface & { reliefBound?(body: Body): number }

// Match the ordinary arc's curvature bound, including shared ancestors.
function acceleration(sources: Sources, body: Body) {
  let a = 0
  for (let b = body; b.orbit;) {
    const { periapsis: q, eccentricity: e, epoch } = b.orbit
    const parent = sources.get(b.parentId!)!.body
    const mu = b.mu + parent.mu
    // Use the full solver outside ordinary planetary scales.
    if (e > 0.5 || Math.abs(epoch) > 1e12 || q < 1 || q > 1e20 || mu < 1 || mu > 1e32)
      return Infinity
    a += mu / (q * q)
    b = parent
  }
  return a
}

// Only the chart and rail coasts have no third-body forces. Numerical
// flight still evaluates every source, even in a very low orbit.
export function localCoasts(sources: Sources, surface: Terrain) {
  const cache = new Map<GravitySource, Map<GravitySource, ReturnType<typeof localCoast>>>()
  return (primary: GravitySource, target: GravitySource = primary) => {
    let targets = cache.get(primary)
    if (!targets) {
      targets = new Map()
      cache.set(primary, targets)
    }
    let clear = targets.get(target)
    if (clear === undefined) {
      clear = localCoast(sources, primary, surface, target)
      targets.set(target, clear)
    }
    return clear
  }
}

function localCoast(
  sources: Sources,
  primary: GravitySource,
  surface: Terrain,
  target: GravitySource,
) {
  if (!surface.reliefBound) return null
  const { body, soi } = primary
  const relief = surface.reliefBound(body)
  if (!(relief >= 0)) return null
  let margin = Infinity
  let rate = 0
  let curvature = 0
  let otherGravity = 0
  let targetGuard = 0
  let targetAcceleration = 0
  const base = acceleration(sources, body)
  if (!Number.isFinite(base)) return null
  for (const source of sources.values()) {
    if (source === primary) continue
    const a = base + acceleration(sources, source.body)
    if (!Number.isFinite(a)) return null
    const height = surface.reliefBound(source.body)
    if (!(height >= 0)) return null
    const top = source.body.radius + (source.body.atmosphere?.top ?? 0)
    const guard = Math.max(
      2 * (source.body.radius + height),
      1.25 * top,
      source.soi <= soi ? 1.25 * source.soi : 0,
    )
    const { separation, speed } = motion(sources, primary.frame, source.frame)
    if (source === target) {
      // The chart measures its moving target at both ends anyway.
      // Keep a full second of margin for the same clock uncertainty.
      targetGuard = guard + speed
      targetAcceleration = a
      continue
    }
    // Split the unused separation equally between a local orbital
    // radius and the three margins protecting the other centre. This
    // leaves room to orbit Mars even with Phobos nearby.
    const distance = (separation - guard) / 6
    if (!(distance > 0)) return null
    margin = Math.min(margin, distance)
    rate = Math.max(rate, speed / distance)
    curvature = Math.max(curvature, a / distance)
    otherGravity += source.body.mu / distance ** 2
  }
  // Stay above both the terrain and the 2% near-surface step limit.
  const floor = 1.03 * body.radius + Math.max(2 * relief, body.atmosphere?.top ?? 0)
  const ceiling = Math.min(3 * margin, 0.99 * soi)
  if (!(floor < ceiling)) return null
  const spinLimit = 0.1 / Math.abs(body.spinRate)

  // With r < 3 * margin every untracked guard lies at least 3 of its own
  // margins away. Rate and curvature bound the motion per such margin.
  // The bounds below put the full step strictly inside both terms of
  // the 0.35 travel/curvature limit for other bodies. The caller applies
  // the primary's limit. Pad the reach by a full second for the clock
  // uncertainty (under 1 ms at 1e12 s) and check both ends for reversals.
  return {
    // A short numerical trial need not inspect every boundary when its
    // entire requested step fits the usual curvature and speed caps.
    // All other centres are at least three of their own margins away.
    // Bounding their direct gravity at one margin also covers roundoff.
    numericLimit(r: number, v: number, h: number, thrust: number) {
      const a = body.mu / (r * r) + otherGravity + thrust
      return (
        target === primary &&
        h * v < 0.3 * r &&
        h * h * a < 0.1 * r &&
        h * h * (a / margin + curvature) < 1 / 3
      )
    },
    // The full numerical sweep uses the larger endpoint speed for
    // testing possible range reversals, including terrain and gas.
    numericEnd(r: number, v: number, h: number, out: State) {
      const end = length(out.position)
      const speed = Math.max(v, length(out.velocity))
      return (
        end > floor &&
        end < ceiling &&
        h * speed < Math.min(r - floor, ceiling - r) &&
        (h + 1) * (speed / margin + rate) < 1
      )
    },
    eligible(r: number, v: number, time: number, h: number) {
      return (
        r > floor &&
        r < ceiling &&
        Math.abs(time) <= 1e12 &&
        (r >= 2 * body.radius || h <= spinLimit) &&
        h * h * (body.mu / (r * r) / margin + curvature) < 1 / 3 &&
        (h + 1) * (v / margin + rate) < 1
      )
    },
    trial(
      ship: State,
      r: number,
      h: number,
      out: State,
      next?: { r: number; v: number },
      circularSpeed?: number,
    ) {
      // Use the identical conic and its radial reach for the primary.
      const reach = coast(ship, body.mu, h, out, r, circularSpeed)
      const end = length(out.position)
      const v = length(out.velocity)
      if (next) {
        next.r = end
        next.v = v
      }
      return (
        reach < Math.min(r - floor, ceiling - r) &&
        end > floor &&
        end < ceiling &&
        (h + 1) * (v / margin + rate) < 1
      )
    },
    // Retain the full search when this arc could encounter the target,
    // even if a reversal would leave both endpoints outside its SOI.
    distant(r: number, h: number, d: number, v: number, end: State) {
      const reach = h * Math.max(v, length(end.velocity))
      const guard = targetGuard + 1e-10 * r
      return (
        d > guard + reach &&
        length(end.position) > guard &&
        reach < 0.34 * d &&
        h * h * (body.mu / (r * r) + targetAcceleration) < 0.12 * d
      )
    },
  }
}

// A local forecast still measures the actual moving target. Sample only
// the relative path on private frames and keep the same compensated sum.
export function localPair(sources: Sources, from: GravitySource, target: GravitySource) {
  const tracks: ((time: number) => void)[] = []
  const anchor: Frame = { ...empty(), id: 'origin', parent: null }
  function track(path: Body[]) {
    let parent = anchor
    for (let i = path.length - 1; i >= 0; i--) {
      const body = path[i]!
      const mu = sources.get(body.parentId!)!.body.mu + body.mu
      const orbit = fixedOrbit(body.orbit!, mu)
      const node: Frame = { ...empty(), id: body.id, parent }
      tracks.push((time) => propagate(orbit, mu, time, node))
      parent = node
    }
    return parent
  }
  const [left, right] = paths(sources, from.frame, target.frame)
  const a = { ...from, frame: track(left) }
  const b = { ...target, frame: track(right) }
  let stamp = NaN
  function sample(time: number) {
    if (Object.is(stamp, time)) return
    stamp = NaN
    for (let i = 0; i < tracks.length; i++) tracks[i]!(time)
    stamp = time
  }
  return {
    from: a,
    to: b,
    sample,
    range(state: State, time: number, out: State) {
      sample(time)
      switchFrame(state, a.frame, b.frame, out)
    },
  }
}
