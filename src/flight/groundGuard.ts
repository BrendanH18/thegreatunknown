import type { Ephemeris, GravitySource, Ship, State, Vec3 } from '../core/contracts'
import { relativePosition } from '../core/frames'
import { createEncounterReader, snapshot } from '../physics/encounter'
import { coast } from '../physics/integration'
import { inner, norm } from '../physics/vectors'
import { thrust } from '../ship/burn'
import { copyTranslation, translation, vector, type Terrain } from './telemetry'

/** Seconds to notice the slowdown and turn the ship before braking. */
const reaction = 60
const longest = 900
/** Seconds to look beyond that. It saves checking on every tick, and two
 * ridges on the same descent stay one fall that the pilot confirms once. */
const ahead = 120
/** Part of the radius above the highest terrain. The other bodies don't bring
 * a higher periapsis down to the ground in the time that a check covers, and
 * every tick looks at the periapsis again. */
const spare = 1 / 10
/** Metres. Bodies that move the ship less than this don't matter. */
const slight = 0.01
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
export function createGroundGuard(surface: Terrain, tree?: Pick<Ephemeris, 'sources' | 'sample'>) {
  const read = createEncounterReader(surface)
  const sample = snapshot()
  const tide = vector()
  const at = vector()
  // Where every other body is at the start, middle and end of the drift.
  const others = (tree?.sources ?? []).map((source) => ({
    source,
    near: false,
    path: [vector(), vector(), vector()] as const,
  }))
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
   * changes the path before the ship gets there. This follows the pull of
   * the other bodies too, except on rails during the span. */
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
    const top = radius * (1 + spare) + relief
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
    if (!rails && horizon <= checked) return hit - lead - time
    // Always start from the real ship. After a coast on rails the ship can
    // leave them at any time, so nothing carries over to the next tick.
    const end = rails ? horizon : Math.min(horizon + ahead, burn)
    const from = rails ? time + span : time
    copyTranslation(probe, ship)
    const reach = Math.min(highest, r + Math.sqrt(v2 + (2 * mu) / radius) * (end - time))
    follow(source, from, end, reach)
    tree?.sample(time)
    hit = search(source, time, end, relief, from)
    checked = rails ? -Infinity : Math.min(hit, end)
    return hit - lead - time
  }

  /** Notes how the bodies that matter move, seen from this one. */
  function follow(source: GravitySource, from: number, end: number, reach: number) {
    const half = (end - from) / 2
    for (let k = 0; k < 3; k++) {
      tree?.sample(from + k * half)
      for (let i = 0; i < others.length; i++) {
        const other = others[i]!
        if (other.source === source) other.near = false
        else {
          const place = other.path[k]!
          relativePosition(other.source.frame, source.frame, place)
          const gap = Math.max(1, norm(place) - reach)
          const moved = (other.source.body.mu * reach * (2 * half) ** 2) / gap ** 3
          other.near = (k > 0 && other.near) || moved > slight
        }
      }
    }
  }

  /** The pull of the other bodies on the ship, less their pull on the body
   * below it. The share is of the time that follow() covered. */
  function pull(position: Vec3, share: number) {
    const a = (1 - share) * (1 - 2 * share)
    const b = 4 * share * (1 - share)
    const c = share * (2 * share - 1)
    tide.x = tide.y = tide.z = 0
    for (let i = 0; i < others.length; i++) {
      const { near, path, source } = others[i]!
      if (!near) continue
      const [p, q, r] = path
      at.x = a * p.x + b * q.x + c * r.x
      at.y = a * p.y + b * q.y + c * r.y
      at.z = a * p.z + b * q.z + c * r.z
      const far = source.body.mu / norm(at) ** 3
      const x = at.x - position.x
      const y = at.y - position.y
      const z = at.z - position.z
      const close = source.body.mu / Math.sqrt(x * x + y * y + z * z) ** 3
      tide.x += x * close - at.x * far
      tide.y += y * close - at.y * far
      tide.z += z * close - at.z * far
    }
  }

  function kick(velocity: Vec3, seconds: number) {
    velocity.x += tide.x * seconds
    velocity.y += tide.y * seconds
    velocity.z += tide.z * seconds
  }

  /** When the gear first meets the ground. Conic steps, with the pull of the
   * other bodies added at both ends of each one after the start of the drift. */
  function search(source: GravitySource, time: number, end: number, relief: number, from: number) {
    const { mu, radius, spinRate } = source.body
    const weight = mu / (radius - relief) ** 2
    const spin = radius * Math.abs(spinRate)
    let drifting = false
    tide.x = tide.y = tide.z = 0
    while (time < end) {
      if (!drifting && time >= from) {
        drifting = true
        pull(probe.position, (time - from) / (end - from))
      }
      read(source, source, probe, time, sample)
      const { distance, speed } = sample
      const room = sample.clearance - gear
      // Let the ground rise as fast as it can and add the full pull of
      // gravity. That also holds at rest or climbing, when the present
      // speed says nothing about the fall to come.
      const gravity = weight + 2 * norm(tide)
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
      if (safe < instant) return time
      const short = 0.3 * distance * Math.min(1 / speed, Math.sqrt(distance / mu))
      const step = Math.min(safe, short, drifting ? end - time : from - time)
      if (drifting) kick(probe.velocity, step / 2)
      coast(probe, mu, step, next)
      const swap: State = probe
      probe = next
      next = swap
      time += step
      if (drifting) {
        pull(probe.position, (time - from) / (end - from))
        kick(probe.velocity, step / 2)
      }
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
