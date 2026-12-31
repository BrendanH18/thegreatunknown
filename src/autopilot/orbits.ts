import { relativeState } from '../core/frames'
import type { Body, Ephemeris, GravitySource, Orbit, Situation, State } from '../core/contracts'
import { empty } from '../physics/integration'
import { conic, nextApoapsis } from '../physics/kepler'
import { inner } from '../physics/vectors'

// One place for the orbits the autopilot is willing to fly. Departure, arrival
// and the local programs must agree on them.

export function sourceOf(tree: Ephemeris, id: string): GravitySource {
  const source = tree.sources.find((item) => item.body.id === id)
  if (!source) throw new RangeError('Unknown body ' + id)
  return source
}

/** Owned state of one body relative to another at a time. Restamps the tree. */
export function bodyState(tree: Ephemeris, id: string, relativeTo: string, time: number): State {
  tree.sample(time)
  const out = empty()
  relativeState(tree.frame(id), tree.frame(relativeTo), out)
  return out
}

function relief(body: Body, terrain: Situation['terrain']) {
  return terrain?.reliefBound(body) ?? 0
}

/** Top of the air or the highest ground. Even a coast must stay above it. */
export function hazardRadius(body: Body, terrain: Situation['terrain']) {
  return body.radius + Math.max(body.atmosphere?.top ?? 0, relief(body, terrain))
}

/** Lowest radius from the centre that an autopilot orbit may ever reach. */
export function floorRadius(body: Body, terrain: Situation['terrain']) {
  // Keep well clear of a photosphere, as the parking orbit after a jump does.
  if (body.kind === 'star') return 3 * body.radius
  const air = body.atmosphere ? body.atmosphere.top + 20_000 : 0
  return body.radius + Math.max(air, 1.25 * relief(body, terrain), 20_000)
}

/** Why a path that never comes back has to end in an orbit first, and how. */
export function escaping(source: GravitySource, floor: number) {
  const { body } = source
  if (body.kind === 'star') return `Path leaves ${body.name} · slow down first`
  if (ceilingRadius(source) <= floor) return 'No stable orbit here'
  return `Path leaves ${body.name} · use Fly to ${body.name} first`
}

/** Why Fly to won't leave from this orbit yet, or an empty string. The
 * mission hints use the same test before naming a transfer. */
export function departureProblem(
  source: GravitySource,
  orbit: Pick<Orbit, 'periapsis' | 'apoapsis' | 'eccentricity'> | null,
  hazard: number,
  floor: number,
) {
  if (!orbit || orbit.apoapsis === null || orbit.apoapsis >= source.soi)
    return escaping(source, floor)
  // It may wait here for weeks of passes.
  if (orbit.periapsis < hazard) return 'Raise the orbit first'
  if (orbit.eccentricity > 0.9 || orbit.apoapsis > 0.9 * source.soi) return 'Circularize first'
  return ''
}

/** Highest radius that stays comfortably bound to this body. Rings are drawn
 * only. Their particles have no mass and never collide, so orbits may cross them. */
export function ceilingRadius(source: GravitySource) {
  return 0.5 * source.soi
}

/** Highest apoapsis from which to go down to the ground. The way back ends at
 * the parking radius. */
export function descentRadius(source: GravitySource, parking: number) {
  const { radius } = source.body
  return Math.min(ceilingRadius(source), radius + 3 * (parking - radius))
}

/** Highest apoapsis to settle for. Below any moon that could carry a ship off,
 * or an arrival from the Moon would count as captured before it had braked. */
export function farSide({ sources }: Pick<Ephemeris, 'sources'>, source: GravitySource) {
  let radius = ceilingRadius(source)
  for (const { body, soi } of sources) {
    if (body.parentId !== source.body.id || !body.orbit) continue
    const near = body.orbit.periapsis
    if (soi > 0.1 * near) radius = Math.min(radius, 0.95 * (near - soi))
  }
  return radius
}

/** Whether an orbit goes too far out to stay in, or never comes back. */
export function strays(
  tree: Pick<Ephemeris, 'sources'>,
  source: GravitySource,
  apoapsis: number | null,
) {
  return (apoapsis ?? Infinity) > 1.02 * farSide(tree, source)
}

/** Radius of the usual low circular orbit, or null where none is stable. */
export function parkingRadius(source: GravitySource, terrain: Situation['terrain']): number | null {
  const { body } = source
  if (body.kind === 'star') return null
  const { radius, atmosphere } = body
  const clear = Math.max(
    0.06 * radius,
    atmosphere ? atmosphere.top + 80_000 : 0,
    1.5 * relief(body, terrain),
    30_000,
  )
  const r = radius + clear
  return r <= ceilingRadius(source) ? r : null
}

/** Height of the orbit a jump arrives in. */
export function arrivalHeight({ atmosphere }: Body) {
  return Math.max(400_000, (atmosphere?.top ?? 0) + 100_000)
}

/** The planet a jump into this system arrives at, or undefined where only the
 * star has room. The first world out is also the start of a starter system. */
export function jumpArrival(sources: readonly GravitySource[], startId?: string | null) {
  const star = sources[0]?.body.id
  const wanted = star === 'sun' ? 'earth' : startId
  return sources.find(({ body, soi }) => {
    if (body.kind === 'star') return false
    if (wanted ? body.id !== wanted : body.parentId !== star) return false
    const r = body.radius + arrivalHeight(body)
    if (r >= 0.3 * soi || (body.rings && r >= body.rings[0])) return false
    return !sources.some(
      ({ body: moon, soi: extent }) =>
        moon.parentId === body.id && moon.orbit && moon.orbit.periapsis - extent <= r,
    )
  })
}

/** A transfer down from a moon can already be bound before it brakes.
 * No program survives a reload. Look for the inbound leg from a moon's
 * orbital range to the usual parking pass, allowing for the moon's pull.
 * Near the top of the return arc keep the destination in the picker,
 * but never price braking before the ship turns. A small fraction of
 * an outer moon's orbit can take hours. Only rehearsal can say how
 * much is affordable. */
export function moonReturn(
  sources: readonly GravitySource[],
  primary: GravitySource,
  ship: State,
  { periapsis, apoapsis }: Pick<Orbit, 'periapsis' | 'apoapsis'>,
  terrain: Situation['terrain'],
): 'approach' | { coastSeconds: number } | null {
  if (apoapsis === null) return null
  const parking = parkingRadius(primary, terrain)
  if (parking === null || Math.abs(periapsis - parking) > 0.04 * parking) return null
  if (periapsis < floorRadius(primary.body, terrain)) return null
  const fromMoon = sources.some(({ body, soi }) => {
    if (body.parentId !== primary.body.id || !body.orbit) return false
    const { periapsis: near, eccentricity: e } = body.orbit
    const far = (near * (1 + e)) / (1 - e)
    return apoapsis >= near - soi && apoapsis <= far + soi
  })
  if (!fromMoon) return null
  if (inner(ship.position, ship.velocity) < 0) return 'approach'
  const path = conic(ship, primary.body.mu)
  const untilHigh = nextApoapsis(path)
  const window = Math.max(30 * 60, 0.01 * (path.period ?? 0))
  return untilHigh !== null && untilHigh <= window ? { coastSeconds: untilHigh } : null
}
