import { farSide, floorRadius } from '../autopilot/orbits'
import { budget, climbCost, type createThruster } from '../autopilot/surfaceThrust'
import type {
  Body,
  Borrowed,
  GravitySource,
  LandingPilot,
  LandingReading,
  Orbit,
  Ship,
  Vec3,
} from '../core/contracts'
import { describe } from '../physics/conics'
import { inner, norm } from '../physics/vectors'
import { engineExhaust } from './burn'

/** To orbit flies through air no denser than this at the ground, in kg/m³. */
export const assistedAir = 0.02

/** To orbit starts no faster than this, up, down or over the ground, in m/s. */
export const ascentStartSpeed = 60

/** Whether To orbit can take over at this height and motion. */
export function canStartAscent(r: number, floor: number, vertical: number, drift: number) {
  return r <= floor && Math.abs(vertical) <= ascentStartSpeed && drift <= ascentStartSpeed
}

/** Whether the hull points up and steadily enough for To orbit. */
export function canPointAscent(upright: number, turning: Borrowed<Vec3>) {
  return upright >= 0.9 && norm(turning) <= 0.35
}

export function ascentGoal(body: Body, floor: number, ceiling: number) {
  return Math.min(floor + (body.atmosphere ? 40_000 : 20_000), ceiling - 5_000)
}

/** Shared by To orbit and the pre-launch mission hint. Include the initial
 * vertical burn and the flight computer's steering reserve. */
export function ascentEstimate(
  body: Body,
  r: number,
  goal: number,
  gravity: number,
  vertical: number,
  forward: number,
  full: number,
) {
  const cost = climbCost(body.mu, r, goal, vertical, forward, full)
  const rise = Math.sqrt(2 * gravity * (goal - r))
  const climb = (body.atmosphere ? 0.55 : 0.4) * rise
  const need = cost + (climb * full) / (full - gravity) + 25
  return { climb, need }
}

/** Fly a rising arc, coast, then lift periapsis. No orbital elements or
 * burns are applied to the ship. Recompute from its actual motion each tick. */
