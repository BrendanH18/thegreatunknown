import type {
  Body,
  FieldSample,
  Mission,
  MissionKind,
  MissionLedger,
  MissionOrder,
  MissionProof,
  MissionReport,
  OrbitReading,
  PortId,
} from './contracts'
import { approachDriftLimit } from './landing'

export const reportLimit = 1024
export const baselineDegrees = 45
// Approach coasts before braking. On the way down, sideways speed
// can rise past the controller's limit even after a successful start.
export const surveyApproachDrift = approachDriftLimit - 5
// The mission strip, landing deck and impact warning share the same
// next action. A collision warning takes the strip's place in flight.
const coastDown = 'Cut · Coast to 4.5 km'
export const bearingSteps = {
  check: 'Check your path in Orbit',
  climb: 'Climb above the mean surface',
  escape: 'Leaving this moon · Check Orbit',
  plan: 'Maps → Orbit → Survey course',
  review: 'Orbit → Review planned burn',
  brake: 'Brake the climb · Check Up',
  prepare: 'Check path · Prepare to land',
  slow: 'Landing controls → Zero rates',
  zero: 'Rate → Zero rates',
  slowing: `Drift goal ≤${surveyApproachDrift} m/s`,
  coastDown,
  coastFromFlight: 'Landing controls → Cut and coast',
  target: 'Target this world to scan',
  scan: 'Scan at 1× for a new reading',
  coastFree: 'Cut · Keep orbit',
  land: 'Landing controls → Auto → Approach',
  approach: 'Auto → Approach',
  approaching: 'Approach in progress',
} as const
/** The end of a climb that needs more than one tank. The flight view keeps
 * these next to an impact warning. */
export const climbSteps = {
  refuel: 'Service → Refuel',
  ascend: 'Auto → To orbit',
  sideways: 'Orbit · Burn sideways at Ap',
} as const
export const transectDegrees = 0.25

export interface MissionPlan {
  readonly title: string
  readonly reward: number
  readonly requires: number
  readonly steps: readonly MissionProof['type'][]
}

/** Versioned rules for v7. Rewards are derived from filed work, never a mutable balance. */
export const missionPlans: Readonly<Record<MissionKind, MissionPlan>> = {
  survey: { title: 'First light', reward: 2, requires: 0, steps: ['discover', 'dust'] },
  shakedown: { title: 'Sea trials', reward: 2, requires: 0, steps: ['dock', 'depart'] },
  baseline: { title: 'Two bearings', reward: 3, requires: 0, steps: ['reading', 'reading'] },
  field: { title: 'Ground truth', reward: 4, requires: 0, steps: ['sample', 'sample', 'orbit'] },
  return: { title: 'Return signal', reward: 3, requires: 0, steps: ['reading'] },
  delivery: { title: 'Special delivery', reward: 5, requires: 2, steps: ['sample', 'dock'] },
  transect: { title: 'Second camp', reward: 5, requires: 2, steps: ['sample', 'orbit'] },
  circuit: { title: 'Station to station', reward: 6, requires: 2, steps: ['dock', 'dock'] },
  voyage: {
    title: 'The long way home',
    reward: 8,
    requires: 5,
    steps: ['discover', 'dust', 'reading'],
  },
}

export const missionKinds = Object.keys(missionPlans) as MissionKind[]
export const nextPort: Readonly<Record<PortId, PortId>> = {
  earth: 'moon',
  moon: 'earth',
  mars: 'earth',
  jupiter: 'saturn',
  saturn: 'jupiter',
}

/** Percentage bonuses multiply the equipped ship's existing figures. */
export const ranks = [
  { name: 'Cadet', merit: 0, scanner: 0, drive: 0 },
  { name: 'Surveyor', merit: 2, scanner: 15, drive: 0 },
  { name: 'Navigator', merit: 5, scanner: 15, drive: 10 },
  { name: 'Pathfinder', merit: 10, scanner: 30, drive: 10 },
  { name: 'Expedition lead', merit: 18, scanner: 30, drive: 20 },
  { name: 'Fellow', merit: 30, scanner: 50, drive: 20 },
] as const

export function rankFor(merit = 0) {
  for (let i = ranks.length - 1; i > 0; i--) if (merit >= ranks[i]!.merit) return ranks[i]!
  return ranks[0]
}

export function emptyMissions(): MissionLedger {
  return { active: null, reports: [] }
}

export function meritOf(reports: readonly MissionReport[]) {
  let earned = 0
  for (const report of reports) earned += missionPlans[report.kind].reward
  return earned
}

export function missionDone(assignment: Mission) {
  return assignment.proofs.length === missionPlans[assignment.kind].steps.length
}

export function sameMission(a: MissionOrder, b: MissionOrder) {
  return a.kind === b.kind && a.bodyId === b.bodyId && a.systemId === b.systemId
}

export function surveyWorld(body: Pick<Body, 'kind'>) {
  return (
    body.kind === 'gas' ||
    body.kind === 'rocky' ||
    body.kind === 'desert' ||
    body.kind === 'volcanic' ||
    body.kind === 'ice' ||
    body.kind === 'ocean' ||
    body.kind === 'lava'
  )
}

export function fieldWorld(body: Body) {
  // The SOI of Phobos ends below the pads. Avoid promising a climb on
  // worlds where even nearly empty tanks leave no useful thrust margin.
  return (
    surveyWorld(body) &&
    body.kind !== 'gas' &&
    body.kind !== 'lava' &&
    body.id !== 'phobos' &&
    body.radius >= 1 &&
    body.radius <= 1e8 &&
    body.mu / (body.radius * body.radius) < 30
  )
}

const degrees = 180 / Math.PI

// At the cutoff, acos(cos(0.25°)) can be 0.24999999999995°.
// Share a sub-millimetre rounding allowance on Earth with the save reader.
function angle(dot: number, threshold: number) {
  const value = Math.acos(Math.max(-1, Math.min(1, dot))) * degrees
  return Math.abs(value - threshold) <= 1e-9 ? threshold : value
}

type Direction = Pick<OrbitReading, 'x' | 'y' | 'z'>
type Location = Pick<FieldSample, 'latitude' | 'longitude'>

export function readingAngle(a: Direction, b: Direction) {
  return angle(a.x * b.x + a.y * b.y + a.z * b.z, baselineDegrees)
}

export function sampleAngle(a: Location, b: Location) {
  const x = a.latitude / degrees
  const y = b.latitude / degrees
  const dl = (a.longitude - b.longitude) / degrees
  const dot = Math.sin(x) * Math.sin(y) + Math.cos(x) * Math.cos(y) * Math.cos(dl)
  return angle(dot, transectDegrees)
}
