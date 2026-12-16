import type { Borrowed, Ship, Vec3 } from '../core/contracts'
import type { GroundSample } from './descent'

// Structural subset of the live W4 world. Pad count is the last substep,
// impulse and penetration cover the tick. Never infer load from gap sign.
interface Contact {
  state: Borrowed<{ position: Vec3; velocity: Vec3; spin: Vec3 }>
  stats(): Readonly<{
    loadedPads: number
    loadedPadMask?: number
    nearPadMask?: number
    firstLoad: number
    hull: boolean
    contactSeconds: number
    separationSeconds: number
    padClearance: number
    penetration: number
    slipMps: number
    upNs: number
    kg: number
    substeps?: number
    impulseSeconds?: number
  }>
}

const dt = 1 / 60
const norm = (v: Vec3) => Math.hypot(v.x, v.y, v.z)
// 66.70 µm worst intrusion over the nominal settled minute. Allow 50%
// headroom, capped at 1/2500 of W4's pad radius. Never use impact depth.
export const overlapLimit = Math.min(1.5 * 66.7e-6, 0.25 / 2500)

// The Earth rig uses real 60 Hz ticks. Permit small solver motion while
// keeping the position, signed clearance and measured load unchanged.
export const earthStand = Object.freeze({
  ticks: 2 * 60,
  timeout: 10 * 60,
  drift: 0.1,
  depth: 0.002,
})

// In the rig's (-x,-y), (-x,+y), (+x,-y), (+x,+y) order, only the
// diagonals span the centre of mass. Require both loaded pads and at
// least one other pad within a millimetre of the actual terrain.
function distributedLoad(a: ReturnType<Contact['stats']>) {
  if (a.loadedPads >= 3) return true
  const { loadedPadMask: load, nearPadMask: near } = a
  return (
    a.loadedPads === 2 &&
    (load === 0b1001 || load === 0b0110) &&
    near !== undefined &&
    (near & load) === load &&
    (near & (0b1111 ^ load)) !== 0
  )
}

// The first powered solve may still carry the resting pad reaction. The
// final separation clock proves that every subsequent solve was unloaded.
export function openingReaction(a: ReturnType<Contact['stats']>) {
  const h = dt / 8
  return (
    !a.hull &&
    a.substeps === 8 &&
    a.impulseSeconds === 0 &&
    a.firstLoad === h &&
    a.upNs > 0 &&
    Number.isFinite(a.upNs) &&
    a.loadedPads === 0 &&
    a.contactSeconds === 0 &&
    Math.abs(a.separationSeconds - (dt - h)) < 1e-8 &&
    a.padClearance > 0 &&
    a.penetration >= 0 &&
    a.penetration < earthStand.depth
  )
}

/** One admitted patch. Observe each committed, unpowered 60 Hz tick.
 * Start over on a world change. The clock advances only on acceptance. */
