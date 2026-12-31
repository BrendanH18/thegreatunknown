import { reserve } from '../autopilot/arrival'
import { floorRadius, sourceOf } from '../autopilot/orbits'
import type {
  Borrowed,
  GravitySource,
  Meeting,
  PlanMeeting,
  Port,
  PortPose,
  Ship,
  State,
  Vec3,
} from '../core/contracts'
import {
  collarOffset,
  dockReading,
  dockingFuel,
  highOrbitAltitude,
  highOrbitFeeKg,
  pilotRange,
  portIds,
  portPose,
  stagingRange,
  stationRange,
} from '../core/ports'
import { engineExhaust } from '../ship/burn'
import { propagate } from './conics'
import { createEphemeris } from './ephemeris'
import {
  apsisSpeed,
  conic,
  kepler,
  nextApoapsis,
  nextPeriapsis,
  radial,
  type Conic,
} from './kepler'
import { lambert, type Transfer } from './lambert'
import { readDock } from './ports'
import { add, cross, inner, norm, sub, times, unit } from './vectors'

const turn = Math.PI * 2
export const tooFastForTug = 'Too fast for the tug'
export const tooLowForTug = 'Too low for the tug'
// Enclose the station's 55 m radius, 42 m deep hull and the approaching ship.
const keepOut = Math.hypot(55, 42) + 12
const refuse = (message: string) => ({ ok: false as const, message })
const validEpoch = (t: number) => Number.isFinite(t) && t + 1 / 60 > t && t - 1 / 60 < t

function staging(pose: PortPose) {
  return {
    position: add(pose.position, pose.out, stagingRange),
    velocity: add(pose.velocity, cross(pose.spin, pose.out), stagingRange),
  }
}

const moonGuard = (moon: GravitySource) => Math.max(moon.soi, floorRadius(moon.body, null))

function circular(port: Port, pose: PortPose) {
  const speed = Math.sqrt(port.mu / port.radius)
  return (
    Math.abs(norm(pose.position) - port.radius) < 0.01 &&
    Math.abs(norm(pose.out) - 1) < 1e-9 &&
    Math.abs(norm(pose.spin) * port.radius - speed) < 1e-5 &&
    norm(add(pose.velocity, pose.out, -speed)) < 1e-5 &&
    norm(sub(pose.velocity, cross(pose.spin, pose.position))) < 1e-5
  )
}

/** In near-matching orbits a pilot can save fuel by taking extra turns.
 * Solve the final Lambert arc with a secant iteration on its allotted
 * seconds, reserving exactly 'laps' periods of that same ellipse before it.
 * No extra impulses. A failed iteration simply supplies no candidate. */
function transfer(
  mu: number,
  from: Readonly<Vec3>,
  to: Readonly<Vec3>,
  normal: Readonly<Vec3>,
  seconds: number,
  laps: number,
) {
  let dt = seconds / (laps + 1)
  let last = 0
  let previous = 0
  for (let i = 0; i < 10 && dt > 0 && dt <= seconds; i++) {
    const arc = lambert(mu, from, to, dt, normal)
    if (!laps || !arc) return arc
    const alpha = 2 / norm(from) - inner(arc.departure, arc.departure) / mu
    if (!(alpha > 0)) return null
    const error = dt + (laps * turn) / Math.sqrt(mu * alpha ** 3) - seconds
    if (Math.abs(error) < 1e-7) return arc
    const slope = i ? (error - previous) / (dt - last) : laps + 1
    previous = error
    last = dt
    dt -= error / slope
  }
  return null
}

/** Swept clearance from a moving obstacle. Two paths in the same inverse
 * square field have relative acceleration <= 2 GM |separation| / rMin³.
 * Until the initial gap is used up, their separation is at most d + gap.
 * A moon has its own extra GM in the ephemeris. Bound travel by v t + a t²/2
 * so even a fast pass between clear endpoints cannot skip the obstacle. */
