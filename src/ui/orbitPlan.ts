import { keepsReserve } from '../core/burns'
import type { Body, Burn, GravitySource, PathPoint, PlanningDisplay, Vec3 } from '../core/contracts'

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

export function problem(
  nodes: readonly Burn[],
  now: number,
  end: number,
  deltaV: number,
  reserve = 0,
) {
  if (nodes.length > 1024) return 'Limit the plan to 1,024 burns.'
  for (const n of nodes) {
    if (!(n.time > now && n.time <= end && Number.isFinite(n.time)))
      return 'Choose distinct future times.'
    if (!(Math.hypot(n.prograde, n.normal, n.radial) > 0)) return 'Enter a nonzero impulse.'
    now = n.time
  }
  if (nodes.length && !(Number.isFinite(deltaV) && cost(nodes) <= deltaV - reserve))
    return 'Plan exceeds available Δv' + (reserve ? keepsReserve(reserve) : '')
  return ''
}

const states = {
  idle: 'No forecast',
  computing: 'Computing path…',
  ready: 'Forecast ready',
  truncated: 'Partial path',
  error: 'Forecast failed',
}

// The predictor and the lessons share these codes. Pilots read words.
const ends: Record<string, string> = {
  horizon: '',
  surface: 'Path reaches the ground',
  pointLimit: 'Forecast limit reached',
  timeLimit: 'Forecast limit reached',
  precision: 'Forecast cannot continue',
}
const limits = new Set(['pointLimit', 'timeLimit'])

function describeEnd(reason = '', warned = false) {
  const [code, ...rest] = reason.split(' · ')
  return [warned && code === 'surface' ? '' : (ends[code!] ?? code), ...rest]
    .filter(Boolean)
    .join(' · ')
}

/** A path may meet the ground on purpose, so this never holds up a burn. */
export function pathDanger(
  planner: PlanningDisplay | undefined,
  points: readonly PathPoint[],
  sources: readonly GravitySource[],
) {
  if (planner?.state !== 'ready' && planner?.state !== 'truncated') return ''
  const at = (id: string) => sources.find((s) => s.body.id === id)?.body
  const end = points.at(-1)
  if (end && planner.reason.split(' · ')[0] === 'surface')
    return 'Impact risk · Path reaches the ground on ' + (at(end.frameId)?.name ?? end.frameId)
  let id = ''
  let body: Body | undefined
  for (const { frameId, position } of points) {
    if (frameId !== id) body = at((id = frameId))
    if (body?.atmosphere && norm(position) < body.radius + body.atmosphere.top)
      return `Air entry risk · Path enters air on ${body.name} · Drag not shown`
  }
  return ''
}

/** Why a burn of an accepted plan is missing from the forecast. */
export function uncovered(planner: PlanningDisplay | undefined, count: number) {
  if (planner?.state !== 'truncated' || planner.impulses >= count) return ''
  const next = 'burn ' + (planner.impulses + 1)
  return planner.reason === 'surface'
    ? 'Path reaches the ground before ' + next
    : 'Forecast ends before ' + next
}

export function assess(
  planner: PlanningDisplay | undefined,
  points: readonly PathPoint[],
  nodes: readonly Burn[],
  now: number,
  primary: string,
  /** Shown in place of “Forecast ready”. */
  danger = '',
) {
  const published = planner?.state === 'ready' || planner?.state === 'truncated'
  const current = points[0]?.time === now && points[0].frameId === primary
  const forecast = published && current ? inspect(points, nodes) : null
  const ready = planner?.state === 'ready'
  const status = (ready && danger) || (planner ? states[planner.state] : 'Planner unavailable')
  // A burn beyond the forecast need not hold up the ones before it.
  const covered = nodes.slice(0, planner?.impulses)
  const limited = planner?.state === 'truncated' && limits.has(planner.reason)
  const partial = limited && covered.length > 0 && !!current && !!inspect(points, covered)?.safe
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
    summary: [issue || status, coverage, describeEnd(planner?.reason, !!danger)]
      .filter(Boolean)
      .join(' · '),
    ready: (planner?.state === 'ready' || partial) && !planner?.guidance && !issue,
  }
}

/** The flight computer only ever shows one burn of its own, the next. */
export function burnName(index: number, automatic: boolean) {
  return automatic && !index ? 'Autopilot burn' : 'Burn ' + (index + 1)
}

const century = 100 * 365.25 * 86400

export function delay(seconds: number) {
  const t = Math.round(seconds)
  if (!Number.isFinite(t)) return '—'
  if (t < 0) return 'Past'
  if (t < 60) return '+' + t + ' s'
  if (t > century) return 'over 100 years'
  const pad = (n: number) => String(n % 60).padStart(2, '0')
  const clock = ':' + pad(Math.floor(t / 60)) + ':' + pad(t)
  // Beyond 100 hours, count the days.
  if (t < 360_000) return '+' + Math.floor(t / 3600) + clock
  const hours = Math.floor(t / 3600) % 24
  return '+' + Math.floor(t / 86400) + ' d ' + String(hours).padStart(2, '0') + clock
}
