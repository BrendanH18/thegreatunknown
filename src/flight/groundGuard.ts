import type { GravitySource, Ship, State } from '../core/contracts'
import { createEncounterReader, snapshot } from '../physics/encounter'
import { coast } from '../physics/integration'
import { inner } from '../physics/vectors'
import { thrust } from '../ship/burn'
import { copyTranslation, translation, type Terrain } from './telemetry'

/** Seconds to notice the slowdown and turn the ship before braking. */
const reaction = 60
const longest = 900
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
export function createGroundGuard(surface: Terrain) {
  const read = createEncounterReader(surface)
  const sample = snapshot()
  // The coast ahead of the ship, checked up to clear.
  let probe = translation()
  let spare = translation()
  let clear = 0
  let hit = Infinity
  /** When to follow the real ship again. Other bodies pull on it too. */
  let stale = -Infinity
  let frame = ''
  /** The pilot has seen the slowdown for this fall and may warp on. Only an
   * unpowered coast is still the same fall. */
  let accepted = false

  function reset() {
    stale = -Infinity
  }

  /** The path has changed, so an earlier answer no longer counts. */
  function forget() {
    reset()
    accepted = false
  }

  /** Seconds left before the ship has to start braking for the ground. Not
   * finite unless that falls within the next span, or if an armed burn
   * changes the path before the ship gets there. */
  function left(ship: Ship, source: GravitySource, time: number, span: number, burn = Infinity) {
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
    const top = radius + surface.reliefBound(body)
    if (h2 / (mu * (1 + e)) >= top) return Infinity
    // An outbound escape has its periapsis behind it.
    const leaving = rising > 0 && (energy >= 0 || (mu * (1 + e)) / (-2 * energy) >= soi)
    if (leaving && r >= top) return Infinity

    // Half the time a full stop takes covers the braking distance. Use the
    // real mass, and stay finite where the ship cannot hover at all.
    const full = thrust / (ship.dryMass + ship.fuel)
    const brake = Math.max(full - mu / (radius * radius), full / 4)
    const speed = Math.sqrt(Math.max(0, 2 * (energy + mu / radius)))
    const lead = Math.min(longest, reaction + speed / (2 * brake))
    const horizon = Math.min(time + span + lead, burn)
    if (time > stale) {
      copyTranslation(probe, ship)
      clear = time
      hit = Infinity
      stale = time + r * Math.sqrt(r / mu)
    }
    if (hit === Infinity) search(source, horizon, top - radius)
    return hit <= horizon ? hit - lead - time : Infinity
  }

  function search(source: GravitySource, horizon: number, relief: number) {
    const { mu, radius, spinRate } = source.body
    const gravity = mu / (radius - relief) ** 2
    const spin = radius * Math.abs(spinRate)
    while (clear < horizon) {
      read(source, source, probe, clear, sample)
      const { distance, speed } = sample
      const room = Math.max(0, sample.clearance - gear)
      // Let the ground rise as fast as it can and add the full pull of
      // gravity. That also holds at rest or climbing, when the present
      // speed says nothing about the fall to come.
      const climb = sample.radial / distance
      const across = Math.sqrt(Math.max(0, speed * speed - climb * climb)) + spin
      let safe = 0
      for (const { share, slope } of steepest) {
        const drop = room - share * relief
        const closing = slope * across - climb
        if (drop > 0)
          safe = Math.max(
            safe,
            (2 * drop) / (closing + Math.sqrt(closing * closing + 2 * gravity * drop)),
          )
      }
      if (safe < instant) {
        hit = clear
        return
      }
      const short = 0.3 * distance * Math.min(1 / speed, Math.sqrt(distance / mu))
      const step = Math.min(safe, short)
      coast(probe, mu, step, spare)
      const swap: State = probe
      probe = spare
      spare = swap
      clear += step
    }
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
