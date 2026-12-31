import { rise } from '../autopilot/departureArcs'
import type { Borrowed, GravitySource, Ship, State } from '../core/contracts'
import { createEncounterReader, snapshot } from '../physics/encounter'
import { conic, kepler, radial } from '../physics/kepler'
import { add, aside, inner, unit } from '../physics/vectors'
import { thrust } from '../ship/burn'
import type { Terrain } from './telemetry'

/** Seconds to notice the slowdown and turn the ship before braking. */
const reaction = 60
const longest = 900

/** Air, SOI changes and burns already end a warp. Without air the first
 * sign of a fall was the impact, so find solid ground ahead on the conic. */
export function createGroundGuard(surface: Terrain) {
  const read = createEncounterReader(surface)
  const sample = snapshot()
  // One continuous coast at warp. Everything before clear has been checked.
  let clear = -Infinity
  let hit = Infinity
  let frame = ''
  /** The pilot has seen the slowdown and may warp on. */
  let accepted = false

  function reset() {
    clear = -Infinity
    hit = Infinity
  }

  /** Seconds left before the ship has to start braking for the ground. Not
   * finite unless that falls within the next span and before any burn. */
  function left(ship: Ship, source: GravitySource, time: number, span: number, burn = Infinity) {
    const { body, soi } = source
    if (frame !== ship.frameId) {
      reset()
      accepted = false
      frame = ship.frameId
    }
    if (body.atmosphere) return Infinity
    const { position: p, velocity: v } = ship
    const { mu, radius } = body
    const r2 = inner(p, p)
    const v2 = inner(v, v)
    const rising = inner(p, v)
    const energy = v2 / 2 - mu / Math.sqrt(r2)
    const h2 = Math.max(0, r2 * v2 - rising * rising)
    const e = Math.sqrt(Math.max(0, 1 + (2 * energy * h2) / (mu * mu)))
    const relief = surface.reliefBound(body)
    const top = radius + relief
    if (h2 / (mu * (1 + e)) >= top) return Infinity
    // An outbound escape has its periapsis behind it.
    const leaving = rising > 0 && (energy >= 0 || (mu * (1 + e)) / (-2 * energy) >= soi)
    if (leaving && r2 >= top * top) return Infinity

    // Half the time a full stop takes covers the braking distance. Use the
    // real mass, and stay finite where the ship cannot hover at all.
    const full = thrust / (ship.dryMass + ship.fuel)
    const brake = Math.max(full - mu / (radius * radius), full / 4)
    const speed = Math.sqrt(Math.max(0, 2 * (energy + mu / radius)))
    const lead = Math.min(longest, reaction + speed / (2 * brake))
    const horizon = time + Math.min(span + lead, burn)
    if (hit === Infinity && clear < horizon) search(ship, source, time, horizon, top, leaving)
    return hit <= horizon ? hit - lead - time : Infinity
  }

  function search(
    ship: Borrowed<State>,
    source: GravitySource,
    time: number,
    horizon: number,
    top: number,
    leaving: boolean,
  ) {
    const { mu, spinRate, radius } = source.body
    const { position: p, velocity: v } = ship
    const distance = Math.sqrt(inner(p, p))
    // A vertical fall has no plane. A tiny sideways speed gives it one.
    const start = radial(ship)
      ? { position: p, velocity: add(v, aside(unit(p)), 1e-5 * Math.sqrt(mu / distance)) }
      : ship
    const orbit = conic(start, mu)
    const { sincePeriapsis: since, period } = orbit
    // Terrain can only be met on the part of the orbit below its highest peak.
    const climb = rise(orbit, top)
    let enter = -Infinity
    let exit = Infinity
    if (climb !== null) {
      enter = time - since - climb
      exit = time - since + climb
      if (exit <= time && period !== null) {
        enter += period
        exit += period
      }
    }
    const near = Math.max(1, (top - radius) / 1024)
    let t = Math.max(time, clear)
    while (t < horizon) {
      if (t >= exit) {
        if (period === null || leaving) {
          clear = Infinity
          return
        }
        enter += period
        exit += period
      }
      if (t < enter) {
        t = enter
        // Perturbations can move a distant entry. Look again halfway.
        if (t >= horizon) {
          clear = (horizon + enter) / 2
          return
        }
      }
      const state = kepler(start, mu, t - time)
      read(source, source, state, t, sample)
      if (sample.clearance <= near) {
        hit = t
        return
      }
      t += sample.clearance / 2 / (sample.speed + radius * Math.abs(spinRate))
    }
    clear = t
  }

  return {
    left,
    reset,
    get accepted() {
      return accepted
    },
    set accepted(value: boolean) {
      accepted = value
    },
  }
}
