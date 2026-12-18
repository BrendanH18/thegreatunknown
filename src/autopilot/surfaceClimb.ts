import type {
  Body,
  Borrowed,
  Ship,
  Steering,
  SteeringStatus,
  Surface,
  Vec3,
} from '../core/contracts'
import { createGround, createScan } from './surfaceGround'
import { engineExhaust } from '../ship/burn'
import { accelerationOf, createThruster } from './surfaceThrust'

/** Ground speed that already decides which way to leave. */
const committed = 20

/** Powered climb from a hover, a fall or a low pass until the path reaches the
 * goal radius. Steers close to the linear-tangent optimum with a free final
 * climb rate, and looks ahead for ridges. */
export function createClimb(
  body: Body,
  surface: Surface & { reliefBound(body: Body): number },
  /** Radius of the apoapsis to reach. */
  goal: number,
  /** Plane to leave in when standing still. Null climbs eastward. */
  plane: Readonly<Vec3> | null,
) {
  const ground = createGround(body, surface)
  const scan = createScan(ground)
  const { trial, aim, push, throttle } = createThruster()
  const { up } = ground.now
  const { mu, pole, radius, spinRate } = body
  const target = goal - radius
  // Burn out above any ridge, yet low. Deep gravity wells reward speed first.
  const ceiling = Math.min(0.5 * target, 0.7 * surface.reliefBound(body))
  const normal = { x: 0, y: 0, z: 0 }
  const heading = { x: 0, y: 0, z: 0 }
  const status = { phase: 'Rise', clearance: 0, vertical: 0, lateral: 0 }
  const stats = { pitch: 0, throttle: 0, demand: 0 }
  let outcome: Steering['outcome'] = 'flying'
  let message = ''
  let started = false
  let rising = true
  let inserting = false
  let held = 0

  function settle(how: 'done' | 'failed', why: string) {
    outcome = how
    message = why
    return null
  }

  function orient(x: number, y: number, z: number) {
    const size = Math.sqrt(x * x + y * y + z * z)
    if (!(size > 1e-6)) return false
    normal.x = x / size
    normal.y = y / size
    normal.z = z / size
    return true
  }

  function begin({ position: p, velocity: v }: Borrowed<Ship>) {
    const { now } = ground
    started = true
    // Too near the goal to coast to it. Round out right here, far above any ground.
    inserting = now.altitude > 0.85 * target
    rising = !inserting
    if (
      now.lateral > committed &&
      orient(p.y * v.z - p.z * v.y, p.z * v.x - p.x * v.z, p.x * v.y - p.y * v.x)
    )
      return
    if (plane && orient(plane.x, plane.y, plane.z)) {
      // Launch sites drift away from the plane flown on the way down.
      const off = normal.x * up.x + normal.y * up.y + normal.z * up.z
      if (orient(normal.x - off * up.x, normal.y - off * up.y, normal.z - off * up.z)) return
    }
    // up × (pole × up), the normal of the fastest parallel.
    const turn = spinRate < 0 ? -1 : 1
    const high = pole.x * up.x + pole.y * up.y + pole.z * up.z
    if (
      1 - high * high > 1e-6 &&
      orient(
        turn * (pole.x - high * up.x),
        turn * (pole.y - high * up.y),
        turn * (pole.z - high * up.z),
      )
    )
      return
    if (!orient(0, up.z, -up.y)) orient(-up.z, 0, up.x)
  }

  const plan: Steering['plan'] = (ship, time, seconds, level) => {
    if (outcome !== 'flying') return null
    const now = ground.read(ship, time)
    const { altitude, vertical, gravity, load, radius: r } = now
    status.clearance = now.clearance
    status.vertical = vertical
    status.lateral = now.lateral
    if (!(ship.fuel > 0)) return settle('failed', 'Out of fuel')
    if (!started) begin(ship)
    const { velocity: v } = ship
    heading.x = normal.y * up.z - normal.z * up.y
    heading.y = normal.z * up.x - normal.x * up.z
    heading.z = normal.x * up.y - normal.y * up.x
    const forward = v.x * heading.x + v.y * heading.y + v.z * heading.z
    const cross = v.x * normal.x + v.y * normal.y + v.z * normal.z
    const full = accelerationOf(ship)

    // Horizontal speed that puts apoapsis at the goal from here.
    const ratio = r / goal
    const circular = mu / r
    const square = inserting
      ? circular
      : (2 * mu * (1 / r - 1 / goal) - vertical * vertical) / (1 - ratio * ratio)
    const missing = Math.sqrt(Math.max(0, square)) - forward
    const steady = !rising && (inserting ? Math.abs(vertical) < 1 : vertical >= 0)
    if (missing <= 1e-3 && steady) return settle('done', 'Climb complete')

    // Climb needed to clear the ground that the ship will cross while speeding up.
    const pace = Math.max(0, forward - (now.orbital - now.lateral))
    const burn = burnTime(ship, level, Math.max(0, missing))
    const reach = pace * burn + (full * burn * burn) / 2
    scan.sweep(heading, Math.min(Math.max(3000, reach), 0.25 * radius))
    let ridge = -Infinity
    for (let i = 0; i < scan.distance.length; i++) {
      const d = scan.distance[i]!
      const t = Math.max(1, (Math.sqrt(pace * pace + 2 * full * d) - pace) / full)
      const need = scan.terrain[i]! + Math.min(500, 10 * t)
      ridge = Math.max(ridge, (2 * (need - altitude - vertical * t)) / (t * t))
    }

    // Enough climb rate to coast up to the ceiling. Never ask for more.
    const top = Math.max(ceiling, altitude + 100)
    const enough = Math.sqrt(2 * gravity * (top - altitude))
    const swift = rising ? 2 : Math.min(2, 2 / burn)
    let lift = Math.max(0, load + swift * (enough - vertical))
    status.phase = vertical < -1 && rising ? 'Stop the fall' : rising ? 'Rise' : 'Climb'
    if (rising) {
      // Straight up until moving, and until everything ahead is easily cleared.
      rising = !(vertical > Math.min(10, 0.5 * enough) && ridge + load < 0.6 * full)
      held = lift
    } else if (inserting)
      // Level off just as the speed arrives, thrusting down if that takes it.
      lift = Math.max(-0.5 * full, load - swift * vertical)
    else {
      if (burn > 3) {
        // Double integral of the weight left over while speeding up evenly.
        const drop =
          gravity / 2 -
          (6 * forward * forward + 4 * forward * missing + missing * missing) / (12 * r)
        held = (3 * (top - altitude - vertical * burn)) / (burn * burn) + 3 * drop
      }
      lift = Math.max(Math.min(lift, held), ridge + load, 0)
    }
    lift = Math.min(lift, rising ? full : 0.9 * full)
    stats.demand = lift

    let side = 0
    let along = 0
    if (!rising) {
      side = Math.max(-0.2 * full, Math.min(0.2 * full, -0.3 * cross))
      along = Math.sqrt(Math.max(0, full * full - lift * lift - side * side))
    }
    // Cut the last tick short instead of overshooting the orbit. Hold still for it.
    const short = !rising && missing < along * seconds
    if (short) along = Math.max(0, missing) / seconds
    const least = 0.02 * full
    const hull = inserting && lift < 0 ? Math.min(lift, -least) : Math.max(lift, least)
    const x = along * heading.x + side * normal.x
    const y = along * heading.y + side * normal.y
    const z = along * heading.z + side * normal.z
    const ready =
      short && steady
        ? aim(ship, trial.target.x, trial.target.y, trial.target.z)
        : aim(ship, x + hull * up.x, y + hull * up.y, z + hull * up.z)
    push(x + lift * up.x, y + lift * up.y, z + lift * up.z, full, ready)
    stats.pitch = Math.atan2(hull, along)
    stats.throttle = throttle()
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

function burnTime(ship: Borrowed<Ship>, level: number, deltaV: number) {
  const exhaust = engineExhaust(level)
  return (exhaust / accelerationOf(ship)) * -Math.expm1(-deltaV / exhaust)
}
