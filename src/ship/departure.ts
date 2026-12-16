import type { Borrowed, Ship, Vec3 } from '../core/contracts'
import type { GroundSample } from './descent'

// Structural subset of the live W4 world. Pad count is the last substep,
// impulse and penetration cover the tick. Never infer load from gap sign.
interface Contact {
  state: Borrowed<{ position: Vec3; velocity: Vec3; spin: Vec3 }>
  stats(): Readonly<{
    loadedPads: number
    firstLoad: number
    hull: boolean
    contactSeconds: number
    separationSeconds: number
    padClearance: number
    penetration: number
    slipMps: number
    upNs: number
    kg: number
  }>
}

const dt = 1 / 60
const norm = (v: Vec3) => Math.hypot(v.x, v.y, v.z)
// 66.70 µm worst intrusion over the nominal settled minute. Allow 50%
// headroom, capped at 1/2500 of W4's pad radius. Never use impact depth.
export const overlapLimit = Math.min(1.5 * 66.7e-6, 0.25 / 2500)

/** One admitted patch. Observe each committed, unpowered 60 Hz tick.
 * Start over on a world change. The clock advances only on acceptance. */
export function createDepartureSupport(
  ship: Borrowed<Ship>,
  rig: Contact,
  clock: Readonly<{ ticks: number; debits: number }>,
) {
  const frame = ship.frameId
  const state = rig.state
  const anchor = { ...state.position }
  const stats = { streak: 0, longest: 0, drift: 0, minGap: Infinity, peakDepth: 0 }
  let tick = clock.ticks
  let debits = clock.debits
  let contact = rig.stats().contactSeconds
  let gravity = 0

  function stable() {
    const a = rig.stats()
    const weight = (ship.dryMass + ship.fuel) * gravity * dt
    return (
      frame === ship.frameId &&
      state === rig.state &&
      a.kg === ship.dryMass + ship.fuel &&
      (a.loadedPads === 3 || a.loadedPads === 4) &&
      !a.hull &&
      a.firstLoad > 0 &&
      a.firstLoad <= dt &&
      a.separationSeconds === 0 &&
      weight > 0 &&
      a.upNs > 0 &&
      Math.abs(a.upNs / weight - 1) <= 0.05 &&
      norm(state.velocity) <= 0.005 &&
      norm(state.spin) <= 0.001 &&
      a.slipMps >= 0 &&
      a.slipMps <= 0.005 &&
      Math.abs(a.padClearance) <= 0.001 &&
      a.penetration >= 0 &&
      a.penetration <= 0.001
    )
  }

  function observe(g: number) {
    gravity = g
    const a = rig.stats()
    const continuous =
      clock.ticks === tick + 1 &&
      clock.debits === debits &&
      Math.abs(a.contactSeconds - contact - dt) < 1e-8
    tick = clock.ticks
    debits = clock.debits
    contact = a.contactSeconds
    const p = state.position
    if (!continuous || !stable()) {
      Object.assign(anchor, p)
      stats.streak = stats.drift = stats.peakDepth = 0
      stats.minGap = Infinity
      return false
    }
    stats.streak++
    stats.longest = Math.max(stats.longest, stats.streak)
    stats.drift = Math.max(stats.drift, Math.hypot(p.x - anchor.x, p.y - anchor.y, p.z - anchor.z))
    stats.minGap = Math.min(stats.minGap, a.padClearance)
    stats.peakDepth = Math.max(stats.peakDepth, a.penetration)
    return stats.streak >= 3600 && stats.drift < 0.01
  }

  function permits(candidate: Borrowed<Ship>, ground: Borrowed<GroundSample>) {
    const a = rig.stats()
    return (
      candidate === ship &&
      ship.landed &&
      tick === clock.ticks &&
      debits === clock.debits &&
      stats.streak >= 3600 &&
      stats.drift < 0.01 &&
      contact >= 60 - 1e-8 &&
      stats.minGap >= -overlapLimit &&
      stats.peakDepth <= overlapLimit &&
      a.contactSeconds === contact &&
      stable() &&
      ground.clearance === a.padClearance &&
      ground.gravity === gravity &&
      ground.velocity === state.velocity &&
      Math.abs(a.padClearance) <= overlapLimit &&
      a.penetration <= overlapLimit
    )
  }

  function separated(ground: Borrowed<GroundSample>) {
    const a = rig.stats()
    return (
      clock.ticks > tick &&
      rig.state === state &&
      !a.hull &&
      a.loadedPads === 0 &&
      a.firstLoad < 0 &&
      a.contactSeconds === 0 &&
      Math.abs(a.separationSeconds - (clock.ticks - tick) * dt) < 1e-8 &&
      ground.clearance === a.padClearance &&
      ground.velocity === state.velocity &&
      a.padClearance > 0
    )
  }

  return { observe, permits, separated, stats: (): Readonly<typeof stats> => stats }
}