export function createDepartureSupport(
  ship: Borrowed<Ship>,
  rig: Contact,
  clock: Readonly<{ ticks: number; debits: number }>,
) {
  const frame = ship.frameId
  const earth = frame === 'earth'
  const state = rig.state
  const anchor = { ...state.position }
  const stats = { streak: 0, longest: 0, drift: 0, minGap: Infinity, peakDepth: 0 }
  let tick = clock.ticks
  let debits = clock.debits
  let contact = rig.stats().contactSeconds
  let gravity = 0
  let liftDelay = 0
  // A last-substep pad count can flicker even under continuous load.
  // Require distributed contact and the weight impulse over a full window.
  const reactions = new Float64Array(earthStand.ticks)
  const distributed = new Uint8Array(earthStand.ticks)
  let sum = 0,
    supported = 0

  function loadMatches(a: ReturnType<Contact['stats']>, weight: number) {
    if (earth)
      return (
        Number.isInteger(a.loadedPads) &&
        a.loadedPads >= 0 &&
        a.loadedPads <= 4 &&
        a.separationSeconds >= 0 &&
        a.separationSeconds <= dt &&
        a.upNs >= 0 &&
        a.upNs <= 2 * weight
      )
    return (
      (a.loadedPads === 3 || a.loadedPads === 4) &&
      a.firstLoad > 0 &&
      a.firstLoad <= dt &&
      a.separationSeconds === 0 &&
      a.upNs > 0 &&
      Math.abs(a.upNs / weight - 1) <= 0.05
    )
  }

  function stable() {
    const a = rig.stats()
    const weight = (ship.dryMass + ship.fuel) * gravity * dt
    return (
      frame === ship.frameId &&
      state === rig.state &&
      a.kg === ship.dryMass + ship.fuel &&
      !a.hull &&
      weight > 0 &&
      loadMatches(a, weight) &&
      norm(state.velocity) <= (earth ? 0.04 : 0.005) &&
      norm(state.spin) <= (earth ? 0.02 : 0.001) &&
      a.slipMps >= 0 &&
      a.slipMps <= (earth ? 0.04 : 0.005) &&
      Math.abs(a.padClearance) <= (earth ? earthStand.depth : 0.001) &&
      a.penetration >= 0 &&
      a.penetration <= (earth ? earthStand.depth : 0.001)
    )
  }

  function settled() {
    if (!earth) return stats.streak >= 3600 && stats.drift < 0.01
    const a = rig.stats()
    return (
      stats.streak >= earthStand.ticks &&
      stats.drift < earthStand.drift &&
      supported >= earthStand.ticks / 2 &&
      Math.abs(sum / earthStand.ticks - 1) <= 0.1 &&
      distributedLoad(a) &&
      a.firstLoad > 0 &&
      a.firstLoad <= dt &&
      a.upNs > 0 &&
      a.separationSeconds === 0 &&
      a.contactSeconds > 0
    )
  }

  function observe(g: number) {
    gravity = g
    const a = rig.stats()
    const continuous =
      clock.ticks === tick + 1 &&
      clock.debits === debits &&
      (Math.abs(a.contactSeconds - contact - dt) < 1e-8 ||
        (earth && a.contactSeconds >= 0 && a.contactSeconds < dt))
    tick = clock.ticks
    debits = clock.debits
    contact = a.contactSeconds
    const p = state.position
    if (!continuous || !stable()) {
      Object.assign(anchor, p)
      stats.streak = stats.drift = stats.peakDepth = 0
      stats.minGap = Infinity
      sum = supported = 0
      return false
    }
    if (earth) {
      const i = stats.streak % earthStand.ticks
      if (stats.streak >= earthStand.ticks) {
        sum -= reactions[i]!
        supported -= distributed[i]!
      }
      reactions[i] = a.upNs / (a.kg * gravity * dt)
      distributed[i] = Number(distributedLoad(a) && a.upNs > 0 && a.separationSeconds === 0)
      sum += reactions[i]!
      supported += distributed[i]!
    }
    stats.streak++
    stats.longest = Math.max(stats.longest, stats.streak)
    stats.drift = Math.max(stats.drift, Math.hypot(p.x - anchor.x, p.y - anchor.y, p.z - anchor.z))
    stats.minGap = Math.min(stats.minGap, a.padClearance)
    stats.peakDepth = Math.max(stats.peakDepth, a.penetration)
    return settled()
  }

  function permits(candidate: Borrowed<Ship>, ground: Borrowed<GroundSample>) {
    const a = rig.stats()
    return (
      candidate === ship &&
      ship.landed &&
      tick === clock.ticks &&
      debits === clock.debits &&
      settled() &&
      (earth || contact >= 60 - 1e-8) &&
      stats.minGap >= -(earth ? earthStand.depth : overlapLimit) &&
      stats.peakDepth <= (earth ? earthStand.depth : overlapLimit) &&
      a.contactSeconds === contact &&
      stable() &&
      ground.clearance === a.padClearance &&
      ground.gravity === gravity &&
      ground.velocity === state.velocity &&
      Math.abs(a.padClearance) <= (earth ? earthStand.depth : overlapLimit) &&
      a.penetration <= (earth ? earthStand.depth : overlapLimit)
    )
  }

  function separated(ground: Borrowed<GroundSample>) {
    const a = rig.stats()
    const elapsed = clock.ticks - tick
    const opening = earth && elapsed === 1 && openingReaction(a)
    if (earth && (clock.debits !== debits + elapsed || !(state.velocity.z > 0))) return false
    const delay = opening ? a.firstLoad : liftDelay
    const clear =
      clock.ticks > tick &&
      rig.state === state &&
      !a.hull &&
      a.loadedPads === 0 &&
      (a.firstLoad < 0 || opening) &&
      a.contactSeconds === 0 &&
      Math.abs(a.separationSeconds - (elapsed * dt - delay)) < 1e-8 &&
      ground.clearance === a.padClearance &&
      ground.velocity === state.velocity &&
      a.padClearance > 0
    if (clear) liftDelay = delay
    return clear
  }

  return { observe, permits, separated, stats: (): Readonly<typeof stats> => stats }
}
