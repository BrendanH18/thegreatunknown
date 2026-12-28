import { floorRadius } from '../autopilot/orbits'
import type { Flight, Journal, PortId, Session } from '../core/contracts'
import { portIds } from '../core/ports'
import { dustRange } from './payload'
import { driveTrade } from './upgradeCosts'

export const complete = 'Survey complete · Explore another world'
export const burnArmed = 'Burn armed · steer to cancel'
const earthScan = 'Scan Earth'
const earthDust = 'Collect Earth dust'
const moonScan = 'Scan the Moon'
const lunarScan = 'Lunar orbit · Scan the Moon'
const scanningHint = 'Keep the scan target in range'
const moonDust = 'Collect Moon dust'
const home = 'Return to Earth orbit'
const apsisTolerance = 0.001 // metres

// Resolve the ledger on changes only. In v1 the final invitation is the only
// durable return marker. Never replay saved flight advice or award anything here.
export function milestone(j: Journal) {
  if (j.mode === 'sandbox') return 'Sandbox · Choose a survey target'
  if (j.mode === 'unknown') {
    if (!j.discoveries.length) return 'Scan your starting world'
    if (j.upgrades.jump) return 'Maps → Galaxy → Browse stars → Survey targets'
    const trade = driveTrade(j)
    if (trade) return `Flights → Upgrades · Trade ${trade.item} for jump drive`
    if (!j.resources && j.sampled.length < j.discoveries.length) return 'Collect orbital dust'
    if (!j.resources) return 'Scan another world'
    return j.data >= 2
      ? 'Flights → Upgrades → Jump drive · 2 data + 1 resource'
      : 'Scan another world for data'
  }
  if (!j.discoveries.some((d) => d.bodyId === 'earth')) return earthScan
  if (!j.sampled.includes('earth')) return earthDust
  if (!j.discoveries.some((d) => d.bodyId === 'moon')) return moonScan
  if (!j.sampled.includes('moon')) return moonDust
  return j.objective === complete ? complete : home
}

function thrustHint({ ship }: Flight) {
  // Hold may still be slewing. Project local -Z onto primary-relative
  // velocity, reserving direction labels for a 10° cone.
  const { x, y, z, w } = ship.attitude
  const v = ship.velocity
  const speed = Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z)
  const along =
    -2 * (x * z + w * y) * v.x - 2 * (y * z - w * x) * v.y + (2 * (x * x + y * y) - 1) * v.z
  if (along > 0.984808 * speed) return 'Prograde · Monitor orbital speed'
  if (along < -0.984808 * speed) return 'Retrograde · Monitor orbital speed'
  return 'Check thrust direction against velocity'
}

function nodeHint(f: Flight) {
  const node = f.nodes[0]!
  const { time, prograde, normal, radial } = node
  const cost = Math.sqrt(prograde * prograde + normal * normal + radial * radial)
  if (!Number.isFinite(time) || time < f.time) return 'Check the expired node'
  if (!Number.isFinite(cost) || cost === 0) return 'Check the node’s delta-v'
  if (!(cost <= f.ship.deltaV)) return 'Reduce node delta-v to fit fuel'
  // A one-minute reminder, never a burn start time or an execution cue.
  if (time - f.time > 60) return 'Monitor time to the next node'
  if (f.warp !== 1 || f.rails) return 'Node near · Return to 1×'
  if (normal !== 0 || radial !== 0) return 'Check the planned burn direction'
  return prograde > 0 ? 'Check prograde alignment' : 'Check retrograde alignment'
}

// Only use a forecast that covers this tick in the current frame. Never
// retain a borrowed path or approach across ticks.
function forecastEnd({ trajectory, primary, time }: Flight) {
  const first = trajectory?.points[0]
  const end = trajectory?.points.at(-1)
  if (
    first &&
    first.frameId === primary.body.id &&
    Number.isFinite(first.time) &&
    first.time <= time &&
    end &&
    Number.isFinite(end.time) &&
    end.time > time
  )
    return end
}

function approachOf({ trajectory, time }: Flight, end: ReturnType<typeof forecastEnd>) {
  const closest = trajectory?.closest
  if (
    end &&
    closest &&
    closest.time > time &&
    closest.time <= end.time &&
    Number.isFinite(closest.distance) &&
    closest.distance >= 0
  )
    return closest
}

type SurfacePower = 'powered' | 'unpowered'