function clearPass(
  start: Borrowed<State>,
  epoch: number,
  seconds: number,
  low: number,
  port: Port,
  moon?: GravitySource,
) {
  const pose = portPose()
  const orbit = moon?.body.orbit
  const radius = orbit?.periapsis ?? port.radius
  const extra = moon?.body.mu ?? 0
  const guard = moon ? moonGuard(moon) : keepOut
  const gradient = (2 * port.mu) / Math.min(low, radius) ** 3
  const absolute = port.mu / low ** 2 + (port.mu + extra) / radius ** 2
  const speed = Math.sqrt((2 * (port.mu + extra)) / radius)
  const clockError = (Math.abs(epoch) + seconds) * Number.EPSILON * 2 * speed
  let t = 0
  for (let i = 0; i < 256; i++) {
    const ship = t === 0 ? start : kepler(start, port.mu, t)
    if (orbit) propagate(orbit, port.mu + extra, epoch + t, pose)
    else port.sample(epoch + t, pose)
    const distance = norm(sub(ship.position, pose.position))
    const gap = distance - guard - clockError
    if (!(gap > 0.1)) return false
    const v = norm(sub(ship.velocity, pose.velocity))
    const a = Math.min(absolute, gradient * (distance + gap) + extra / radius ** 2)
    t += (1.9 * gap) / (v + Math.sqrt(v * v + 2 * a * gap))
    if (t >= seconds) return true
  }
  return false
}

/** Only count apsides actually flown before the next impulse. A transfer
 * can start on the outward leg of an ellipse whose unflown side dips low. */
function clearance(
  start: Borrowed<State>,
  end: Borrowed<State>,
  epoch: number,
  seconds: number,
  port: Port,
  primary: GravitySource,
  moons: readonly GravitySource[],
) {
  const path = conic(start, port.mu)
  if (path.apoapsis === null) return 0
  const r = norm(end.position)
  // The orbit solver has no apse line below this eccentricity.
  const round = path.eccentricity <= 1e-9
  const low = round || nextPeriapsis(path)! <= seconds ? path.periapsis : Math.min(path.radius, r)
  const high = round || nextApoapsis(path)! <= seconds ? path.apoapsis : Math.max(path.radius, r)
  if (!(low > floorRadius(primary.body, null) && high < primary.soi)) return 0
  for (const moon of moons) {
    const { periapsis, eccentricity } = moon.body.orbit!
    const apoapsis = (periapsis * (1 + eccentricity)) / (1 - eccentricity)
    const guard = moonGuard(moon)
    if (high < periapsis - guard || low > apoapsis + guard) continue
    if (!clearPass(start, epoch, seconds, low, port, moon)) return 0
  }
  return clearPass(start, epoch, seconds, low, port) ? low : 0
}

