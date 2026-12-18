import type { Burn, PathPoint, PlanningDisplay, Vec3 } from '../core/contracts'

export type Leg = { first: number; last: number; id: string }

export function norm(v: Vec3) {
  return Math.hypot(v.x, v.y, v.z)
}

export function cross(a: Vec3, b: Vec3) {
  return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x }
}

// Keep both sides of the patch. An equal-time pair within the new frame
// is an impulse, even when it shares the SOI crossing's epoch.
export function inspect(points: readonly PathPoint[], nodes: readonly Burn[]) {
  const legs: Leg[] = []
  let burns = 0
  let safe = true
  for (let i = 0; i < points.length; i++) {
    const { time, frameId, position, velocity } = points[i]!
    const prior = points[i - 1]
    const radius = norm(position)
    const speed = norm(velocity)
    if (
      !Number.isFinite(time) ||
      !Number.isFinite(radius + speed) ||
      !radius ||
      (prior && time < prior.time)
    )
      return null
    if (frameId !== prior?.frameId) {
      if (prior && prior.time !== time) return null
      legs.push({ first: i, last: i, id: frameId })
    } else {
      legs.at(-1)!.last = i
      if (time === prior.time && nodes[burns++]?.time !== time) safe = false
    }
    // Same angular momentum tolerance as W4. Never infer a burn direction
    // from a purely radial track, even if the projection looks regular.
    if (!(norm(cross(position, velocity)) > 32 * Number.EPSILON * radius * speed)) safe = false
  }
  const end = points.at(-1)?.time
  if (end === undefined || end <= points[0]!.time) return null
  return { legs, end, safe: safe && burns === nodes.length }
}

export function edit(nodes: readonly Burn[], index: number, replacement?: Burn) {
  const result = nodes.filter((_, i) => i !== index).map((n) => ({ ...n }))
  if (replacement) result.push(replacement)
  return result.sort((a, b) => a.time - b.time)
}

export function cost(nodes: readonly Burn[]) {
  return nodes.reduce((sum, n) => sum + Math.hypot(n.prograde, n.normal, n.radial), 0)
}

export function problem(nodes: readonly Burn[], now: number, end: number, budget: number) {
  if (nodes.length > 1024) return 'Limit the plan to 1,024 burns.'
  for (const n of nodes) {
    if (!(n.time > now && n.time <= end && Number.isFinite(n.time)))
      return 'Choose distinct future times.'
    if (!(Math.hypot(n.prograde, n.normal, n.radial) > 0)) return 'Enter a nonzero impulse.'
    now = n.time
  }
  if (nodes.length && !(Number.isFinite(budget) && cost(nodes) <= budget))
    return 'Plan exceeds available Δv.'
  return ''
}

const states = {
  idle: 'No forecast',
  computing: 'Computing path…',
  ready: 'Forecast ready',
  truncated: 'Partial path',
  error: 'Forecast failed',
}

export function assess(
  planner: PlanningDisplay | undefined,
  points: readonly PathPoint[],
  nodes: readonly Burn[],
  now: number,
  primary: string,
) {
  const published = planner?.state === 'ready' || planner?.state === 'truncated'
  const current = points[0]?.time === now && points[0].frameId === primary
  const forecast = published && current ? inspect(points, nodes) : null
  const status = planner ? states[planner.state] : 'Planner unavailable'
  const coverage = nodes.length
    ? `${published ? planner.impulses : 0} of ${nodes.length} burns covered`
    : ''
  let issue = ''
  if (published && !forecast) issue = 'Missing or outdated path'
  else if (planner?.state === 'ready' && (!forecast?.safe || planner.impulses !== nodes.length))
    issue = 'Incomplete or singular path'
  else if (forecast && nodes.length) {
    // inspect verifies ordered same-frame impulse pairs. The first pair
    // must also precede any change of primary, even at a shared epoch.
    const last = forecast.legs[0]!.last
    if (last < points.length - 1 && points[last]!.time <= nodes[0]!.time)
      issue = 'Primary changes before ignition'
  }
  return {
    forecast,
    summary: [issue || status, coverage, planner?.reason].filter(Boolean).join(' · '),
    ready: planner?.state === 'ready' && !planner.guidance && !issue,
  }
}

/** The flight computer only ever shows one burn of its own, the next. */
export function burnName(index: number, automatic: boolean) {
  return automatic && !index ? 'Autopilot burn' : 'Burn ' + (index + 1)
}

export function delay(seconds: number) {
  const t = Math.round(seconds)
  if (!Number.isFinite(t)) return '—'
  if (t < 0) return 'Past'
  if (t < 60) return '+' + t + ' s'
  const pad = (n: number) => String(n % 60).padStart(2, '0')
  return '+' + Math.floor(t / 3600) + ':' + pad(Math.floor(t / 60)) + ':' + pad(t)
}