function hazard(f: Flight, height: number, inbound: boolean, surface?: SurfacePower) {
  const { primary, ship, orbit, time } = f
  const { id, radius, atmosphere } = primary.body
  if (ship.frameId !== id || !Number.isFinite(time) || !Number.isFinite(height))
    return 'Check flight telemetry'
  const gap = f.clearance ?? Math.min(f.altitude, height)
  if (!Number.isFinite(gap)) return 'Check flight telemetry'
  if (ship.landed || gap <= 0) return 'At surface · Check ship status'
  const air = atmosphere?.top ?? 0
  if ((air > 0 && height <= air) || f.density > 0) return 'In atmosphere · Check altitude'
  // An outbound escape's periapsis is in the past. A bound orbit returns.
  if (orbit && (inbound || orbit.energy < 0)) {
    // The future subpoint may be a valley or a ridge. The path forecast
    // samples it, while this hint is a conservative warning.
    const relief = f.reliefBound ?? 0
    // Periapsis describes a coast. During a powered landing it is not
    // a prediction of what the active controller will do.
    if (orbit.periapsis <= radius - relief)
      return surface === 'powered'
        ? 'Impact risk without thrust'
        : surface === 'unpowered'
          ? 'Impact risk · Thrust off'
          : 'Impact risk · Check periapsis'
    if (relief > 0 && orbit.periapsis <= radius + relief)
      return surface === 'powered'
        ? 'Terrain risk without thrust'
        : 'Terrain risk · Check predicted path'
    if (orbit.periapsis <= radius + air)
      return surface === 'powered'
        ? 'Air entry risk without thrust'
        : 'Air entry risk · Check periapsis'
  }
  if (f.target && f.trajectory) {
    const closest = approachOf(f, forecastEnd(f))
    const body = f.target.body
    if (closest && closest.distance <= body.radius) return 'Impact forecast · Check approach'
    if (closest && closest.distance <= body.radius + (body.atmosphere?.top ?? 0))
      return 'Air entry forecast · Check approach'
  }
}

// Mission, Sandbox and completed survey flights can all have a different
// journal objective. Read risk from the live flight independently of it.
export function flightWarning(f: Flight, surface?: SurfacePower) {
  if (f.ship.landed) return
  const { position: p, velocity: v } = f.ship
  return hazard(f, f.altitude, p.x * v.x + p.y * v.y + p.z * v.z < 0, surface)
}

export type GuideSession = Pick<
  Session,
  'flight' | 'journal' | 'panel' | 'assignment' | 'planner' | 'autopilot' | 'scanProgress'
>

export function fuelStation(s: GuideSession): PortId | 'beforeEarth' | undefined {
  const { flight: f, journal: j, planner, autopilot } = s
  if (
    (j?.mode !== 'sol' && j?.mode !== 'unknown') ||
    s.panel !== 'flight' ||
    s.assignment ||
    s.scanProgress !== 0 ||
    planner?.guidance ||
    planner?.state === 'computing' ||
    autopilot?.engaged ||
    (autopilot && autopilot.phase !== 'idle') ||
    f?.sources?.[0]?.body.id !== 'sun'
  )
    return
  const { ship, primary, orbit, station, controls } = f
  const id = primary?.body.id as PortId
  // A stock lunar arrival usually has more than the onward reserve.
  // Suggest checking the return leg below half a tank.
  if (!(ship?.fuel >= 0 && ship.fuel < 9000) || !portIds.includes(id)) return
  const returning =
    id === 'moon' &&
    j.mode === 'sol' &&
    j.objective !== complete &&
    j.sampled?.includes('earth') &&
    j.sampled.includes('moon')
  // The 1,100 kg transfer reserve covers two jumps but often won't even
  // lift the ship out of its arrival orbit. Offer service below 10% full.
  if (!returning && ship.fuel >= 1800) return

  // The pose drops out beyond 30 km. A local station can still quote a
  // transfer there. Neither a safe orbit nor a quote guarantees a docking.
  if (
    ship.frameId !== id ||
    !f.sources.includes(primary) ||
    ship.landed ||
    f.excursion ||
    ship.hold === 'pilot' ||
    !(ship.integrity > 0 && ship.integrity <= 1 && ship.heat >= 0 && ship.heat < 1) ||
    f.paused ||
    f.warp !== 1 ||
    f.rails ||
    f.nodes?.length !== 0 ||
    (station && (station.id !== id || station.docked || station.selected)) ||
    !controls ||
    !orbit ||
    f.density !== 0 ||
    flightWarning(f)
  )
    return
  for (const axis in controls) if (controls[axis as keyof typeof controls] !== 0) return
  const radius = primary.body.radius + f.altitude
  if (
    orbit.periapsis > floorRadius(primary.body, null) &&
    orbit.periapsis <= radius + apsisTolerance &&
    boundOrbit(orbit, radius) &&
    orbit.apoapsis < primary.soi
  )
    return returning ? 'beforeEarth' : id
}

// Keep this out of the journal. The exact completion string records the
// return to Earth across saves, including a return with an empty tank.
export function stationHint(s: GuideSession) {
  const stop = fuelStation(s)
  if (!stop) return
  const goal = s.journal.objective
  if (
    goal === earthScan ||
    goal === earthDust ||
    goal === lunarScan ||
    goal === moonDust ||
    goal === scanningHint
  )
    return
  return stop === 'beforeEarth'
    ? 'Fuel for Earth · Flights → Space stations'
    : 'Low fuel · Flights → Space stations'
}