function highOrbit(
  ship: Borrowed<Ship>,
  time: number,
  port: Port,
  now: PortPose,
  primary: GravitySource,
  moons: readonly GravitySource[],
): ReturnType<PlanMeeting> {
  // Flight verifies the berth log. Only accept the constrained seat here,
  // never a free ship merely close enough for capture.
  const reading = dockReading()
  readDock(ship, now, reading)
  const a = ship.attitude
  const b = now.attitude
  const sign = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w < 0 ? -1 : 1
  if (!(
    port.bodyId === 'jupiter' &&
    ship.hold === 'damp' &&
    reading.ready &&
    Math.hypot(reading.gap, reading.offset) < 1e-4 &&
    Math.hypot(reading.closing, reading.drift) < 1e-7 &&
    Math.hypot(a.x - sign * b.x, a.y - sign * b.y, a.z - sign * b.z, a.w - sign * b.w) < 1e-8 &&
    reading.spin < 1e-8
  ))
    return refuse('Dock at Stormwatch first')
  if (ship.fuel !== 18_000) return refuse('Service ship for a full tank first')

  const { mu, radius, period } = port
  const high = primary.body.radius + highOrbitAltitude
  // The station carries the tug straight out along the rotating +Z axis
  // to staging. The gap only grows. The entire corridor, including any
  // wait at the berth, must stay below the innermost moon's swept band.
  const pullSpeed = 1 // m/s relative to the collar
  const pull = (stagingRange - collarOffset) / pullSpeed
  const low = Math.hypot(radius, stagingRange)
  if (
    !(low < high && high < primary.soi) ||
    moons.some((moon) => moon.body.orbit!.periapsis - moonGuard(moon) <= low)
  )
    return refuse('No clear corridor to high orbit')

  const half = Math.PI * Math.sqrt(((low + high) / 2) ** 3 / mu)
  const pose = portPose()
  // A moon crossing can block the first ascent. Try successive departure
  // directions over one station orbit, staying attached until the pull.
  for (let i = 0; i < 24; i++) {
    const ignition = time + (period * i) / 24 + pull
    const arrival = ignition + half
    if (!validEpoch(arrival)) break
    port.sample(ignition, pose)
    if (!circular(port, pose)) break
    const from = staging(pose)
    const tangent = unit(from.velocity)
    const coast = { position: from.position, velocity: times(tangent, apsisSpeed(mu, low, high)) }
    const seconds = arrival - ignition
    const end = kepler(coast, mu, seconds)
    // Check both antipodal position and pre-circularisation speed against
    // the analytic half ellipse before accepting the swept coast.
    if (!(
      norm(add(end.position, from.position, high / low)) < 0.05 &&
      norm(add(end.velocity, tangent, apsisSpeed(mu, high, low))) < 1e-4
    ))
      continue
    const periapsis = clearance(coast, end, ignition, seconds, port, primary, moons)
    if (!periapsis) continue
    const velocity = times(tangent, -Math.sqrt(mu / high))
    const deltaV = norm(sub(coast.velocity, from.velocity)) + norm(sub(velocity, end.velocity))
    return {
      ok: true,
      trip: {
        highOrbit: true,
        position: end.position,
        velocity,
        departure: time,
        arrival,
        fuel: highOrbitFeeKg,
        deltaV,
        periapsis,
      },
    }
  }
  return refuse('No clear ascent to high orbit · wait and try again')
}

interface Arc {
  ignition: number
  from: Borrowed<State>
  arrival: number
  target: State
  burns: Transfer
  deltaV: number
  local: boolean
}

