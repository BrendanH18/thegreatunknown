import type { Coordinates, CreateTraverse, LandingSite } from '../core/contracts'
import { boardingRadius, gearRadius, radioRange } from '../core/field'
import { offsetPoint, siteBearing, siteDistance } from '../planet/footing'
import { createWalkGround, findEgress, maxWalkGrade } from './walkGround'

const rad = Math.PI / 180
const tolerance = 1e-6 // metres, for angular roundoff at a saved range limit

function validSite(site: LandingSite, id: string) {
  return (
    site?.bodyId === id &&
    Number.isFinite(site.latitude) &&
    Math.abs(site.latitude) <= 90 &&
    Number.isFinite(site.longitude) &&
    Math.abs(site.longitude) <= 180 &&
    Number.isFinite(site.altitude)
  )
}

function heading(angle: number) {
  return angle >= 0 && angle < 360 ? angle : ((angle % 360) + 360) % 360
}

// Parallel transport along the short great circle. Use meridian convergence
// instead of differencing two bearings on a centimetre-long arc. Local north
// reverses when crossing a pole, even though the pilot hasn't turned.
function convergence(from: Coordinates, to: Coordinates) {
  const p = from.latitude * rad
  const q = to.latitude * rad
  const delta = (to.longitude - from.longitude) * rad
  return (
    Math.atan2(
      Math.sin(delta) * (Math.sin(p) + Math.sin(q)),
      Math.cos(p) * Math.cos(q) + Math.cos(delta) * (1 + Math.sin(p) * Math.sin(q)),
    ) / rad
  )
}

// Two legal endpoints can still cut through the edge of the gear circle.
function crossesGear(radius: number, range: number, angle: number, arc: number) {
  if (range > gearRadius + arc) return false
  const d = range / radius
  const nearest = radius * Math.atan2(Math.sin(d) * Math.cos(angle), Math.cos(d))
  return (
    nearest > 0 &&
    nearest < arc &&
    radius * Math.asin(Math.sin(d) * Math.abs(Math.sin(angle))) < gearRadius
  )
}

/** Assisted, body-fixed ground motion. The caller owns the parked ship,
 * terrain, landing map and clock throughout the excursion. */
export const createTraverse: CreateTraverse = (body, surface, map, ship, saved) => {
  const { radius, mu } = body
  if (
    !validSite(ship, body.id) ||
    !(radius > 0 && mu > 0 && Number.isFinite(radius + mu) && radius + ship.altitude > 0)
  )
    throw RangeError('Invalid ship location')

  const ground = createWalkGround(body, surface, map)
  const initial = saved === undefined ? findEgress(body, ship, ground) : saved
  if (!(
    validSite(initial, body.id) &&
    Number.isFinite(initial.heading) &&
    initial.heading >= 0 &&
    initial.heading < 360 &&
    Number.isFinite(initial.distance) &&
    initial.distance >= 0
  ))
    throw RangeError('Invalid walking position')
  const range = siteDistance(radius, initial, ship)
  const floor = ground(initial)
  if (
    floor.hazard ||
    Math.abs(initial.altitude - floor.height) > 0.001 ||
    range < gearRadius - tolerance ||
    range > radioRange + tolerance
  )
    throw RangeError('Walking position does not match safe ground near the ship')

  const pose = { ...initial, altitude: floor.height }
  const next = { latitude: 0, longitude: 0 }
  const metrics = {
    disposed: false,
    steps: 0,
    distance: pose.distance,
    speed: 0,
    slope: floor.slope,
    gravity: mu / (radius + pose.altitude) ** 2,
    shipDistance: range,
    shipBearing: siteBearing(pose, ship),
    blocked: '',
  }

  function move(bearing: number, demand: number, dt: number) {
    const r = radius + pose.altitude
    const g = metrics.gravity
    // Suit assistance targets 2/4 m/s from lunar to Earth gravity. Slow
    // down outside that range and keep brisk steps below orbital speed
    // even on tiny moons. Project the stride onto the local slope.
    const pace = Math.min(1, Math.max(0.6, Math.sqrt(g / 1.62)), Math.sqrt(9.81 / g))
    const stride = Math.min(2 * pace, 0.25 * Math.sqrt(mu / r)) * demand * dt
    const horizontal = stride * Math.cos(metrics.slope * rad)
    offsetPoint(r, pose, bearing, horizontal, next)
    const distance = siteDistance(radius, next, ship)
    if (distance > radioRange) return 'Radio limit · turn back'
    if (
      distance < gearRadius ||
      crossesGear(
        radius,
        metrics.shipDistance,
        (bearing - metrics.shipBearing) * rad,
        (horizontal * radius) / r,
      )
    )
      return 'Landing gear · board or turn away'

    const { height, slope, hazard } = ground(next)
    if (hazard) return hazard
    const rise = height - pose.altitude
    if (Math.abs(rise) > horizontal * maxWalkGrade + tolerance) return 'Slope too steep'
    const travelled = Math.hypot(siteDistance(r + rise / 2, pose, next), rise)
    pose.heading = heading(pose.heading + convergence(pose, next))
    pose.latitude = next.latitude
    pose.longitude = next.longitude
    pose.altitude = height
    pose.distance += travelled
    metrics.steps++
    metrics.distance = pose.distance
    metrics.speed = travelled / dt
    metrics.slope = slope
    metrics.gravity = mu / (radius + height) ** 2
    metrics.shipDistance = distance
    metrics.shipBearing = siteBearing(pose, ship)
    return ''
  }

  return {
    pose,
    get speed() {
      return metrics.speed
    },
    get shipDistance() {
      return metrics.shipDistance
    },
    get shipBearing() {
      return metrics.shipBearing
    },
    get canBoard() {
      return !metrics.disposed && metrics.shipDistance <= boardingRadius + tolerance
    },
    get blocked() {
      return metrics.blocked
    },
    step(dt, { forward, turn, strafe, brisk }) {
      if (metrics.disposed) return
      metrics.speed = 0
      metrics.blocked = ''
      if (!(dt > 0 && dt <= 3600 && Number.isFinite(forward + strafe + turn))) return
      const yaw = 120 * Math.max(-1, Math.min(1, turn)) * dt
      const demand = Math.min(1, Math.hypot(forward, strafe)) * (brisk ? 2 : 1)
      if (!demand) {
        if (yaw) pose.heading = heading(pose.heading + yaw)
        return
      }
      // Normal ticks need a single probe. Keep longer inputs below 20 cm
      // per segment and allow turning away from a blocked step in place.
      const count = Math.ceil(dt * 20)
      const delta = yaw / count
      const direction = Math.atan2(strafe, forward) / rad
      for (let i = 0; i < count; i++) {
        const bearing = pose.heading + delta / 2 + direction
        if (delta) pose.heading = heading(pose.heading + delta)
        metrics.blocked = move(bearing, demand, dt / count)
        if (metrics.blocked) {
          metrics.speed = 0
          if (!delta) break
        }
      }
    },
    face(bearing) {
      if (metrics.disposed || !Number.isFinite(bearing)) return
      pose.heading = heading(bearing)
      metrics.speed = 0
      metrics.blocked = ''
    },
    stats: () => metrics,
    dispose() {
      metrics.disposed = true
      metrics.speed = 0
      metrics.blocked = ''
    },
  }
}