function boundOrbit(
  orbit: Flight['orbit'],
  distance: number,
): orbit is Flight['orbit'] & { apoapsis: number } {
  const { energy, apoapsis, period, periapsis } = orbit
  return (
    energy < 0 &&
    Number.isFinite(energy) &&
    period !== null &&
    period > 0 &&
    Number.isFinite(period) &&
    apoapsis !== null &&
    Number.isFinite(apoapsis) &&
    apoapsis >= periapsis - apsisTolerance &&
    apoapsis >= distance - apsisTolerance
  )
}

export function instruction(
  goal: string,
  f: Flight,
  scanning: boolean,
  range: number,
  survey?: string,
) {
  const { primary, target, ship, orbit } = f
  const id = primary.body.id
  const radius = primary.body.radius
  const p = ship.position
  const v = ship.velocity
  const distance = Math.sqrt(p.x * p.x + p.y * p.y + p.z * p.z)
  const height = distance - radius
  const inbound = p.x * v.x + p.y * v.y + p.z * v.z < 0
  const warning = hazard(f, height, inbound)
  if (warning) return warning
  const forecast = forecastEnd(f)
  if (scanning) return scanningHint
  // Keep flight hazards above survey advice, even away from the Sol course.
  if (survey) return survey
  const opening = goal === earthScan || goal === earthDust
  const destination = opening || goal === home ? 'earth' : 'moon'
  const local = id === destination
  const sample = goal === moonDust || goal === earthDust
  const limit = sample ? dustRange(target?.body ?? primary.body) : range
  const selected = target?.body.id === destination

  // Survey actions use mean radius and work independently of the predictor.
  if (opening && local && selected && height <= limit) return goal
  if (id !== 'earth' && id !== 'moon') {
    // Earth leads back to the survey route, even when the next scan is
    // lunar. From a moon of another planet the first hop is its parent.
    if (id !== 'sun' && primary.body.parentId !== 'sun') return 'Return to the parent planet'
    if (target?.body.id !== 'earth') return 'Target Earth'
    if (!(ship.fuel > 0 && ship.deltaV > 0)) return 'Check fuel reserve'
    return 'Autopilot → Fly to… → Earth'
  }
  if (!selected && !(local && goal === home))
    return destination === 'earth' ? 'Target Earth' : 'Target the Moon'
  const speed2 = v.x * v.x + v.y * v.y + v.z * v.z
  // Reject missing or inconsistent elements before suggesting any plan.
  // For circular orbits, roundoff can also put apoapsis just below periapsis.
  if (
    !orbit ||
    !Number.isFinite(speed2) ||
    speed2 <= 0 ||
    !(orbit.periapsis > 0 && orbit.periapsis <= distance + apsisTolerance)
  )
    return 'Check orbit telemetry'
  const { energy, apoapsis, period, periapsis } = orbit
  const bound = boundOrbit(orbit, distance)
  const escape = energy >= 0 && Number.isFinite(energy) && period === null && apoapsis === null
  if (!bound && !escape) return 'Check orbit telemetry'
  const captured = bound && orbit.apoapsis < primary.soi
  if (goal === home && local && captured) return complete
  if (!selected) return 'Target Earth'
  if (local && captured && height <= limit) return sample ? moonDust : lunarScan

  const { throttle, strafe, lift, surge } = f.controls
  const hasFuel = ship.fuel > 0 && ship.deltaV > 0
  if (throttle > 0 && hasFuel) return thrustHint(f)
  if (strafe || lift || surge) return 'Check velocity after translation'

  if (forecast && f.nodes.length) return hasFuel ? nodeHint(f) : 'Check fuel reserve'
  if (local && captured) {
    if (periapsis - radius <= limit)
      return sample
        ? `Watch for dust within ${limit / 1000} km`
        : 'Watch for scan range at periapsis'
    if (forecast && hasFuel) return 'Preview a lower periapsis'
    return sample ? `Check dust range · ${limit / 1000} km` : 'Check scanner range'
  }
  if (local) {
    if (bound) return 'Check apoapsis against escape range'
    if (!inbound) return 'Outbound flyby · Track distance'
    if (!forecast) return 'Unbound · Watch periapsis'
    if (hasFuel) return 'Preview retrograde capture at periapsis'
    return 'Unbound · Check fuel reserve'
  }

  const lunarOrbit = target.body.orbit
  const belowMoon =
    destination === 'moon' &&
    bound &&
    lunarOrbit &&
    orbit.apoapsis < lunarOrbit.periapsis - target.soi
  if (!forecast && !f.nodes.length && hasFuel && belowMoon) return 'Autopilot → Fly to… → Moon'
  if (!forecast)
    return destination === 'earth' ? 'Track Earth range for return' : 'Track range to the Moon'
  const closest = approachOf(f, forecast)
  if (closest && closest.distance < target.soi && forecast?.frameId === destination)
    return 'Coast · Monitor closest approach'
  if (!hasFuel) return 'Check fuel reserve'
  if (destination === 'earth') return 'Preview a return to Earth'
  if (belowMoon) return 'Preview prograde to raise apoapsis'
  return 'Check the Moon encounter forecast'
}