function routes(
  ship: Borrowed<State>,
  orbit: Conic,
  port: Port,
  time: number,
  now: PortPose,
  range: number,
  available: number,
) {
  const { mu, radius, period } = port
  const rate = turn / period
  const shipPeriod = orbit.period!
  const candidates: Arc[] = []
  const pose = portPose()
  function offer(ignition: number, from: Borrowed<State>, arrival: number, laps = 0) {
    if (!(arrival > ignition && ignition >= time && validEpoch(arrival))) return
    port.sample(arrival, pose)
    if (!circular(port, pose)) return
    const target = staging(pose)
    const plane = cross(from.position, target.position)
    // Try both senses if the departure and arrival planes favour different ones.
    const normals =
      inner(plane, orbit.normal) * inner(plane, pose.spin) < 0
        ? [orbit.normal, pose.spin]
        : [orbit.normal]
    for (const normal of normals) {
      const burns = transfer(mu, from.position, target.position, normal, arrival - ignition, laps)
      if (!burns) continue
      const launch = norm(sub(burns.departure, from.velocity))
      const brake = norm(sub(target.velocity, burns.arrival))
      const deltaV = launch + brake
      // Avoid turning a local miss into a multi-orbit wait just to save
      // a few grams. Keep the longer options if the tank or path requires it.
      const local = range <= stationRange && laps === 0 && deltaV + reserve <= available
      if (deltaV > 0 && Number.isFinite(deltaV))
        candidates.push({ ignition, from, arrival, target, burns, deltaV, local })
    }
  }

  // Sample immediate transfers and one departure orbit. Scale the coast by
  // the half-ellipse time between radii. Longer arcs let a missed port lap
  // the ship without diving through the atmosphere to catch up.
  const half = (r: number) => Math.PI * Math.sqrt(((r + radius) / 2) ** 3 / mu)
  const line = cross(orbit.normal, unit(now.spin))
  const sameTrack =
    norm(line) < 1e-6 &&
    inner(orbit.normal, now.spin) > 0 &&
    orbit.eccentricity < 1e-6 &&
    Math.abs(shipPeriod / period - 1) < 1e-6
  for (let i = 0; i < (sameTrack ? 1 : 12); i++) {
    const ignition = time + (i / 12) * shipPeriod
    const from = i ? kepler(ship, mu, ignition - time) : ship
    const scale = half(norm(from.position))
    for (let j = 1; j <= 32; j++) offer(ignition, from, ignition + (j / 12) * scale)
    for (let j = 33; j <= 48; j += 3) offer(ignition, from, ignition + (j / 12) * scale)
  }

  const offset = Math.atan2(stagingRange, radius)
  const angle = Math.atan2(inner(ship.position, now.out), inner(ship.position, now.up)) - offset
  const scale = half(orbit.radius)
  // Time a near-Hohmann departure by relative mean motion. For example a
  // low ship can need several orbits to line up with a higher station.
  const relative = turn / shipPeriod - rate
  if (relative !== 0 && range > stationRange) {
    const synodic = turn / Math.abs(relative)
    const alignment = (rate * scale - Math.PI - angle) / relative
    const delay = ((alignment % synodic) + synodic) % synodic
    if (delay < 8 * shipPeriod) {
      const ignition = time + delay
      const from = kepler(ship, mu, ignition - time)
      // Exact antipodes have no Lambert plane. Straddle them on both sides.
      for (const shift of [0.0001, 0.05, 0.1, 0.15, 0.2]) {
        offer(ignition, from, ignition + scale * (1 - shift))
        offer(ignition, from, ignition + scale * (1 + shift))
      }
    }
  }
  // Resolve phasing close to conjunction. In a low orbit the faster
  // ellipse may enter the atmosphere, so also try letting the port lap us.
  if (Math.abs(orbit.radius / radius - 1) < 0.2 && inner(orbit.normal, now.spin) > 0) {
    const ahead = ((angle + turn) % turn) / turn
    for (const phase of [ahead, ahead - 1]) {
      for (const laps of [0, 1, 3]) {
        for (const lead of [0.001, 0.05, 0.09, 0.12, 0.15, 0.2]) {
          const seconds = (1 + laps + phase - lead) * period
          if (seconds > 0) offer(time, ship, time + seconds, laps)
        }
      }
    }
  }

  // After a surface launch the planes can differ greatly. Arriving on
  // their common line lets the slower, higher burn change planes.
  if (norm(line) > 1e-6) {
    const phase = Math.atan2(inner(line, now.out), inner(line, now.up)) - offset
    const first = ((phase + turn) % Math.PI) / rate
    const stride = Math.min(shipPeriod / 24, scale / 16)
    for (let i = 0; i < 4; i++) {
      const arrival = time + first + (i * period) / 2
      for (let j = -10; j <= 10; j++) {
        const ignition = arrival - scale + j * stride
        if (ignition > time) offer(ignition, kepler(ship, mu, ignition - time), arrival)
      }
    }
  }
  return candidates.sort(
    (a, b) => Number(b.local) - Number(a.local) || a.deltaV - b.deltaV || a.arrival - b.arrival,
  )
}

/** On demand only. The caller freezes flight while quoting and recomputes
 * before commit. All coasts, including a wait for a launch window, use the
 * same two-body approximation and are part of the quoted elapsed time. */