export function createLandingAscent(
  sources: readonly GravitySource[] | undefined,
  thruster: ReturnType<typeof createThruster>,
  result: ReturnType<LandingPilot['plan']>,
) {
  const { aim, push } = thruster
  const normal = { x: 0, y: 0, z: 0 }
  const heading = { x: 0, y: 0, z: 0 }
  const orbit: Orbit = { apoapsis: null, periapsis: 0, eccentricity: 0, period: null, energy: 0 }
  let primary = ''
  let phase: 'rise' | 'accelerate' | 'coast' | 'insert' = 'rise'
  let goal = 0
  let ceiling = 0
  let climb = 0

  function reset() {
    primary = ''
    phase = 'rise'
  }

  function stop(outcome: 'orbit' | 'abort', message: string) {
    result.outcome = outcome
    result.message = message
    result.aim = null
    reset()
  }

  function begin(
    body: Body,
    ship: Borrowed<Ship>,
    ground: LandingReading,
    level: number,
    r: number,
    full: number,
    upright: number,
  ) {
    const { gravity, vertical, northAxis } = ground
    const source = sources?.find((item) => item.body.id === body.id)
    if (sources && !source) return 'Unknown primary'
    ceiling = sources && source ? farSide({ sources }, source) : 2 * body.radius
    // The shared flight relief never exceeds 16 km. The 20 km minimum
    // in floorRadius therefore also clears 1.25 times the highest terrain.
    const floor = floorRadius(body, null)
    goal = ascentGoal(body, floor, ceiling)
    if (goal < floor + 5_000) return 'No room for a safe orbit'
    if (!canStartAscent(r, floor, vertical, Math.hypot(ground.east, ground.north)))
      return 'Start ascent from rest or a low hover'
    if (!canPointAscent(upright, ship.angularVelocity)) return 'Level the ship before launch'
    if (!(full > gravity)) return 'Too heavy to lift off'
    // Aim along the rotation of the surface. Save the plane, not the
    // local east bearing, which changes quickly near a pole.
    const sign = body.spinRate < 0 ? -1 : 1
    normal.x = sign * northAxis.x
    normal.y = sign * northAxis.y
    normal.z = sign * northAxis.z
    const forward = sign * inner(ship.velocity, ground.eastAxis)
    const have = budget(ship, level)
    // Even an instantaneous burn at the surface needs this much speed
    // to match the energy of a circle at the lowest admissible radius.
    const ideal = Math.sqrt(body.mu * (2 / r - 1 / floor)) - norm(ship.velocity)
    if (have < ideal) return `Orbit needs ≥${Math.ceil(ideal)} m/s Δv · ${Math.floor(have)} left`
    if (body.atmosphere && body.atmosphere.density > assistedAir)
      return 'Air too dense for assisted ascent'
    const estimate = ascentEstimate(body, r, goal, gravity, vertical, forward, full)
    climb = estimate.climb
    const { need } = estimate
    if (have < need) return `Ascent needs ≈${Math.ceil(need)} m/s Δv · ${Math.floor(have)} left`
    primary = body.id
    return ''
  }

  function plan(
    body: Body,
    ship: Borrowed<Ship>,
    ground: LandingReading,
    level: number,
    r: number,
    full: number,
    upright: number,
    drag: number,
  ) {
    if (!primary) {
      const refused = begin(body, ship, ground, level, r, full, upright)
      if (refused) return stop('abort', refused)
    }
    if (body.id !== primary) return stop('abort', 'Left the launch body')
    const { up, gravity, vertical } = ground
    const { velocity: v } = ship
    const circular = Math.sqrt(body.mu / r)
    const flat = Math.sqrt(Math.max(0, inner(v, v) - vertical * vertical))
    if (flat > 0.5 * circular) {
      describe(ship, body.mu, orbit)
      if (orbit.apoapsis === null) return stop('abort', 'Escape path · thrust off')
      if (orbit.periapsis >= goal - 4_000 && orbit.apoapsis < ceiling)
        return stop('orbit', 'Orbit reached · thrust off')
    }
    if (phase === 'rise' && vertical >= climb && ground.gap > 4) phase = 'accelerate'
    if (phase === 'rise') {
      const ready = aim(ship, up.x, up.y, up.z)
      push(full * up.x, full * up.y, full * up.z, full, ready)
      result.message = 'Ascent · lifting clear'
      return
    }

    if (flat > 50) {
      heading.x = (v.x - vertical * up.x) / flat
      heading.y = (v.y - vertical * up.y) / flat
      heading.z = (v.z - vertical * up.z) / flat
    } else {
      heading.x = normal.y * up.z - normal.z * up.y
      heading.y = normal.z * up.x - normal.x * up.z
      heading.z = normal.x * up.y - normal.y * up.x
    }
    // Project the current energy and angular momentum to the target
    // radius. Cut as soon as we can reach it on an unpowered arc.
    const reaching =
      vertical * vertical + flat * flat * (1 - (r / goal) ** 2) >= 2 * body.mu * (1 / r - 1 / goal)
    if (phase === 'accelerate' && (reaching || r >= goal) && vertical > 0) phase = 'coast'
    const load = gravity - (flat * flat) / r
    let lift: number
    let along: number
    if (phase === 'accelerate') {
      lift = Math.max(0, Math.min(0.8 * full, load + drag * vertical + 0.4 * (climb - vertical)))
      along = Math.sqrt(full * full - lift * lift)
      result.message = 'Ascent · building orbital speed'
    } else {
      // Average vertical load as tangential speed builds to circular.
      // Start before apoapsis so the burn ends with little vertical speed.
      const missing = circular - flat
      const exhaust = engineExhaust(level)
      const burn = (exhaust / full) * -Math.expm1(-missing / exhaust)
      const weight = gravity - (flat * flat + flat * circular + circular * circular) / (3 * r)
      if (phase === 'coast' && vertical > weight * burn) {
        aim(ship, heading.x, heading.y, heading.z)
        result.message = 'Ascent · coasting to apoapsis'
        return
      }
      phase = 'insert'
      if (missing < -1) {
        // Below the parking height, but still clear of terrain and air.
        const { periapsis, apoapsis } = orbit
        return periapsis >= floorRadius(body, null) && apoapsis !== null && apoapsis < ceiling
          ? stop('orbit', 'Orbit low but clear · thrust off')
          : stop('abort', 'Orbit not safe · check periapsis')
      }
      lift = Math.max(-0.5 * full, Math.min(0.5 * full, weight - vertical / Math.max(1, burn)))
      along = Math.min(Math.sqrt(full * full - lift * lift), Math.max(0.05, missing * 10))
      result.message = 'Ascent · raising periapsis'
    }
    const x = along * heading.x + lift * up.x
    const y = along * heading.y + lift * up.y
    const z = along * heading.z + lift * up.z
    const ready = aim(ship, x, y, z)
    push(x, y, z, full, ready)
  }

  return { plan, reset }
}
