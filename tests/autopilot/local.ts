import { expect } from 'vitest'
import { relativeState } from '../../src/core/frames'
import type { AutopilotDisplay, AutopilotDraft, Vec3 } from '../../src/core/contracts'
import { createEphemeris } from '../../src/physics'
import { empty } from '../../src/physics/integration'
import { conic } from '../../src/physics/kepler'
import { engineExhaust } from '../../src/ship/burn'
import { system, type cockpit } from './flight'

export type Cockpit = ReturnType<typeof cockpit>
type Phase = AutopilotDisplay['phase']

export const bodyOf = (id: string) => system.bodies.find((body) => body.id === id)!

/** What a journey cost the player, in frames of one tick each. */
export interface Tally {
  ticks: number
  /** Ticks flown at 1×, by what the computer was doing. Aligning includes the
   * wait for ignition once aligned. */
  realTime: Record<Exclude<Phase, 'idle'> | 'aligning', number>
  /** Ticks above 1× and the fastest rate seen. */
  warped: number
  fastest: number
  /** Simulated seconds at 1,000× or more. */
  kepler: number
  seconds: number
  /** Delta-v used, from the fuel actually burned. */
  deltaV: number
  /** Wall time spent in ticks that began while the computer was planning. */
  planningMs: number
  legs: number
  burns: number
}

const tick = 1 / 60

/** Fly until the computer lets go, `stop` says so or the tick limit, and count
 * where the frames went. Never touches the ground. */
export function journey(c: Cockpit, limit = 400_000, stop = () => false): Tally {
  const level = c.game.journal.upgrades.engine
  const fuel = c.ship.fuel
  const start = c.now()
  const stats = c.t.autopilot!.stats
  const before = { legs: stats.legs, burns: stats.burns }
  const tally: Tally = {
    ticks: 0,
    realTime: { planning: 0, coasting: 0, aligning: 0, burning: 0, steering: 0 },
    warped: 0,
    fastest: 1,
    kepler: 0,
    seconds: 0,
    deltaV: 0,
    planningMs: 0,
    legs: 0,
    burns: 0,
  }
  while (c.display().engaged && tally.ticks < limit && !c.t.contact && !c.t.destroyed) {
    if (stop()) break
    const planning = c.display().phase === 'planning'
    const started = performance.now()
    c.step()
    if (planning) tally.planningMs += performance.now() - started
    tally.ticks++
    const { accepted } = c.t.stats()
    const rate = accepted / tick
    if (rate > 1.001) {
      tally.warped++
      tally.fastest = Math.max(tally.fastest, Math.round(rate))
      if (rate > 999) tally.kepler += accepted
      continue
    }
    const phase = c.display().phase
    const guidance = c.t.planning.display.guidance?.phase
    const key = phase === 'burning' && guidance !== 'burning' ? 'aligning' : phase
    if (key !== 'idle') tally.realTime[key]++
    else if (planning) tally.realTime.planning++
  }
  expect(c.t.contact).toBe(false)
  expect(c.t.destroyed).toBe(false)
  tally.seconds = c.now() - start
  const mass = (kg: number) => c.ship.dryMass + kg
  tally.deltaV = engineExhaust(level) * Math.log(mass(fuel) / mass(c.ship.fuel))
  tally.legs = stats.legs - before.legs
  tally.burns = stats.burns - before.burns
  return tally
}

export const atRealTime = ({ realTime: r }: Tally) =>
  r.planning + r.coasting + r.aligning + r.burning + r.steering

/** One line per journey for the report, only when asked for. */
export function report(name: string, tally: Tally, quoted?: number) {
  if (!process.env.AUTOPILOT_REPORT) return
  const r = tally.realTime
  const parts = [
    name,
    `${tally.ticks} ticks, ${atRealTime(tally)} at 1× (planning ${r.planning}, coasting ${r.coasting}, aligning ${r.aligning}, burning ${r.burning}, steering ${r.steering})`,
    `${tally.warped} warped up to ${tally.fastest}×`,
    `${(tally.seconds / 3600).toFixed(2)} h flown`,
    `Δv ${tally.deltaV.toFixed(1)}${quoted === undefined ? '' : ' of ' + quoted.toFixed(1)} m/s`,
    `${tally.burns} burns, ${tally.legs} legs`,
    `planning ${tally.planningMs.toFixed(0)} ms`,
  ]
  console.log(parts.join(' · '))
}

/** Heights of both apsides above the mean radius, and the orbit. */
export function apsides(c: Cockpit) {
  const body = bodyOf(c.ship.frameId)
  const orbit = conic(c.ship, body.mu)
  return {
    low: orbit.periapsis - body.radius,
    high: (orbit.apoapsis ?? Infinity) - body.radius,
    orbit,
    body,
  }
}

/** Delta-v of the burns in an estimate, without the margins it holds back. */
export function planned(draft: AutopilotDraft) {
  const margins = [
    'Trim allowance',
    'Steering reserve',
    'Hover · each minute',
    'Reserve for the climb',
  ]
  return draft.quote!.legs.reduce(
    (sum, leg) => sum + (margins.includes(leg.label) ? 0 : leg.deltaV),
    0,
  )
}

const tree = createEphemeris(system)

/** Unit normal of a moon's present orbit about its parent, from the ephemeris. */
export function planeOf(id: string, time: number): Vec3 {
  const parent = bodyOf(id).parentId!
  tree.sample(time)
  const state = empty()
  relativeState(tree.frame(id), tree.frame(parent), state)
  return unit(cross(state.position, state.velocity))
}

export function cross(a: Readonly<Vec3>, b: Readonly<Vec3>): Vec3 {
  return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x }
}

export function unit(a: Readonly<Vec3>): Vec3 {
  const size = Math.hypot(a.x, a.y, a.z)
  return { x: a.x / size, y: a.y / size, z: a.z / size }
}

/** Degrees between two planes given by their normals, either sense. */
export function tilt(a: Readonly<Vec3>, b: Readonly<Vec3>) {
  const cosine = Math.abs(a.x * b.x + a.y * b.y + a.z * b.z)
  return (Math.acos(Math.min(1, cosine)) * 180) / Math.PI
}
