import { departureProblem, floorRadius, strays } from '../autopilot/orbits'
import type { Flight, Journal, PortId, Session } from '../core/contracts'
import { pilotRange, portIds } from '../core/ports'
import { engineExhaust, thrust } from '../ship/burn'
import { surveyList } from './journalCapacity'
import { fuelLabel } from './jump'
import { needsStormwatchLift } from './missionBrief'
import { baseJumpFuelKg, dustRange, jumpCost, scanRange, stationApproachFuelKg } from './payload'
import { driveTrade, price } from './upgradeCosts'
import { dataAward } from './validation'

export const complete = 'Survey complete · Explore another world'
export const burnArmed = 'Burn armed · steer to cancel'
export const checkDust = 'Check dust range before scanning'
export const lowDust = 'Low fuel · Check dust range first'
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
    if (j.upgrades.jump) return 'Maps → Galaxy → Browse stars → ' + surveyList(j)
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

// Hold may still be slewing. Project local -Z onto primary-relative velocity.
function alongEngine(ship: Flight['ship']) {
  const { x, y, z, w } = ship.attitude
  const v = ship.velocity
  return -2 * (x * z + w * y) * v.x - 2 * (y * z - w * x) * v.y + (2 * (x * x + y * y) - 1) * v.z
}

function thrustHint({ ship }: Flight) {
  const v = ship.velocity
  const speed = Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z)
  const along = alongEngine(ship)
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
  // An outbound escape's periapsis is in the past. A bound orbit returns
  // unless it leaves the sphere of influence first.
  const returns = orbit?.energy < 0 && !((orbit.apoapsis ?? 0) >= primary.soi)
  if (orbit && (inbound || returns)) {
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
  } else if (orbit && f.altitude < (f.reliefBound ?? 0)) {
    // On the way out a ridge can still rise faster than the ship climbs.
    // No ground is steeper than 45°, so a steeper climb is clear of it.
    const { position: p, velocity: v } = ship
    const climb = (p.x * v.x + p.y * v.y + p.z * v.z) / Math.hypot(p.x, p.y, p.z)
    if (climb < Math.hypot(v.x, v.y, v.z) * Math.SQRT1_2)
      return surface === 'powered'
        ? 'Terrain risk without thrust'
        : 'Terrain risk · Check predicted path'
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

function inTugOrbit({ orbit, primary }: Flight) {
  return (
    orbit.apoapsis !== null &&
    orbit.apoapsis < primary.soi &&
    orbit.periapsis > floorRadius(primary.body, null)
  )
}

// The tug requires apoapsis inside the sphere of influence, even for a
// negative-energy orbit. Estimate a few more seconds at the current heading
// and throttle as one impulse, keeping the present periapsis for the limit.
// Sandbox refuels anywhere, so leaving is never a trap there.
function leavingOrbit(
  { flight: f, journal, planner, autopilot }: GuideSession,
  throttle: number,
  warned: boolean,
) {
  const { primary, ship, orbit, target } = f
  const away = !!target && target.body.id !== primary.body.id
  // An escape doesn't serve a moon of this body. A long transfer to one
  // comes close to it though, so wait until the path is well past.
  const seconds = away ? 2 : 5
  const beyond = orbit.apoapsis === null || orbit.apoapsis >= primary.soi
  if (
    journal.mode === 'sandbox' ||
    (away && target.body.parentId !== primary.body.id) ||
    planner?.guidance ||
    autopilot?.engaged ||
    ship.hold === 'pilot' ||
    f.nodes.length ||
    (beyond ? !warned : !inTugOrbit(f))
  )
    return false
  const along = alongEngine(ship)
  if (along <= 0) return false
  // Past the limit every second still adds to the way back.
  if (beyond) return true
  const exhaust = engineExhaust(journal.upgrades.engine)
  const burn = Math.min(ship.fuel, (seconds * thrust * throttle) / exhaust)
  const dv = -exhaust * Math.log1p(-burn / (ship.dryMass + ship.fuel))
  return orbit.energy + dv * (along + dv / 2) >= -primary.body.mu / (primary.soi + orbit.periapsis)
}

/** Pass whether this burn has already been warned that it leaves the body. */
export function fuelWarning(s: GuideSession, throttle: number, warned = false) {
  const { flight: f, journal } = s
  if (f.excursion || f.station?.docked || f.station?.selected || f.ship.integrity <= 0) return
  const station = f.sources[0]?.body.id === 'sun' && portIds.includes(f.primary.body.id as PortId)
  if (f.ship.fuel === 0) {
    if (f.ship.landed || f.density > 0) return 'Fuel empty · New & saved flights'
    if (journal.mode === 'sandbox') return 'Fuel empty · New & saved flights → Service'
    const local = f.station && f.station.range <= pilotRange
    return station && (local || inTugOrbit(f))
      ? 'Fuel empty · Flights → Space stations'
      : 'Fuel empty · Flights → New & saved flights'
  }
  if (throttle <= 0 || f.paused || f.ship.landed) return
  if (station && leavingOrbit(s, throttle, warned))
    return `Leaving ${f.primary.body.name} · Cut engine`
  if (f.ship.fuel < 1800) return 'Low fuel · Under 10% left'
}

function idleOrbit(s: GuideSession) {
  const { flight: f, planner, autopilot } = s
  if (
    s.panel !== 'flight' ||
    s.assignment ||
    s.scanProgress !== 0 ||
    planner?.guidance ||
    planner?.state === 'computing' ||
    autopilot?.engaged ||
    (autopilot && autopilot.phase !== 'idle')
  )
    return
  const { ship, primary, orbit, station, controls } = f
  const id = primary.body.id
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
  return (
    orbit.periapsis > floorRadius(primary.body, null) &&
    orbit.periapsis <= radius + apsisTolerance &&
    boundOrbit(orbit, radius) &&
    orbit.apoapsis < primary.soi
  )
}

export function fuelStation(s: GuideSession): PortId | 'beforeEarth' | undefined {
  const { flight: f, journal: j } = s
  if ((j?.mode !== 'sol' && j?.mode !== 'unknown') || f?.sources?.[0]?.body.id !== 'sun') return
  const id = f.primary?.body.id as PortId
  // A stock lunar arrival usually has more than the onward reserve.
  // Suggest checking the return leg below half a tank.
  if (!(f.ship?.fuel >= 0 && f.ship.fuel < 9000) || !portIds.includes(id)) return
  const returning =
    id === 'moon' &&
    j.mode === 'sol' &&
    j.objective !== complete &&
    j.sampled?.includes('earth') &&
    j.sampled.includes('moon')
  // The 1,100 kg transfer reserve covers two jumps but often won't even
  // lift the ship out of its arrival orbit. Offer service below 10% full.
  if (!returning && f.ship.fuel >= 1800) return
  // The pose drops out beyond 30 km. A local station can still quote a
  // transfer there. Neither a safe orbit nor a quote guarantees a docking.
  if (idleOrbit(s)) return returning ? 'beforeEarth' : id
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

const drivePrices = [1, 2, 3].map((level) => price('jump', level))

export function surveyStatus(j: Journal, id: string) {
  if (j.sampled.includes(id)) return 'sampled'
  return j.discoveries.some((d) => d.bodyId === id) ? 'dust' : 'scan'
}
type SurveyStatus = ReturnType<typeof surveyStatus>

// Rounded up from stock transfers out of Stormwatch's high orbit. These
// screen out low tanks only. The pilot still needs a quote with both fares.
const surveyMoons = [
  { id: 'callisto', name: 'Callisto', deltaV: 4800 },
  { id: 'ganymede', name: 'Ganymede', deltaV: 5300 },
] as const

// Mars has Aster Vale. Venus can offer a direct route with a substantial
// reserve. Include the two moon surveys suggested from Jupiter and other
// stationless Sol moons at low fuel, where a parent transfer may not fit.
export function considerDetour({ primary, orbit, ship, sources }: Flight) {
  const { id, parentId } = primary.body
  return (
    (parentId === 'sun' ||
      (parentId === 'jupiter' && surveyMoons.some((moon) => moon.id === id)) ||
      (!!parentId && id !== 'moon' && ship.fuel < 1800 && sources[0]?.body.id === 'sun')) &&
    id !== 'earth' &&
    id !== 'mars' &&
    (id !== 'venus' || ship.fuel < 9000) &&
    !!orbit?.apoapsis &&
    orbit.apoapsis < primary.soi
  )
}

// Away from Sol, an untargeted pilot may be halfway through that trip.
// Protect the last fare without diverting an explicitly selected survey.
export function solReturn(f: Flight, j: Journal) {
  if (j.mode !== 'sol' || f.target || !j.upgrades.jump) return
  const fare = jumpCost(j.upgrades.jump, f.outfit, f.merit).fuelKg
  if (f.ship.fuel >= fare) return f.ship.fuel < 2 * fare ? 'last' : 'spare'
  if (f.ship.fuel >= 0) return 'short'
}

// Keep the return marker intact. Even an unfinished survey can leave the
// pilot short of a fare after a deliberate jump away from Sol.
export function returnHint(s: GuideSession) {
  const { flight: f, journal: j } = s
  if (j.mode !== 'sol') return
  if (f.sources[0]?.body.id !== 'sun') {
    const fare = solReturn(f, j)
    if (!fare || fare === 'spare' || !idleOrbit(s)) return
    if (fare === 'short') {
      const via = driveFunding(f, j, fareLevel(f, j, 1))
      if (typeof via === 'number') return 'Flights → Upgrades → Jump drive ' + (j.upgrades.jump + 1)
      if (via === 'scan') return 'Low fuel · Target ' + f.primary.body.name + ' → Scan'
      if (via === 'dust') return 'Target ' + f.primary.body.name + ' → Collect dust'
      return 'Low fuel · Check saved flights'
    }
    if (j.objective !== complete) return
    return j.cooldown > 0 ? 'Drive cooling · Wait in flight' : 'Maps → Galaxy → Sol · Review jump'
  }
  if (j.objective !== complete) return
  const id = f.primary.body.id
  if (!considerDetour(f) || portIds.some((port) => port === id) || !idleOrbit(s)) return
  const status = surveyStatus(j, id)
  const range = scanRange(j.upgrades.scanner, f.outfit, f.merit)
  if (f.target && f.target.body.id !== 'earth') {
    if (f.target !== f.primary) return
    if (status !== 'sampled') {
      const scan = status === 'scan'
      const limit = scan ? range : dustRange(f.primary.body)
      if (f.altitude <= limit) return scan ? 'Scan ' + f.primary.body.name : 'Collect orbital dust'
      if (f.orbit.periapsis - f.primary.body.radius <= limit)
        return scan ? 'Scan near periapsis' : 'Collect dust near periapsis'
      return
    }
  }
  return backToEarth(f, j, range, status)
}

// A trade is a fallback. A new local survey can pay the shortfall while
// keeping the first upgrade, provided the required rewards are in reach.
function localFunding(
  f: Flight,
  j: Journal,
  data: number,
  resources: number,
  status?: SurveyStatus,
  low = f.orbit.periapsis - f.primary.body.radius,
) {
  const { body } = f.primary
  const available = status ?? surveyStatus(j, body.id)
  if (body.kind === 'star' || available === 'sampled') return
  const known = available === 'dust'
  if (data + (known ? 0 : dataAward(body.id)) < 0 || resources + 2 < 0) return
  if (!known && low > scanRange(j.upgrades.scanner, f.outfit, f.merit)) return
  if (resources < 0 && low > dustRange(body)) return
  return available
}

// From Venus the first jump has to leave Sol. From another star only
// the second fare is needed. Compare the fitted, unrounded price.
export function fareLevel(f: Flight, j: Journal, fares: 1 | 2) {
  for (let level = j.upgrades.jump || 1; level <= drivePrices.length; level++)
    if (f.ship.fuel >= fares * jumpCost(level, f.outfit, f.merit).fuelKg) return level
}

function stationlessReturn(f: Flight, j: Journal) {
  return (
    j.mode === 'sol' &&
    f.sources[0]?.body.id === 'sun' &&
    !portIds.some((port) => port === f.primary.body.id) &&
    considerDetour(f)
  )
}

export function driveFunding(
  f: Flight,
  j: Journal,
  level: number | undefined,
  status?: SurveyStatus,
) {
  if (!level) return
  if (level === j.upgrades.jump) return 'jump'
  const via = fundingAt(f, j, level, status)
  if (via) return via
  // A trade buys level one. Count a cheaper fare only if the credit left
  // over and the local rewards also buy every later level. At a station
  // check service first.
  const trade = driveTrade(j)
  if (!trade) return
  if (level === 1) return 'trade'
  if (stationlessReturn(f, j) && fundingAt(f, j, level, status, undefined, trade)) return 'trade'
}

function fundingAt(
  f: Flight,
  j: Journal,
  level: number,
  status?: SurveyStatus,
  low?: number,
  trade?: ReturnType<typeof driveTrade>,
) {
  const balance = trade?.remaining ?? j
  let { data, resources } = balance
  for (let next = trade ? 2 : j.upgrades.jump + 1; next <= level; next++) {
    const cost = drivePrices[next - 1]!
    data -= cost.data
    resources -= cost.resources
  }
  if (data >= 0 && resources >= 0) return level
  return localFunding(f, j, data, resources, status, low)
}

export function returnViaStar(f: Flight, j: Journal, status?: SurveyStatus) {
  return driveFunding(f, j, fareLevel(f, j, 2), status)
}

// Shared by the Survey guide and refused transfers. At a station the pilot
// can check service before giving up a first purchase. Away from Sol the
// pilot needs only the inbound fare.
export function twoFareUpgrade(f: Flight, j: Journal) {
  const { body } = f.primary
  if (!stationlessReturn(f, j)) return
  const level = fareLevel(f, j, 2)
  if (level === (j.upgrades.jump || 1)) return
  const via = driveFunding(f, j, level)
  const trade = driveTrade(j)
  if (trade && tradeCourse(f))
    return { via: 'approach' as const, reason: 'Check the course before trading your upgrade.' }
  if (!level || !via)
    return {
      via: 'short' as const,
      reason:
        'No station here. This orbit cannot fund both jumps. Check Flights → New & saved flights.',
    }
  const fare = fuelLabel(jumpCost(level, f.outfit, f.merit).fuelKg)
  const route = `Reach Jump drive ${level} for two jumps at ${fare} each, out and back to Sol.`
  if (via === 'trade' && trade)
    return {
      via,
      reason: `Flights → Upgrades · Trade your ${trade.item} for Jump drive 1 before scanning. Scan ${body.name} and collect dust within ${dustRange(body) / 1000} km near periapsis. ${route}`,
    }
  return { via, reason: route }
}

// Keep the current engine until the pilot has checked the approach.
// Use the same outer orbit limit as Autopilot's "Here · enter orbit".
export function tradeCourse(f: Flight) {
  if (f.ship.landed) return
  if (f.primary.body.kind === 'star') return 'transfer'
  if (strays(f, f.primary, f.orbit.apoapsis)) return 'approach'
}

// Change altitude quotes Δv. Reserve the fitted fare and the usual
// station approach allowance before comparing the pilot's live estimate.
function dustBudget(f: Flight, j: Journal, level: number) {
  const reserve = jumpCost(level, f.outfit, f.merit).fuelKg + stationApproachFuelKg
  const { dryMass, fuel } = f.ship
  return Math.floor(
    engineExhaust(j.upgrades.engine) * Math.log((dryMass + fuel) / (dryMass + reserve)),
  )
}

// A second discovery closes the exchange. Price every level up to the
// first affordable fare, including the irrevocable choice before scanning.
export function cheaperDrive(
  f: Flight,
  j: Journal,
  trade: ReturnType<typeof driveTrade>,
  status?: SurveyStatus,
) {
  if (j.mode !== 'unknown' || !j.discoveries.length || f.ship.fuel >= baseJumpFuelKg) return
  const level = fareLevel(f, j, 1)
  if (level === (j.upgrades.jump || 1)) return
  const course = tradeCourse(f)
  if (trade && course) return course
  if (!level) return 'fuel'
  const low = course ? f.altitude : f.orbit.periapsis - f.primary.body.radius
  const direct = fundingAt(f, j, level, status, low)
  if (direct) return typeof direct === 'number' ? 'upgrade' : direct
  if (trade && fundingAt(f, j, level, status, low, trade)) return 'trade'
  if (!course && fundingAt(f, j, level, status, 0, trade)) {
    // Quote and fly with the current engine. Trade only once dust is in reach.
    const budget = dustBudget(f, j, level)
    return budget > 0 ? budget : 'reserve'
  }
  return 'fuel'
}

// A current scan can pay for the drive even on a flyby. Count a later
// pass through survey range only in a settled orbit. On a departure
// the low point may already be behind the ship.
export function beforeTrade(f: Flight, j: Journal) {
  const course = tradeCourse(f)
  if (course === 'transfer') return course
  const drive = drivePrices[0]!
  const survey = localFunding(
    f,
    j,
    j.data - drive.data,
    j.resources - drive.resources,
    undefined,
    course ? f.altitude : undefined,
  )
  if (survey) return 'survey'
  if (course) return course
  // A second discovery ends the first shield exchange. When only the
  // scan is in reach, check the cost of getting dust before committing.
  if (
    (j.mode === 'unknown' || f.primary.body.id === 'moon') &&
    j.resources < drive.resources &&
    !j.sampled.includes(f.primary.body.id) &&
    f.altitude <= scanRange(j.upgrades.scanner, f.outfit, f.merit)
  ) {
    const budget = dustBudget(f, j, 1)
    if (budget > 0) return budget
    return f.primary.body.id === 'moon' ? 'station' : 'trade'
  }
}

/** In a bound Jupiter orbit, after returnViaStar found no funded return. */
export function jupiterDetour(f: Flight, j: Journal) {
  const drive = drivePrices[0]!
  if (j.upgrades.jump || (j.data >= drive.data && j.resources >= drive.resources) || driveTrade(j))
    return 'fuel'
  for (const moon of surveyMoons) {
    const status = surveyStatus(j, moon.id)
    // A second visit cannot repeat a scan payout. Dust alone buys the
    // missing resource only if the pilot already has the data.
    if (status === 'sampled' || (status === 'dust' && j.data < drive.data)) continue
    const fares = 2 * jumpCost(1, f.outfit, f.merit).fuelKg
    const { dryMass, fuel } = f.ship
    const budget = engineExhaust(j.upgrades.engine) * Math.log((dryMass + fuel) / (dryMass + fares))
    return needsStormwatchLift(f) || budget < moon.deltaV ? 'lift' : moon
  }
}

/** The transfer estimate, including its margins, decides whether to go. */
export function surveyMoonPlan(f: Flight, j: Journal, moon: (typeof surveyMoons)[number]) {
  const fare = jumpCost(1, f.outfit, f.merit).fuelKg
  const action =
    j.resources >= drivePrices[0]!.resources
      ? 'Scan'
      : surveyStatus(j, moon.id) === 'scan'
        ? 'Scan and collect dust'
        : 'Collect dust'
  return `Fly to… → ${moon.name}. Only go if two fares remain (${fuelLabel(fare)} each). ${action} for Jump drive 1, then jump out and back to Sol.`
}

const roundFirst = 'Autopilot → Change altitude, then Earth'

/** Whether Fly to would leave from this orbit without rounding it out first. */
function canDepart({ primary, orbit, reliefBound }: Flight) {
  const { body } = primary
  const hazard = body.radius + Math.max(body.atmosphere?.top ?? 0, reliefBound ?? 0)
  return !departureProblem(primary, orbit, hazard, floorRadius(body, null))
}

function backToEarth(f: Flight, j: Journal, range: number, status: SurveyStatus) {
  const { primary, target, orbit, ship, station } = f
  const { id, parentId } = primary.body
  if (station?.docked) return 'Service ship → Depart → Move clear'
  if (station?.selected) return 'Close station controls to navigate'
  const { throttle, strafe, lift, surge, pitch, yaw, roll } = f.controls
  const hasFuel = ship.fuel > 0 && ship.deltaV > 0
  if (throttle > 0 && hasFuel) return thrustHint(f)
  if (strafe || lift || surge) return 'Check velocity after translation'
  if (pitch || yaw || roll) return 'Release controls to navigate'
  if (f.nodes.length && forecastEnd(f)) return hasFuel ? nodeHint(f) : 'Check fuel reserve'
  // On a solar coast or an approach, the selected destination may still
  // be within reach. A reload disarms Autopilot without cancelling the trip.
  if (id === 'sun' || !orbit?.apoapsis || orbit.apoapsis >= primary.soi)
    return hasFuel ? 'Autopilot · Review course in Fly to…' : 'Check fuel reserve'
  if (ship.fuel < 1800 && portIds.some((port) => id === port))
    return 'Low fuel · Flights → Space stations'
  // Only the flight computer can price a departure. In the inner system
  // a serviced ship can often fly directly. Check the quote before flying.
  if (!considerDetour(f)) {
    if (parentId !== 'sun') return 'Return to the parent planet'
    if (id === 'mars' && ship.fuel < 9000) return 'Check fuel · Flights → Space stations'
    if (!hasFuel) return 'Check fuel reserve'
    if (target?.body.id === 'earth' && !canDepart(f)) return roundFirst
    return target?.body.id === 'earth' ? 'Check Autopilot → Fly to… → Earth' : 'Target Earth'
  }

  const via = returnViaStar(f, j, status)
  if (via === 'jump') {
    if (j.cooldown > 0) return 'Drive cooling · Wait in flight'
    if (f.warp !== 1 || f.rails) return 'Coast at 1× before jumping'
    return 'Maps → Galaxy · Jump to another star → Sol'
  }
  if (typeof via === 'number') return 'Flights → Upgrades → Jump drive ' + (j.upgrades.jump + 1)
  if (via === 'trade') {
    if (tradeCourse(f)) return 'Autopilot · Review course in Fly to…'
    if (fareLevel(f, j, 2) !== 1)
      return 'Upgrades · Trade ' + driveTrade(j)!.item + ' before scanning'
    return 'Flights → Upgrades · Trade for jump drive'
  }
  if (via === 'scan' || via === 'dust') {
    const scan = via === 'scan'
    if (target?.body.id !== id)
      return scan ? 'Target ' + primary.body.name + ' → Scan' : 'Target this world → Collect dust'
    if (f.altitude > (scan ? range : dustRange(primary.body)))
      return scan ? 'Scan near periapsis' : 'Collect dust near periapsis'
    return scan ? 'Scan for jump drive data' : 'Collect dust for the jump drive'
  }
  if (id === 'jupiter') {
    const detour = jupiterDetour(f, j)
    if (detour === 'fuel') return 'Low fuel · Flights → Space stations'
    if (detour === 'lift') return 'Space stations · Check Stormwatch lift'
    return detour ? 'Check Autopilot → Fly to… → ' + detour.name : 'Check saved flights'
  }
  if (id === 'saturn')
    return ship.fuel < 9000
      ? 'Check fuel · Flights → Space stations'
      : 'Autopilot · Check a stop at Jupiter'
  return ship.fuel >= 1800 && ship.deltaV > 0
    ? 'Review routes · Autopilot → Fly to…'
    : 'No station · Check saved flights'
}

export function instruction(
  goal: string,
  f: Flight,
  journal: Journal,
  status: SurveyStatus,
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
  if (id !== 'earth' && id !== 'moon') return backToEarth(f, journal, range, status)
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
  if (goal === moonScan && local && captured && journal.upgrades.shield && driveTrade(journal)) {
    const course = beforeTrade(f, journal)
    if (typeof course === 'number') return checkDust
    if (course === 'station') return 'Low fuel · Flights → Space stations'
  }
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
  if (!forecast && !f.nodes.length && hasFuel && belowMoon)
    return canDepart(f) ? 'Autopilot → Fly to… → Moon' : 'Autopilot → Change altitude, then Moon'
  // Nothing brings a ship parked at the Moon home by itself. Quotes from
  // there fit in half a tank, below which fuelStation suggests service.
  if (!forecast && !f.nodes.length && destination === 'earth' && captured)
    return ship.fuel < 9000
      ? 'Check fuel · Flights → Space stations'
      : canDepart(f)
        ? 'Autopilot → Fly to… → Earth'
        : roundFirst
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
