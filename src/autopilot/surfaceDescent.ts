import type { Body, Steering, SteeringStatus, Surface, Vec3 } from '../core/contracts'
import { engineExhaust } from '../ship/burn'
import { createGround, createScan } from './surfaceGround'
import { accelerationOf, budget, climbCost, createThruster } from './surfaceThrust'

/** Extra height per m/s of ground speed, in seconds. The whole approach is a
 * slope that ends at the hover. */
export const headway = 0.8
/** The ship never relies on climbing faster than this over rising ground. */
const ascent = 10
/** Share of full thrust that the descent may plan with. */
const usable = 0.9
/** Time constants of the final slowdown, of height and of climb rate. */
const ease = 3
const heightGain = 0.5
const speedGain = 1.2
/** Notice for turning the hull upright, in seconds. */
const turn = 3
/** Multiple of the estimated climb that has to stay in the tank. */
export const reserve = 1.1

/** Upward thrust acceleration for a height above the floor. Fall freely, then
 * follow a speed that can still be stopped with a good part of the engine in
 * hand, and settle on the floor. */
function support(above: number, vertical: number, load: number, gravity: number, arrest: number) {
  let speed: number
  let slope = heightGain
  const knee = arrest / (heightGain * heightGain)
  if (above > knee) {
    speed = -Math.sqrt(2 * arrest * (above - knee / 2))
    slope = -arrest / speed
  } else if (above > 0) speed = -heightGain * above
  else speed = Math.min(-heightGain * above, Math.sqrt(-2 * Math.max(load, 0.1 * gravity) * above))
  return Math.max(0, load - slope * vertical + speedGain * (speed - vertical))
}

/** Powered flight from a low pass to a hover. Free to choose where it stops,
 * so it only ever brakes against its own motion. Height comes first: the
 * vertical demand is served before any horizontal braking. */
export function createDescent(
  body: Body,
  surface: Surface,
  clearance: number,
  /** Radius of the orbit to keep fuel for, and the plane to leave in. */
  home: number,
  plane: Readonly<Vec3>,
  /** Absolute time of ignition, unless the ground asks for it earlier. */
  ignition: number,
) {
  const ground = createGround(body, surface)
  const scan = createScan(ground)
  const { trial, aim, push, throttle } = createThruster()
  const { up, along } = ground.now
  const hovering = `Hover ${Math.round(clearance).toLocaleString('en-GB')} m`
  const status = { phase: 'Align', clearance: 0, vertical: 0, lateral: 0 }
  const stats = { braking: false, settled: 0, floor: 0, demand: 0, tilt: 0, throttle: 0 }
  let outcome: Steering['outcome'] = 'flying'
  let message = ''
  let brake = 0

  function settle(how: 'done' | 'failed', why: string) {
    outcome = how
    message = why
    return null
  }

  const plan: Steering['plan'] = (ship, time, seconds, level) => {
    if (outcome !== 'flying') return null
    const now = ground.read(ship, time)
    const { altitude, vertical, lateral, gravity, load } = now
    status.clearance = now.clearance
    status.vertical = vertical
    status.lateral = lateral
    if (!(ship.fuel > 0)) return settle('failed', 'Out of fuel')
    const full = accelerationOf(ship)
    const total = usable * full
    const { velocity: v } = ship
    // Speed along plane × up that the climb can start from.
    const forward =
      v.x * (plane.y * up.z - plane.z * up.y) +
      v.y * (plane.z * up.x - plane.x * up.z) +
      v.z * (plane.x * up.y - plane.y * up.x)
    const climb = climbCost(body.mu, now.radius, home, vertical, forward, full)
    if (stats.braking && budget(ship, level) <= reserve * climb)
      return settle('done', 'Fuel reserve · climbing')

    // Time and distance to a stop at constant thrust, then look a little past.
    if (!(brake > 0)) brake = total
    const exhaust = engineExhaust(level)
    const left = (exhaust / brake) * -Math.expm1(-lateral / exhaust)
    const fade = brake * ease
    const fading = lateral < fade
    const stop = fading
      ? lateral * ease
      : (exhaust * (lateral - brake * left)) / brake + (fade * ease) / 2
    scan.sweep(along, 1.1 * stop + 2 * lateral)
    let floor = -Infinity
    let finish = 0
    for (let i = 0; i < scan.distance.length; i++) {
      const d = scan.distance[i]!
      const h = scan.terrain[i]! + clearance
      const there = Math.sqrt(Math.max(0, lateral * lateral - 2 * brake * d))
      floor = Math.max(floor, h + headway * there - (ascent * (lateral - there)) / brake)
      if (d <= stop) finish = h
    }
    stats.floor = floor

    // Height comes first. Have the hull upright by the time a fall ends.
    const arrest = Math.min(0.5 * full, 0.7 * (total - gravity))
    const above = altitude - floor
    let lift = support(above, vertical, load, gravity, arrest)
    // While braking, meet the hover in height and climb rate at once with a
    // demand that changes evenly. Costs the least on top of the braking.
    if (!fading)
      lift = Math.max(
        lift,
        (6 * (finish - altitude)) / (left * left) -
          (4 * vertical) / left +
          gravity -
          (5 * now.orbital * now.orbital) / (6 * now.radius),
      )
    lift = Math.min(lift, total)
    const later = vertical - turn * (load - lift)
    const soon = support(above + (turn * (vertical + later)) / 2, later, load, gravity, arrest)
    stats.demand = lift

    if (!stats.braking) {
      // Hull against the motion until it is time.
      if (time < ignition && lift < 0.5 * gravity) {
        const ready = aim(ship, -along.x, -along.y, -along.z)
        push(0, 0, 0, full, ready)
        trial.seconds = seconds
        return trial
      }
      stats.braking = true
    }

    // Whatever the height leaves over goes against the ground speed.
    const most = Math.sqrt(total * total - lift * lift)
    brake += (Math.max(most, 0.2 * total) - brake) * Math.min(1, seconds / 2)
    const slow = Math.min(most, lateral / ease)

    // Drift to rest upright, ready for the arrest.
    const idle = Math.min(0.04 * full, 2 * gravity)
    const hull = Math.max(lift, Math.min(soon, total), idle - slow)
    const ready = aim(
      ship,
      hull * up.x - slow * along.x,
      hull * up.y - slow * along.y,
      hull * up.z - slow * along.z,
    )
    push(
      lift * up.x - slow * along.x,
      lift * up.y - slow * along.y,
      lift * up.z - slow * along.z,
      full,
      ready,
    )
    stats.tilt = Math.atan2(slow, hull)
    stats.throttle = throttle()
    const still =
      Math.abs(now.clearance - clearance) < 2 && lateral < 0.15 && Math.abs(vertical) < 0.2
    if (still && !stats.settled) stats.settled = time
    status.phase = stats.settled ? hovering : lateral > 60 ? 'Braking' : 'Approach'
    trial.seconds = seconds
    return trial
  }

  return {
    get outcome() {
      return outcome
    },
    get message() {
      return message
    },
    plan,
    status: (): SteeringStatus => status,
    stats: stats as Readonly<typeof stats>,
  }
}