export const planMeeting: PlanMeeting = (system, port, ship, time, level, departure) => {
  if (system.star.id !== 'sun' || ship.frameId !== port.bodyId || !portIds.includes(port.bodyId))
    return refuse('Enter orbit around the station’s world first')
  if (ship.landed || ship.hold === 'pilot') return refuse('Return to free flight first')
  if (!(ship.integrity > 0 && ship.integrity <= 1)) return refuse('Hull lost')
  if (!(
    ship.dryMass > 0 &&
    ship.fuel >= 0 &&
    ship.fuel <= 18_000 &&
    Number.isFinite(ship.dryMass + ship.fuel) &&
    Number.isFinite(ship.fuel / ship.dryMass)
  ))
    return refuse('Invalid ship mass or fuel')
  const q = ship.attitude
  if (!(
    ship.heat >= 0 &&
    ship.heat <= 1 &&
    ship.deltaV >= 0 &&
    Number.isFinite(ship.deltaV) &&
    Math.abs(q.x * q.x + q.y * q.y + q.z * q.z + q.w * q.w - 1) < 1e-6 &&
    norm(ship.angularVelocity) < 100 &&
    Number.isFinite(norm(ship.position) + norm(ship.velocity))
  ))
    return refuse('Invalid flight state')
  if (!validEpoch(time)) return refuse('Invalid flight time')

  try {
    const exhaust = engineExhaust(level)
    const tree = createEphemeris(system)
    const primary = sourceOf(tree, port.bodyId)
    const moons = tree.sources.filter(({ body }) => body.parentId === port.bodyId)
    const { mu, radius, period } = port
    const floor = floorRadius(primary.body, null)
    const rate = turn / period
    const now = portPose()
    port.sample(time, now)
    if (!(
      mu === primary.body.mu &&
      radius > floor &&
      radius < primary.soi &&
      Math.abs(rate * radius - Math.sqrt(mu / radius)) < 1e-5 &&
      circular(port, now)
    ))
      return refuse('Station orbit unavailable')
    if (departure === 'highOrbit') return highOrbit(ship, time, port, now, primary, moons)
    const range = norm(sub(ship.position, now.position))
    if (range <= pilotRange) return refuse('Within 1 km · use approach controls')
    if (radial(ship)) {
      // No orbital plane. A radial coast either escapes or falls straight back.
      const energy = inner(ship.velocity, ship.velocity) / 2 - mu / norm(ship.position)
      return refuse(energy >= -mu / primary.soi ? tooFastForTug : tooLowForTug)
    }
    const orbit = conic(ship, mu)
    if (orbit.apoapsis === null || !(orbit.apoapsis < primary.soi)) return refuse(tooFastForTug)
    if (!(orbit.periapsis > floor)) return refuse(tooLowForTug)
    tree.sample(time)
    for (const moon of moons)
      if (norm(sub(ship.position, moon.frame.position)) <= moonGuard(moon))
        return refuse(`Leave ${moon.body.name}’s sphere of influence first`)

    // Verify in preference order, including an independent propagation to
    // the quoted epoch. An invalid arc never wins on price.
    const available = exhaust * Math.log1p(ship.fuel / ship.dryMass)
    const candidates = routes(ship, orbit, port, time, now, range, available)
    // Every longer wait follows the same initial coast, including any collision.
    let blocked = Infinity
    for (const { ignition, from, arrival, target, burns, deltaV } of candidates) {
      if (ignition >= blocked) continue
      const coast = { position: from.position, velocity: burns.departure }
      const seconds = arrival - ignition
      const end = kepler(coast, mu, seconds)
      if (!(
        norm(sub(end.position, target.position)) < 0.05 &&
        norm(sub(end.velocity, burns.arrival)) < 1e-4
      ))
        continue
      const waiting = conic(target, mu)
      if (!(
        waiting.periapsis > floor &&
        waiting.apoapsis !== null &&
        waiting.apoapsis < primary.soi
      ))
        continue
      let periapsis = clearance(coast, end, ignition, seconds, port, primary, moons)
      if (!periapsis) continue
      if (ignition > time) {
        const low = clearance(ship, from, time, ignition - time, port, primary, moons)
        if (!low) {
          blocked = ignition
          continue
        }
        periapsis = Math.min(periapsis, low)
      }
      // Consecutive rocket-equation mass ratios multiply. The approach
      // reserve must remain aboard and is never part of the debit.
      const fuel = (ship.dryMass + ship.fuel) * -Math.expm1(-deltaV / exhaust)
      const trip: Meeting = { ...target, departure: time, arrival, fuel, deltaV, periapsis }
      const required = deltaV + reserve
      if (required > available) {
        // Affordable local options sort first, then the cheapest safe arc.
        // Keep that entire trajectory and change only who powers the burns.
        trip.fuel = 0
        trip.tow = { required, available, supply: Math.max(0, dockingFuel - ship.fuel) }
      }
      return { ok: true, trip }
    }
    return refuse('No clear transfer found · coast and try again')
  } catch (error) {
    if (!(error instanceof RangeError)) throw error
    return refuse('Unable to verify the flight path · check orbit and engine')
  }
}
