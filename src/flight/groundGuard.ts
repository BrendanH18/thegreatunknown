import type { GravitySource, Ship, State } from '../core/contracts'
import { relativeState } from '../core'
import { createEncounterReader, snapshot } from '../physics/encounter'
import { coast } from '../physics/integration'
import { inner, norm } from '../physics/vectors'
import { thrust } from '../ship/burn'
import { copyTranslation, translation, type Terrain } from './telemetry'

/** Seconds to notice the slowdown and turn the ship before braking. */
const reaction = 60
const longest = 900
/** Seconds to look beyond that. It saves checking on every tick, and two
 * ridges on the same descent stay one fall that the pilot confirms once. */
const ahead = 120
/** Clearance over the highest terrain that the other bodies can't take away
 * before the next check. */
const spare = 1000
/** The gear reaches this far below the ship. */
const gear = 8
/** Seconds. Closer than this counts as contact. */
const instant = 1e-3

/** Bounds on how far the ground can rise over a distance across it. No slope
 * is steeper than 45°, and long ones are gentle. The share is of the relief. */
export const steepest = [
  { share: 0, slope: 1 },
  { share: 1 / 8, slope: 1 / 5 },
] as const

/** Air, SOI changes and burns already end a warp. Without air the first
 * sign of a fall was the impact, so find solid ground ahead of the coast. */
export function createGroundGuard(surface: Terrain, sources: readonly GravitySource[] = []) {
  const read = createEncounterReader(surface)
  const sample = snapshot()
  const offset = translation()
  // The coast ahead of the ship.
  let probe = translation()
  let next = translation()
  /** The ship can't reach the ground before this time while it coasts. */
  let checked = -Infinity
  /** Where the last check met the ground, if it did. */
  let hit = Infinity
  let frame = ''
  /** The pilot has seen the slowdown for this fall and may warp on. Only an
   * unpowered coast is still the same fall. */
  let accepted = false

  function reset() {
    checked = -Infinity
  }

  /** The path has changed, so an earlier answer no longer counts. */
  function forget() {
    reset()
    accepted = false
  }

  /** Seconds left before the ship has to start braking for the ground. Not
   * finite unless that comes soon after the next span, or if an armed burn
   * changes the path before the ship gets there. The other bodies pull the
   * ship off the conic that this follows, except on rails during the span. */
  function left(
    ship: Ship,
    source: GravitySource,
    time: number,
    span: number,
    rails = false,
    burn = Infinity,
  ) {
    const { body, soi } = source
    if (frame !== ship.frameId) {
      forget()
      frame = ship.frameId
    }
    if (body.atmosphere) return Infinity
    const { position: p, velocity: v } = ship
    const { mu, radius } = body
    const r2 = inner(p, p)
    const r = Math.sqrt(r2)
    const v2 = inner(v, v)
    const rising = inner(p, v)
    const energy = v2 / 2 - mu / r
    const h2 = Math.max(0, r2 * v2 - rising * rising)
    const e = Math.sqrt(Math.max(0, 1 + (2 * energy * h2) / (mu * mu)))
    const relief = surface.reliefBound(body)
    const top = radius + relief + spare
    if (h2 / (mu * (1 + e)) >= top) return Infinity
    // An outbound escape has its periapsis behind it.
    const highest = energy < 0 ? (mu * (1 + e)) / (-2 * energy) : Infinity
    if (rising > 0 && highest >= soi && r >= top) return Infinity

    // Half the time a full stop takes covers the braking distance. Use the
    // real mass, and stay finite where the ship cannot hover at all.
    const full = thrust / (ship.dryMass + ship.fuel)
    const brake = Math.max(full - mu / (radius * radius), full / 4)
    const speed = Math.sqrt(Math.max(0, 2 * (energy + mu / radius)))
    const lead = Math.min(longest, reaction + speed / (2 * brake))
    const horizon = Math.min(time + span + lead, burn)
    if (horizon <= checked) return hit - lead - time
    // Always start from the real ship. After a coast on rails the ship can
    // leave them at any time, so nothing carries over to the next tick.
    const end = rails ? horizon : Math.min(horizon + ahead, burn)
    const from = rails ? time + span : time
    copyTranslation(probe, ship)
    const reach = Math.min(highest, r + Math.sqrt(v2 + (2 * mu) / radius) * (end - time))
    hit = search(source, time, end, relief, from, pull(source, reach, end - time, end - from))
    checked = rails ? -Infinity : Math.min(hit, end)
    return hit - lead - time
  }

  /** Bounds how fast the other bodies can pull the ship, and the ground
   * below it, away from the conic. After s seconds the clearance has changed
   * by at most half of this times s². */
  function pull(source: GravitySource, reach: number, seconds: number, drifting: number) {
    const { mu, radius } = source.body
    let tide = 0
    for (let i = 0; i < sources.length; i++) {
      const other = sources[i]!
      if (other === source) continue
      relativeState(other.frame, source.frame, offset)
      const distance = norm(offset.position)
      const nearest = distance - reach - norm(offset.velocity) * seconds
      tide += (2 * other.body.mu * reach) / Math.max(nearest, distance / 2) ** 3
    }
    // The primary's gravity pulls the two paths further apart. No slope is
    // steeper than 45°, so a sideways error counts as much as a vertical one.
    const low = radius - surface.reliefBound(source.body)
    return Math.SQRT2 * tide * Math.cosh(drifting * Math.sqrt((2 * mu) / low ** 3))
  }

  function search(
    source: GravitySource,
    time: number,
    end: number,
    relief: number,
    from: number,
    drift: number,
  ) {
    const { mu, radius, spinRate } = source.body
    const gravity = mu / (radius - relief) ** 2 + drift
    const spin = radius * Math.abs(spinRate)
    while (time < end) {
      read(source, source, probe, time, sample)
      const { distance, speed } = sample
      const off = Math.max(0, time - from)
      const room = sample.clearance - gear - (drift * off * off) / 2
      // Let the ground rise as fast as it can and add the full pull of
      // gravity. That also holds at rest or climbing, when the present
      // speed says nothing about the fall to come.
      const climb = sample.radial / distance
      const across = Math.sqrt(Math.max(0, speed * speed - climb * climb)) + spin
      let safe = 0
      for (const { share, slope } of steepest) {
        const drop = room - share * relief
        const closing = slope * across - climb + drift * off
        if (drop > 0)
          safe = Math.max(
            safe,
            (2 * drop) / (closing + Math.sqrt(closing * closing + 2 * gravity * drop)),
          )
      }
      if (safe < instant) return time
      const short = 0.3 * distance * Math.min(1 / speed, Math.sqrt(distance / mu))
      const step = Math.min(safe, short)
      coast(probe, mu, step, next)
      const swap: State = probe
      probe = next
      next = swap
      time += step
    }
    return Infinity
  }

  return {
    left,
    reset,
    forget,
    get accepted() {
      return accepted
    },
    set accepted(value: boolean) {
      accepted = value
    },
  }
}
