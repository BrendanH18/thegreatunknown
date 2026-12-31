import {
  arrivalHeight,
  farSide,
  floorRadius,
  jumpArrival,
  parkingRadius,
} from '../autopilot/orbits'
import { leastTransfer } from '../autopilot/route'
import { accelerationOf, climbCost, visit, visitCost } from '../autopilot/surfaceThrust'
import type { Body, Flight, Journal, Mission, MissionProof, MissionScene } from '../core/contracts'
import { baselineDegrees, climbSteps } from '../core/missions'
import { portIds } from '../core/ports'
import { airSample, dragFactor, evaluateAir } from '../physics/air'
import { bearingSite } from '../physics/bearingPlan'
import { aside, cross, inner, norm, times } from '../physics/vectors'
import { rotate } from '../ship/attitude'
import { engineExhaust, thrust } from '../ship/burn'
import {
  ascentEstimate,
  ascentGoal,
  ascentStartSpeed,
  assistedAir,
  canPointAscent,
  canStartAscent,
} from '../ship/landingAscent'
import { remainingEvents } from './journalCapacity'
import { needsSurveyTurn, turnAdvice } from './missionBearing'
import { groundDrift, separation } from './missionOrbit'
import { jumpCost } from './payload'
import { driveTrade, price, upgradeNames } from './upgradeCosts'
import { journalLimit } from './validation'

const tankKg = 18_000
const bestLevel = 3

// Match To orbit's fuel check. Total speed counts towards the energy
// minimum, but only motion along the launch heading buys orbital speed.
export function canAffordAscent(flight: Flight, up = 0) {
  const { primary, ship } = flight
  const { body } = primary
  const floor = floorRadius(body, null)
  // Higher coasts can pass even the target orbit. Price from the
  // highest legal starting radius there, never a negative climb.
  const r = Math.min(norm(ship.position), floor)
  const gravity = body.mu / (r * r)
  const full = accelerationOf(ship)
  const speed = norm(ship.velocity)
  if (full <= gravity || (body.atmosphere?.density ?? 0) > assistedAir) return false
  if (ship.deltaV + speed < Math.sqrt(body.mu * (2 / r - 1 / floor))) return false
  const goal = ascentGoal(body, floor, farSide(flight, primary))
  const east = cross(body.pole, ship.position)
  const length = norm(east)
  const sign = body.spinRate < 0 ? -1 : 1
  const forward = length > 0 ? (sign * inner(ship.velocity, east)) / length : 0
  return (
    goal >= floor + 5_000 &&
    ship.deltaV >= ascentEstimate(body, r, goal, gravity, up, forward, full).need
  )
}

/** Cosine of the angle between the hull and straight up. */
function leaning({ attitude, position }: Flight['ship']) {
  const nose = { x: 0, y: 0, z: -1 }
  rotate(attitude, nose, nose)
  return inner(nose, position) / norm(position)
}

/** What the pilot must do before To orbit will take over with this fuel. */
export function ascentStep(flight: Flight, up: number) {
  // A fast fall has to stop first, whatever the climb then costs.
  if (!canAffordAscent(flight, Math.max(up, -ascentStartSpeed))) return
  const { primary, ship } = flight
  const { body } = primary
  const r = norm(ship.position)
  const floor = floorRadius(body, null)
  const drift = groundDrift(flight, up)
  // Well on its way sideways, or high up, a planned burn costs less.
  if (drift > 4 * ascentStartSpeed || r > floor + 10_000) return
  if (!canPointAscent(leaning(ship), ship.angularVelocity))
    return 'Landing controls → Level, then ' + climbSteps.ascend
  if (canStartAscent(r, floor, up, drift)) return climbSteps.ascend + ' · Clear the terrain'
  if (r > floor)
    return `Coast below ${Math.floor((floor - body.radius) / 1000)} km, then ${climbSteps.ascend}`
  return up > 0 && drift <= ascentStartSpeed
    ? `Slow to ${ascentStartSpeed} m/s, then ${climbSteps.ascend}`
    : 'Rate → Zero rates, then ' + climbSteps.ascend
}

function surveyAction(
  { flight, journal }: MissionScene,
  mission: Mission,
  next: MissionProof['type'],
  here: boolean,
) {
  if (next === 'dust' && here) return 'Collect'
  if (next !== 'discover' || !remainingEvents(journal)) return
  // A voyage names its home world until the first discovery abroad.
  if (mission.kind === 'voyage')
    return flight.sources[0]?.body.id !== mission.systemId ? 'Scan if new' : undefined
  if (here) return 'Scan'
}

// Repeat readings require free flight. A short hover can finish a local
// reading on an airless world, but cannot create the second bearing.
function localReading(flight: Flight, mission: Mission) {
  if (flight.primary.body.atmosphere || flight.ship.heat >= 1) return false
  if (mission.kind !== 'baseline') return true
  const first = mission.proofs[0]
  if (first?.type !== 'reading') return false
  return separation(flight, first) >= baselineDegrees
}

// Allow for a +10 m/s Rate climb, stopping, using the scanner and coming
// back via local Approach and Settle. A slow descent all the way at −0.5
// would spend most of the tank hovering.
function canHop(flight: Flight, gap: number) {
  const g = flight.primary.body.mu / norm(flight.ship.position) ** 2
  const peak = gap + 10 ** 2 / (2 * g)
  return (
    peak < 5000 &&
    accelerationOf(flight.ship) > g &&
    flight.ship.deltaV >= 10 + g * (gap / 10 + 55) + 2 * Math.sqrt(2 * g * peak)
  )
}

function openHeight({ primary, reliefBound }: Flight) {
  // Both Service and the actual jump require a checkpoint above high terrain.
  return Math.max(primary.body.atmosphere?.top ?? 0, reliefBound ?? 0)
}

function cutSpeed(flight: Flight) {
  const { body } = flight.primary
  // Earth reaches this speed only after climbing through most of the air.
  if (body.id === 'earth') return 1200
  const g = body.mu / body.radius ** 2
  const rise = openHeight(flight) + 1000 - Math.min(flight.altitude, 0)
  return 100 * Math.ceil(Math.sqrt(2 * g * rise) / 100)
}

/** Cut speed for a refuel and To orbit, which won't start far above the
 * terrain. Aim the coast between the two. The ship gets lighter on the way, so
 * fly the rest of the burn. The board then quotes what the live cue will say. */
function serviceSpeed(flight: Flight, engine: number) {
  const { primary, altitude, ship } = flight
  const { mu, radius } = primary.body
  const open = radius + openHeight(flight)
  const top = open + 0.5 * (floorRadius(primary.body, null) - open)
  const rate = thrust / engineExhaust(engine)
  let mass = ship.dryMass + ship.fuel
  let r = radius + altitude
  let up = ship.landed ? 0 : Math.max(0, climbSpeed(flight) ?? 0)
  // Energy still missing for the coast. Interpolate the last step, or the cue
  // would jump between two speeds as the start of the steps moves.
  let missing = mu / r - mu / top - up ** 2 / 2
  // Fast enough already, so the cue is due.
  if (missing <= 0) return 10 * Math.floor(up / 10)
  while (missing > 0) {
    const spare = thrust / mass - mu / r ** 2
    if (spare <= 0 || mass <= ship.dryMass) return cutSpeed(flight)
    r += up / 2 + spare / 8
    up += spare / 2
    mass -= rate / 2
    const left = mu / r - mu / top - up ** 2 / 2
    if (left <= 0) up += ((spare / 2) * left) / (missing - left)
    missing = left
  }
  return 10 * Math.ceil(up / 10)
}

function upLabel(speed: number) {
  return speed >= 1000 ? (speed / 1000).toFixed(3) + ' km/s' : speed + ' m/s'
}

// Three seconds to react plus one display refresh and input latency.
const cutDelay = 3.25

// Drag in thick air can empty the tank at full throttle. Stay near half as
// much thrust again as a full ship weighs until the air is thin enough.
function gentleClimb({ primary, ship }: Flight) {
  const { atmosphere, mu, radius } = primary.body
  if (!atmosphere || atmosphere.density <= assistedAir) return
  const weight = ((ship.dryMass + tankKg) * mu) / (radius * radius)
  const throttle = Math.round((150 * weight) / thrust) / 100
  if (throttle >= 1) return
  const thin = atmosphere.scaleHeight * Math.log(atmosphere.density / assistedAir)
  return { throttle, height: Math.ceil(thin / 10_000) * 10_000 }
}

export function gentleLabel({ throttle, height }: NonNullable<ReturnType<typeof gentleClimb>>) {
  return `Throttle ${Math.round(throttle * 100)}% to ${height / 1000} km`
}

// Whether the gentle start saves fuel is settled on the pads. Later on, full
// throttle can look affordable again while drag still wastes most of it.
const gentleStarts = new WeakMap<Body, (boolean | undefined)[]>()

export function climbSchedule(scene: MissionScene, engine = scene.journal.upgrades.engine) {
  const { flight } = scene
  const gentle = gentleClimb(flight)
  if (!gentle) return
  const { body } = flight.primary
  const known = gentleStarts.get(body) ?? []
  if (known[engine] === undefined) {
    const start = onPads(scene, tankKg)
    const speed = cutSpeed(start.flight)
    known[engine] =
      boostFuel(start, speed, 3, false, engine, gentle) > boostFuel(start, speed, 3, false, engine)
    gentleStarts.set(body, known)
  }
  return known[engine] ? gentle : undefined
}

/** Fuel left above the air after the cheaper Level climb. Negative if it never gets there. */
function levelClimb(
  scene: MissionScene,
  speed: number,
  up: number,
  paid: boolean,
  engine = scene.journal.upgrades.engine,
) {
  const gentle = climbSchedule(scene, engine)
  const { ship, primary, altitude } = scene.flight
  // A hint repeats this climb several times a second from the same pads.
  const key = [ship.dryMass, ship.fuel, ship.landed, altitude, speed, up].join()
  const { body } = primary
  const slot = 2 * engine + (paid ? 1 : 0)
  const known = climbs[slot]
  if (known?.body === body && known.key === key) return known
  const left = boostFuel(scene, speed, up, paid, engine, gentle)
  return (climbs[slot] = { body, key, left, gentle })
}

// Generated body ids repeat between seeds, so remember the body itself.
const climbs: {
  body: Body
  key: string
  left: number
  gentle: ReturnType<typeof gentleClimb>
}[] = []

// Estimate a vertical Level burn at full throttle, then coast. Sample along
// the pole for zero wind and no help from rotation. One-second steps only
// price the instruction, including drag, a short Rate launch and time to Cut.
// Price the climb once for all possible fares. A negative balance rules
// out the manoeuvre even without reserving fuel for a jump.
function boostFuel(
  { flight, journal }: MissionScene,
  speed: number,
  up = 3,
  paid = false,
  engine = journal.upgrades.engine,
  gentle?: ReturnType<typeof gentleClimb>,
) {
  const { ship, primary, altitude } = flight
  const { body } = primary
  const { pole, mu, radius } = body
  let r = radius + altitude
  const g = mu / (r * r)
  if (accelerationOf(ship) <= g) return -1
  const exhaust = engineExhaust(engine)
  const rate = thrust / exhaust
  const allowance = rate * (paid ? cutDelay : 1)
  let mass = ship.dryMass + ship.fuel
  if (ship.landed) mass *= Math.exp(-(3 + 6 * g) / exhaust)
  const air = airSample()
  const trial = { position: { ...pole }, velocity: { ...pole } }
  let cut = false
  const goal = radius + openHeight(flight)
  for (let second = 0; second < (gentle ? 3000 : 600) && up > 0; second++) {
    if (up >= speed) cut = true
    if (cut && r >= goal) return mass - ship.dryMass - allowance
    const share = cut ? 0 : gentle && r - radius < gentle.height ? gentle.throttle : 1
    const burn = rate * share
    if (body.atmosphere) {
      const { position: p, velocity: v } = trial
      p.x = pole.x * r
      p.y = pole.y * r
      p.z = pole.z * r
      v.x = pole.x * up
      v.y = pole.y * up
      v.z = pole.z * up
      evaluateAir(body, trial, mass, air)
    }
    // Price only the fraction of the last second needed to reach the
    // cue. Rounding up a whole second on every update makes a marginal
    // reserve appear and disappear while the engine burns continuously.
    const change = (share * thrust) / mass - mu / (r * r) - air.dragRate * up
    const dt = paid && !cut && up + change >= speed ? (speed - up) / change : 1
    r += dt * (up + (change * dt) / 2)
    up += change * dt
    mass -= burn * dt
    if (mass < ship.dryMass + allowance) return -1
  }
  return -1
}

interface ReturnRoute {
  /** `service` is a Sandbox stop above the ground, then the rest of the way to
   * orbit. `jump` arrives back at this world. `none` when nothing works. */
  via: 'orbit' | 'jump' | 'service' | 'none'
  /** Lowest engine and drive levels that fit. */
  engine: number
  drive: number
  /** A full tank would do. The fuel aboard won't. */
  refuel?: boolean
  /** The usual estimate says no, but no bound rules it out. */
  tight?: boolean
  /** Sandbox only: takes another refuel while braking for the landing or on
   * the flight back from the return jump. */
  far?: 'landing' | 'flight' | false
  gentle?: ReturnType<typeof gentleClimb>
}

/** The same ship at rest on the ground. Below a low approach that is the
 * site underneath. An orbit can still choose one, so take the equator. */
function onPads(
  scene: MissionScene,
  fuel: number,
  engine = scene.journal.upgrades.engine,
): MissionScene {
  const { flight } = scene
  const { ship, primary } = flight
  const { pole, radius, spinRate } = primary.body
  const site = ship.position
  const low = isLow(flight)
  const altitude = low ? flight.altitude - gapBelow(flight) : 0
  const position = low ? times(site, (radius + altitude) / norm(site)) : times(aside(pole), radius)
  const velocity = times(cross(pole, position), spinRate)
  const deltaV = engineExhaust(engine) * Math.log1p(fuel / ship.dryMass)
  const parked = { ...ship, landed: true, fuel, deltaV, position, velocity }
  return { ...scene, flight: { ...flight, ship: parked, altitude } }
}

export function aboveGround(flight: Flight) {
  return !flight.ship.landed && flight.altitude > openHeight(flight) && !flight.density
}

/** On the way down rather than in orbit or above the terrain. */
function isLow(flight: Flight) {
  return !aboveGround(flight) && flight.orbit.periapsis < flight.primary.body.radius
}

function gapBelow({ clearance, altitude }: Flight) {
  return Math.max(0, clearance ?? altitude)
}

/** Delta-v for the rest of a low approach: the present speed, the fall and
 * the hover on the way down. All of it runs out at touchdown. */
function finalApproach(flight: Flight) {
  const { primary, ship } = flight
  const r = norm(ship.position)
  const g = primary.body.mu / (r * r)
  const up = inner(ship.position, ship.velocity) / r
  const gap = gapBelow(flight)
  // The last metres go by at 0.5 m/s.
  return (
    Math.hypot(up, groundDrift(flight, up), Math.sqrt(2 * g * gap)) + g * Math.min(visit, gap / 0.5)
  )
}

/** Whether a serviced ship can reach orbit from the top of a Level climb. */
function canFinishAloft(scene: MissionScene, engine = scene.journal.upgrades.engine) {
  const { flight } = scene
  const { primary, ship } = flight
  const { body } = primary
  const r = body.radius + openHeight(flight)
  const deltaV = engineExhaust(engine) * Math.log1p(tankKg / ship.dryMass)
  // To orbit won't work in thick air. A sideways burn near the top can,
  // on a world light enough for the coast to outlast it.
  if ((body.atmosphere?.density ?? 0) > assistedAir)
    return (
      deltaV > 2 * Math.sqrt(body.mu / r) &&
      thrust / (ship.dryMass + tankKg) > (4 * body.mu) / r ** 2
    )
  const { pole } = body
  const position = { x: pole.x * r, y: pole.y * r, z: pole.z * r }
  const velocity = { x: 0, y: 0, z: 0 }
  const full = { ...ship, landed: false, fuel: tankKg, deltaV, position, velocity }
  return canAffordAscent({ ...flight, ship: full })
}

/** Whether the way home is a Sandbox refuel near the top of the climb. Where a
 * jump arrives back here, the pilot can take that instead. */
function finishesAloft(scene: MissionScene, engine = scene.journal.upgrades.engine) {
  const { sources, primary } = scene.flight
  return (
    scene.journal.mode === 'sandbox' &&
    jumpArrival(sources)?.body.id !== primary.body.id &&
    canFinishAloft(scene, engine)
  )
}

/** The same, or a finish by hand that takes less than a full tank at best. */
function servedAloft(scene: MissionScene) {
  if (finishesAloft(scene)) return true
  const { flight, journal } = scene
  const { primary, ship } = flight
  const { body } = primary
  const r = body.radius + openHeight(flight)
  const deltaV = engineExhaust(journal.upgrades.engine) * Math.log1p(tankKg / ship.dryMass)
  return (
    journal.mode === 'sandbox' &&
    (body.atmosphere?.density ?? 0) <= assistedAir &&
    deltaV > Math.sqrt(body.mu / r) - Math.abs(body.spinRate) * r &&
    !jumpLeadsBack(scene)
  )
}

/** Where to cut a vertical climb. To orbit can't start in thick air, so a
 * coast there has no upper limit. */
function climbTarget(scene: MissionScene, aloft: boolean) {
  const { flight } = scene
  const dense = (flight.primary.body.atmosphere?.density ?? 0) > assistedAir
  return aloft && !dense ? serviceSpeed(flight, scene.journal.upgrades.engine) : cutSpeed(flight)
}

/** Highest level this pilot can pay for now. */
function affordable({ upgrades, data, resources }: Journal, item: 'engine' | 'jump') {
  let level = upgrades[item]
  for (; level < bestLevel; level++) {
    const cost = price(item, level + 1)
    data -= cost.data
    resources -= cost.resources
    if (data < 0 || resources < 0) break
  }
  return level
}

/** The usual estimate for leaving again with this fuel, after landing if the
 * ship still has to. Descend prices the same visit from orbit. */
function routeWith(scene: MissionScene, fuel: number, refuelled = false): ReturnRoute | undefined {
  const { flight, journal } = scene
  const { primary, ship } = flight
  const { body } = primary
  const { mu, radius, atmosphere } = body
  const { dryMass } = ship
  const grounded = ship.landed
  const low = !grounded && !refuelled && isLow(flight)
  const dense = (atmosphere?.density ?? 0) > assistedAir
  const g = mu / (radius * radius)
  const parking = parkingRadius(primary, null) ?? floorRadius(body, null)
  // Air slows an unpowered descent to its terminal speed.
  const drag = atmosphere ? dragFactor(atmosphere.density, 1) : 0
  const terminal = drag ? Math.sqrt(((dryMass + fuel) * g) / drag) : Infinity
  // Rule a landing from orbit out only on its ideal cost, helped by the
  // world's spin. A low approach is already close enough to price in full.
  const top = radius + openHeight(flight)
  const ideal = Math.max(0, Math.sqrt(mu / top) - Math.abs(body.spinRate) * top)
  const brake = low ? finalApproach(flight) : Math.min(terminal, ideal)
  const speed = Math.min(terminal, Math.sqrt(mu * (2 / radius - 1 / parking)))
  const full = thrust / dryMass
  const need = low
    ? brake + climbCost(mu, radius, parking, 0, 0, full)
    : grounded
      ? climbCost(mu, radius, parking, 0, 0, full)
      : visitCost(mu, radius, parking, speed, full)
  // Where To orbit has no room, the climb to a survey course is all there is
  // to pay. Elsewhere To orbit prices the launch itself.
  const assisted = !needsSurveyTurn(flight)
  const { engine: fitted, jump } = journal.upgrades
  const sandbox = journal.mode === 'sandbox'
  // Upgrades can be bought on the pads, but not earned there.
  const engines = grounded ? affordable(journal, 'engine') : bestLevel
  for (let engine = fitted; engine <= engines; engine++) {
    const exhaust = engineExhaust(engine)
    const landed = grounded ? fuel : (dryMass + fuel) * Math.exp(-brake / exhaust) - dryMass
    if (landed <= 0) continue
    const start = onPads(scene, landed, engine)
    const enough = low || grounded || need <= exhaust * Math.log1p(fuel / dryMass)
    if (
      !dense &&
      (assisted
        ? enough && canAffordAscent(start.flight)
        : need <= exhaust * Math.log1p(fuel / dryMass))
    )
      return { via: 'orbit', engine, drive: jump }
    const aloft = finishesAloft(scene, engine)
    const { left, gentle } = levelClimb(start, climbTarget(start, aloft), 3, false, engine)
    if (left < 0) continue
    if (aloft) return { via: 'service', engine, drive: jump, gentle }
    for (let drive = jump || 1; drive <= bestLevel; drive++) {
      const spare = left - 2 * jumpCost(drive, scene.shipLog.outfit, scene.merit).fuelKg
      if ((!sandbox && spare < 0) || !jumpReturns(scene, engine, spare)) continue
      if (grounded && drive > jump && !driveAdvice(scene, 2, left, driveTrade(journal))) break
      return { via: 'jump', engine, drive, gentle }
    }
  }
}

/** Delta-v no pilot can do without, to rise clear of the terrain and air or to
 * stay there in orbit, from one impulse at radius `low`. `up` is speed already
 * gained and `spin` the ground's own. Spin counts in full towards an orbit but
 * barely lifts a climb. Air costs at least the best trade between weight and
 * drag. Real climbs cost more. Use it to rule a way out, never to promise one. */
function leastClimb(
  { primary, ship, reliefBound }: Flight,
  fuel: number,
  low: number,
  up: number,
  spin: number,
  orbit: boolean,
) {
  const { mu, radius, atmosphere } = primary.body
  const top = radius + Math.max(atmosphere?.top ?? 0, reliefBound ?? 0)
  const lift = Math.max(0, (top / low) ** 2 - 1)
  const vacuum = orbit
    ? Math.sqrt(mu * (2 / low - 1 / top)) - spin
    : Math.sqrt(Math.max(0, 2 * mu * (1 / low - 1 / top) - lift * spin ** 2))
  let air = 0
  if (atmosphere) {
    const { density, scaleHeight } = atmosphere
    const heavy = ship.dryMass + fuel
    const best = Math.sqrt(((mu / top ** 2) * dragFactor(density, 1)) / heavy)
    const thin = (h: number) => Math.exp(-h / (2 * scaleHeight))
    air =
      4 * scaleHeight * best * Math.max(0, thin(Math.max(0, low - radius)) - thin(atmosphere.top))
  }
  return Math.max(0, vacuum - up, air - up)
}

/** Whether one tank covers the braking from orbit by hand and the climb back to
 * a refuel above the terrain. */
function landsOnOneTank(scene: MissionScene, fuel: number, engine: number) {
  const { primary, ship } = scene.flight
  const { mu, radius, spinRate } = primary.body
  const exhaust = engineExhaust(engine)
  const orbit = radius + openHeight(scene.flight) + 5000
  // Braking is a climb to orbit in reverse. It ends with a light ship.
  const cost = climbCost(mu, radius, orbit, 0, Math.abs(spinRate) * radius, thrust / ship.dryMass)
  const landed = (ship.dryMass + fuel) * Math.exp(-cost / exhaust) - ship.dryMass
  if (landed <= 0) return false
  const start = onPads(scene, landed, engine)
  return levelClimb(start, serviceSpeed(start.flight, engine), 3, false, engine).left >= 0
}

/** Any way back that no bound rules out, after landing unless `aloft`. */
function barely(scene: MissionScene, fuel: number, aloft = false): ReturnRoute | undefined {
  const { flight, journal, shipLog, merit } = scene
  const { ship, primary } = flight
  const { mu, radius, spinRate, atmosphere } = primary.body
  const { engine: fitted, jump } = journal.upgrades
  const r = norm(ship.position)
  const lands = !ship.landed && !aloft
  // The pads or the site below a low approach, however high. An orbit can
  // still choose one, so take the mean surface.
  const site = lands ? (isLow(flight) ? r - gapBelow(flight) : Math.min(radius, r)) : r
  const falling = Math.sqrt(norm(ship.velocity) ** 2 + Math.max(0, 2 * mu * (1 / site - 1 / r)))
  const spin = Math.abs(spinRate) * site
  const grounded = lands || ship.landed
  const up = grounded ? 0 : falling
  const side = grounded ? spin : 0
  const sandbox = journal.mode === 'sandbox'
  // Sandbox can refuel while braking, down to the top of the terrain. Only the
  // fall from there has to come out of the last tank.
  const high = sandbox && lands && aboveGround(flight)
  const last = high ? Math.sqrt(2 * mu * (1 / site - 1 / (radius + openHeight(flight)))) : falling
  const brake = lands && !atmosphere ? Math.max(0, last - (high ? 0 : spin)) : 0
  const whole = lands && !atmosphere ? Math.max(0, falling - spin) : 0
  const dense = (atmosphere?.density ?? 0) > assistedAir
  // Upgrades can be bought on the pads, but not earned there.
  const bought = ship.landed || aloft
  const engines = bought ? affordable(journal, 'engine') : bestLevel
  const drive = Math.max(jump, bought ? affordable(journal, 'jump') : bestLevel)
  const fare = drive ? jumpCost(drive, shipLog.outfit, merit).fuelKg : Infinity
  for (let engine = fitted; engine <= engines; engine++) {
    const exhaust = engineExhaust(engine)
    const have = exhaust * Math.log1p(fuel / ship.dryMass) - brake
    const route = { engine, drive: jump, tight: true, gentle: gentleClimb(flight) }
    const orbits = have >= leastClimb(flight, fuel, site, up, side, true)
    // Service on the way up is always the easier half of a Sandbox climb.
    if (orbits && !dense && !sandbox) return { ...route, via: 'orbit' }
    const climb = leastClimb(flight, fuel, site, up, side, false)
    if (have < climb) continue
    if (sandbox) {
      const once = have + brake - whole >= climb
      if (servedAloft(scene)) {
        const lands = !high || (once && landsOnOneTank(scene, fuel, engine))
        return { ...route, via: 'service', far: !lands && 'landing' }
      }
      const back = jumpReturns(scene, bestLevel, tankKg, idealMargin)
      return { ...route, via: 'jump', far: !once ? 'landing' : !back && 'flight' }
    }
    const left = (ship.dryMass + fuel) * Math.exp(-(brake + climb) / exhaust) - ship.dryMass
    if (left >= fare && jumpReturns(scene, bestLevel, tankKg, idealMargin))
      return { ...route, drive, via: 'jump' }
    if (orbits) return { ...route, via: 'orbit' }
  }
}

/** Most fuel a ship can bring here from a service stop. Stations in Sol orbit
 * within six planetary radii. Only thick air is worth the calculation. */
function bestTank({ sources, primary, ship }: Flight) {
  const parking = parkingRadius(primary, null)
  if (!parking || (primary.body.atmosphere?.density ?? 0) <= assistedAir) return tankKg
  if (sources[0]?.body.id !== 'sun' || portIds.some((id) => id === primary.body.id)) return tankKg
  const cost = sources
    .filter((from) => portIds.some((id) => id === from.body.id))
    .map((from) => leastTransfer(sources, from, primary, 6 * from.body.radius, parking))
  const wet = (ship.dryMass + tankKg) * Math.exp(-Math.min(...cost) / engineExhaust(bestLevel))
  return Math.max(0, wet - ship.dryMass)
}

/** How a ship can come back from the ground here. The usual estimate comes
 * first. Where it fails, only a bound no pilot can beat gives `none`. */
export function returnRoute(scene: MissionScene): ReturnRoute {
  const { flight, journal } = scene
  const { ship } = flight
  const { body } = flight.primary
  const none: ReturnRoute = { via: 'none', engine: 0, drive: 0 }
  const sandbox = journal.mode === 'sandbox'
  const sol = flight.sources[0]?.body.id === 'sun'
  const clear = aboveGround(flight)
  const service = clear && (sandbox || (sol && portIds.some((id) => id === body.id)))
  const aboard = service ? tankKg : Math.min(tankKg, ship.fuel)
  const route = routeWith(scene, aboard, service && ship.fuel < tankKg)
  // Another tank is easier to come by than another engine.
  const easy = (way?: ReturnRoute) => way?.via === 'orbit' && way.engine === journal.upgrades.engine
  if (easy(route)) return route!
  // Nothing on the ground refills the tank. Elsewhere the pilot can refuel and
  // come back, once a low approach has climbed away.
  const up = inner(ship.position, ship.velocity) / norm(ship.position)
  const away = !ship.landed && (sandbox || sol || journal.upgrades.jump > 0)
  const tank = !away ? 0 : sandbox ? tankKg : bestTank(flight)
  if (tank > aboard && (sandbox || sol)) {
    const leaves =
      clear ||
      canAffordAscent(flight, up) ||
      (sandbox && levelClimb(scene, cutSpeed(flight), Math.max(3, up), false).left >= 0)
    const full = leaves ? routeWith(scene, tank, true) : undefined
    if (full && (easy(full) || !route)) return { ...full, refuel: true }
  }
  if (route) return route
  const now = barely(scene, aboard)
  if (now || !(tank > aboard) || !(clear || barely(scene, aboard, true))) return now ?? none
  const later = barely(scene, tank)
  return later ? { ...later, refuel: true } : none
}

const turnGap = 100
const handStart = 30
const coastHeight = 40_000
const coastTilt = 85

/** The way the ground moves, which the panel shows as Drift. */
function turnWay({ primary }: Flight) {
  return primary.body.spinRate < 0 ? 'west' : 'east'
}

/** Tilt that carries the ship's weight at full throttle, times `lift`. */
function holdingTilt({ primary, ship }: Flight, fuel: number, lift = 1) {
  const share =
    (lift * primary.body.mu * (ship.dryMass + fuel)) / (primary.body.radius ** 2 * thrust)
  return 5 * Math.round((Math.acos(Math.min(1, share)) * 36) / Math.PI)
}

/** Orbit by hand for a pilot who only has the panel to go by. Sandbox starts
 * above the terrain with a full tank. Elsewhere the ship is light by now, so a
 * coast to the top saves the fuel for holding it up. */
export function handRule(scene: MissionScene) {
  const { flight, journal } = scene
  const way = turnWay(flight)
  const keys = 'Stop each turn with the opposite control. Stop rotation brings the ship upright. '
  if (journal.mode === 'sandbox')
    return (
      `In Landing controls choose Manual and full throttle, nose ${way} at Tilt ${holdingTilt(flight, tankKg)}°. ` +
      keys +
      'Keep Up between 0 and +20 m/s. Raise the nose a little below that and lower it above, never past Tilt 90°. ' +
      `If fuel runs low, cut thrust and refuel above ${openHeight(flight) / 1000} km. Stop when the guide says File report.`
    )
  return (
    `At Pad gap ${turnGap} m choose Manual and Tilt ${holdingTilt(flight, flight.ship.fuel, 1.25)}° ${way}. ` +
    keys +
    `When the guide says Cut, turn to Tilt ${coastTilt}° and coast to the top. There use full throttle and keep Up between 0 and +20 m/s with the nose. Stop when the guide says File report.`
  )
}

/** Under thrust with the nose well over, or already moving over the ground. */
function burningSideways(flight: Flight) {
  const { ship, controls } = flight
  if (!controls.throttle) return false
  const up = inner(ship.position, ship.velocity) / norm(ship.position)
  return leaning(ship) < 0.9 || groundDrift(flight, up) > ascentStartSpeed
}

/** Whether a Sandbox ship above the terrain should refuel before it goes on.
 * Until the burn sideways starts, a full tank is always better. */
export function wantsTank(flight: Flight) {
  const { primary, ship, controls } = flight
  const circular = Math.sqrt(primary.body.mu / norm(ship.position))
  const speed = norm(ship.velocity)
  const missing = circular - speed
  // Close to the end of the tank, and it won't finish the climb.
  if (ship.fuel < 500 || (ship.fuel < 2000 && ship.deltaV < 1.5 * missing)) return true
  if (burningSideways(flight)) return false
  return (
    (speed < circular / 4 || ship.deltaV < missing) &&
    ship.fuel < (controls.throttle ? 17_000 : 17_900)
  )
}

/** The next part of that climb. `undefined` where To orbit or a refuel is next. */
export function handHint(scene: MissionScene) {
  const { flight, journal, landingOpen } = scene
  const { primary, ship, orbit, altitude, controls } = flight
  const { body } = primary
  if ((body.atmosphere?.density ?? 0) > assistedAir || needsSurveyTurn(flight)) return
  const r = norm(ship.position)
  const up = inner(ship.position, ship.velocity) / r
  if (ship.landed) return
  const burning = burningSideways(flight)
  if (!burning && ascentStep(flight, up)) return
  const way = turnWay(flight)
  const nose = 'Nose ' + way
  const hold = landingOpen
    ? `${burning ? '' : 'Full throttle · '}${nose} · Up 0 to +20 m/s`
    : 'Landing controls → Manual · ' + nose
  if (journal.mode === 'sandbox') {
    if (canFinishAloft(scene) || !servedAloft(scene)) return
    const moving = groundDrift(flight, up) > ascentStartSpeed
    if (aboveGround(flight) ? wantsTank(flight) : !moving) return
    // Tipping over while still rising fast tempts a pilot to point at the ground.
    // Up also rises a little between full throttle and the turn.
    const most = (controls.throttle ? 2 : 1) * handStart
    return !burning && !moving && up > most ? `Coast until Up is below ${handStart} m/s` : hold
  }
  const top = orbit.apoapsis ?? Infinity
  if (top > body.radius + 4 * coastHeight || canAffordAscent(flight, up)) return
  if (ship.deltaV + norm(ship.velocity) < Math.sqrt(body.mu / r)) return
  // Up rises a little while the nose comes over. That is no reason to cut again.
  if (altitude > openHeight(flight) && up <= (burning ? 4 : 1) * handStart) return hold
  if (top >= body.radius + coastHeight)
    return controls.throttle
      ? 'Cut thrust · Coast to the top'
      : `Coast to the top · Tilt ${coastTilt}° ${way}`
  return gapBelow(flight) < turnGap
    ? `Level · Full throttle to Pad gap ${turnGap} m`
    : `Tilt ${holdingTilt(flight, ship.fuel, 1.25)}° ${way} · Full throttle`
}

/** What to do once a return jump has arrived at another world. */
export function lastLeg(from: string, to: string) {
  return ` The return jump arrives at ${from}. Refuel there and fly back to ${to}. Check the Autopilot estimate first. If it is refused, wait for a better window.`
}

/** The warning to read before accepting and again before the descent. */
export function returnWarning(scene: MissionScene) {
  const { via, engine, drive, refuel, tight, far, gentle } = returnRoute(scene)
  const { journal, flight } = scene
  const { upgrades } = journal
  const { landed } = flight.ship
  const { body } = flight.primary
  if (via === 'none')
    return (
      (landed ? '' : ' Don’t land.') +
      ' The ship would not have enough fuel to climb back out. Choose Abandon mission to take another.'
    )
  const fit = [
    engine > upgrades.engine && 'Engine ' + engine,
    drive > upgrades.jump && 'Jump drive ' + drive,
  ].filter(Boolean)
  if (via === 'orbit' && !refuel && !tight && !fit.length) return ''
  const sandbox = journal.mode === 'sandbox'
  const dense = (body.atmosphere?.density ?? 0) > assistedAir
  const station = flight.sources[0]?.body.id === 'sun' ? 'at a station' : 'at a station in Sol'
  const climb =
    body.id === 'earth'
      ? 'After launch, select Level and use full throttle. Cut thrust above 120 km. '
      : gentle
        ? `After launch, select Level. ${gentleLabel(gentle)}, then full. `
        : `Climb clear of the ${body.atmosphere ? 'atmosphere' : 'terrain'}. `
  const arrival = jumpArrival(flight.sources)
  const hold = `hold full throttle, nose ${turnWay(flight)} and Up 0 to +20 m/s until the low point clears the terrain.`
  const ways = {
    orbit: tight ? 'If To orbit refuses, fly the climb by hand. The guide gives each step.' : '',
    service: dense
      ? 'Use Sandbox refuelling near the top, then open Maps → Orbit and burn sideways at Ap until the low point clears the air.'
      : 'Use Sandbox refuelling near the top, then ' +
        climbSteps.ascend +
        '.' +
        (tight ? ` If it refuses, ${hold} Refuel if needed.` : ''),
    jump:
      (sandbox
        ? 'Use Sandbox refuelling if needed, then jump away and back.'
        : 'Reserve enough fuel to jump away and back.') +
      (arrival && arrival.body.id !== body.id ? lastLeg(arrival.body.name, body.name) : '') +
      (far && !jumpReturns(scene, bestLevel, tankKg, idealMargin)
        ? ' That flight needs more than one tank, so refuel in open space between burns.'
        : ''),
  }
  return (
    (refuel
      ? ` The ship cannot return to orbit on the fuel aboard. Refuel ${sandbox ? 'in open space' : station} first. `
      : via === 'orbit' && !fit.length
        ? ' '
        : ' The ship cannot return to orbit on one tank. ') +
    (tight ? 'Even a careful pilot may run out of fuel here. ' : '') +
    `Export a backup in Flights before ${landed ? 'launch' : 'descent'}. ` +
    (fit.length
      ? `Fit ${fit.join(' and ')} in Flights → Upgrades before ${landed ? 'launch' : 'landing'}. `
      : '') +
    (far === 'landing'
      ? `Refuel once while braking, above ${openHeight(flight) / 1000} km. `
      : '') +
    (via === 'orbit' ? '' : climb) +
    ways[via]
  ).trimEnd()
}

function driveAdvice(
  scene: MissionScene,
  jumps: number,
  fuel: number,
  trade: ReturnType<typeof driveTrade>,
) {
  const { journal, shipLog, merit } = scene
  // The first jump to a new system can also log a first visit to the
  // arrival planet. Leave room for that row before selling a return trip.
  if (jumps === 2 && (remainingEvents(journal) < 3 || journal.visited.length > journalLimit - 3))
    return
  const next = journal.upgrades.jump + 1
  let { data, resources } = trade?.remaining ?? journal
  for (let level = next; level <= 3; level++) {
    if (!trade || level > 1) {
      const cost = price('jump', level)
      data -= cost.data
      resources -= cost.resources
      if (data < 0 || resources < 0) return
    }
    const fare = jumpCost(level, shipLog.outfit, merit).fuelKg
    if (fuel < jumps * fare) continue
    const path = 'Flights → Upgrades → Jump drive ' + next
    const action = trade
      ? `Review trade-in → Confirm trade-in to give up ${upgradeNames[trade.item]} 1.`
      : 'Review jump drive → Buy upgrade.'
    const more = level > next ? ` Repeat through Jump drive ${level} before launching.` : ''
    const trip = jumps === 2 ? 'both jumps, away and back' : 'the return jump'
    return {
      detail: path,
      hint: `${path}. ${action}${more} After the Level climb, keep at least ${Math.ceil(jumps * fare)} kg for ${trip}. Check fares in Galaxy.`,
    }
  }
}

/** An engine this pilot can buy on the pads for To orbit. */
function engineAdvice(scene: MissionScene) {
  const { flight, journal } = scene
  const next = journal.upgrades.engine + 1
  for (let level = next; level <= affordable(journal, 'engine'); level++) {
    if (!canAffordAscent(onPads(scene, flight.ship.fuel, level).flight)) continue
    const path = 'Flights → Upgrades → Main engine ' + next
    const more = level > next ? ` Repeat through Main engine ${level}.` : ''
    return {
      detail: path,
      hint: `${path}. Review main engine → Buy upgrade.${more} Then Launch and choose ${climbSteps.ascend} as soon as the pads lift clear.`,
    }
  }
}

// Quotes from arrival orbits came to at most 1.4 times the ideal on transfers
// that fit in a tank.
export const transferMargin = 1.4
// Leave some room below the ideal before calling a transfer impossible.
export const idealMargin = 0.9

/** Whether a jump away and back leads to an orbit of this world, straight
 * away or by a flight from the arrival planet. That tank is full where the
 * arrival has service. Elsewhere it is what the two fares leave. */
function jumpReturns(
  { flight, journal }: MissionScene,
  engine: number,
  left: number,
  margin = transferMargin,
) {
  const { sources, primary, ship } = flight
  const { body } = primary
  const from = jumpArrival(sources)
  if (from?.body.id === body.id) return true
  const to = sources.find((source) => source.body.id === body.id)
  const parking = to && parkingRadius(to, null)
  if (!from || !parking) return false
  const service = journal.mode === 'sandbox' || from.body.id === 'earth'
  const have =
    engineExhaust(engine) * Math.log1p(Math.max(0, service ? tankKg : left) / ship.dryMass)
  const r = from.body.radius + arrivalHeight(from.body)
  return margin * leastTransfer(sources, from, to, r, parking) <= have
}

export function jumpLeadsBack(scene: MissionScene) {
  const { flight, journal, shipLog, merit } = scene
  const { engine, jump } = journal.upgrades
  return jumpReturns(
    scene,
    engine,
    flight.ship.fuel - 2 * jumpCost(jump, shipLog.outfit, merit).fuelKg,
  )
}

/** The way on for a ship with its samples aboard, from where it is now. */
export function wayUp(scene: MissionScene) {
  const { flight, journal } = scene
  const { ship } = flight
  if (ship.landed) return returnRoute(scene).via
  const up = inner(ship.position, ship.velocity) / norm(ship.position)
  if (canAffordAscent(flight, Math.max(up, -ascentStartSpeed))) return 'orbit'
  if (servedAloft(scene)) return 'service'
  if (jumpLeadsBack(scene)) return 'jump'
  const fuel = journal.mode === 'sandbox' && aboveGround(flight) ? tankKg : ship.fuel
  return barely(scene, fuel, true)?.via ?? 'none'
}

export const orbitOutOfReach = 'Can’t reach orbit here · Abandon mission'

export const service = 'Flights → New & saved flights → ' + climbSteps.refuel

function gapKm(flight: Flight) {
  return Math.ceil((openHeight(flight) - flight.altitude) / 1000) + 1
}

// A late Cut with a light ship can leave it on an escape path.
// Budget for braking the climb as well as adding sideways speed.
function surveyReserve(flight: Flight, lateSpeed: number) {
  const { body } = flight.primary
  const speed = Math.hypot(lateSpeed, Math.sqrt((2 * body.mu) / body.radius))
  return 5 + flight.ship.dryMass * Math.expm1(speed / engineExhaust(0))
}

// Some small moons have no room for assisted insertion. A vertical climb
// still permits the first bearing. Leave time to scan inside the same SOI.
function bearingClimb(scene: MissionScene, up: number, repeat: boolean, orbiting: boolean) {
  const { flight, landingOpen } = scene
  const { primary, ship, altitude, controls, orbit } = flight
  const { body, soi } = primary
  if (ship.heat >= 1) return
  const top = openHeight(flight)
  const room = soi - body.radius - top
  if (room <= 0) return
  // On Deimos even a 2 km coast would leave the moon. Keep Launch's
  // +3 m/s Rate and take the reading just above the terrain bound.
  const slow = room < 5000
  const g = body.mu / (body.radius - top) ** 2
  // Keep the usual Level target unless it would carry the ship out of
  // the moon's sphere of influence (Mimas).
  const normal = cutSpeed(flight)
  const escape = Math.sqrt(2 * body.mu * (1 / (body.radius + top) - 1 / soi))
  const speed = normal < escape ? normal : 10 * Math.ceil(Math.sqrt(2 * g * (2 * top + 2000)) / 10)
  const reserve = surveyReserve(flight, slow ? 3 : speed + (cutDelay * thrust) / ship.dryMass)
  const action = repeat ? 'Orbit' : 'Scan at 1×'
  const site = bearingSite(flight)
  const scan = orbiting
    ? site
      ? 'To orbit has no room here. Close the panel and open Maps → Orbit → Survey course while rising.'
      : `To orbit has no room here. Close the panel, open Maps → Orbit while rising and plan about ${Math.round(Math.sqrt(body.mu / (body.radius + top + room / 3)))} m/s Normal at Ap.`
    : repeat
      ? 'First bearing recorded. Close the panel and open Maps → Orbit for a survey turn while rising.'
      : 'Close the panel, target this moon and Scan at 1× for the first bearing. Open Maps → Orbit while rising.'
  const available = soi - body.radius - Math.max(top, altitude)
  if (available < 15 * Math.max(up, slow ? 3 : speed) + (slow ? 50 : 2000)) return
  if (ship.landed) {
    const gap = Math.ceil(top - altitude) + 50
    const left = slow
      ? (ship.dryMass + ship.fuel) * Math.exp(-(3 + g * (gap / 3 + 15)) / engineExhaust(0)) -
        ship.dryMass
      : boostFuel(scene, speed, 3, true)
    if ((!site && !orbiting) || left < reserve) {
      if (orbiting || slow || !canHop(flight, gap)) return
      if (repeat)
        return {
          detail: 'First bearing recorded · No survey course',
          hint: 'No assisted turn from here. Plan a sideways burn in Orbit only with enough fuel to stay clear of terrain. The second reading needs 45° of separation.',
        }
      return {
        detail: 'First bearing only · Launch → Rate +10 m/s',
        hint: `No survey course from here. At Pad gap 6 m set Vertical to +10 m/s. Cut at ${gap} m. Close the panel, target this moon and Scan at 1×. Reopen Landing controls → Auto → Approach. At a clear hover choose Rate → Settle −0.5.`,
      }
    }
    if (slow) {
      if (accelerationOf(ship) <= g) return
      return {
        detail: 'Launch · Rate +3 m/s → ' + action,
        hint: `Keep Rate at +3 m/s. At Pad gap ${gap} m choose Cut. ${scan}`,
      }
    }
    return {
      detail: 'Launch → Level → Cut → ' + action,
      hint: `At Pad gap 6 m choose Level and full throttle. Cut at Up ${upLabel(speed)}. Coast to Pad gap ${gapKm(flight)} km. ${scan}`,
    }
  }
  // A short Rate pass only earns a reading. Leave enough height for a
  // gentle return and don't send that pilot back to full throttle.
  if (
    !repeat &&
    !slow &&
    up <= 11 &&
    (!site || boostFuel(scene, speed, Math.max(3, up), true) < reserve)
  ) {
    const clear = altitude > top
    if (clear && !landingOpen && !controls.throttle) return
    return {
      detail: !clear
        ? 'Rate +10 m/s · Cut above terrain'
        : (controls.throttle ? 'Cut → ' : '') +
          (landingOpen ? 'Close panel → ' : '') +
          (flight.target?.body.id === body.id ? action : 'Target'),
      hint: 'Take the first reading at 1×. Reopen Landing controls → Auto → Approach. At a clear hover choose Rate → Settle −0.5.',
    }
  }
  if (altitude > top && (flight.clearance ?? altitude) > 0) {
    if (!landingOpen && !controls.throttle) return
    const next = repeat || flight.target?.body.id === body.id ? action : 'Target'
    return {
      detail: (controls.throttle ? 'Cut → ' : '') + (landingOpen ? 'Close panel → ' : '') + next,
      hint: scan,
    }
  }
  if (up < 0.5) return
  if (!controls.throttle && (orbit.apoapsis ?? Infinity) > body.radius + top)
    return { detail: 'Coast clear → ' + action, hint: scan }
  if (!landingOpen) return
  if (slow) return { detail: 'Rate +3 m/s · Climb clear', hint: scan }
  if (up < speed && boostFuel(scene, speed, up) < 0) return
  return {
    detail:
      up >= speed ? 'Cut thrust · Coast clear' : 'Level · Full throttle to Up ' + upLabel(speed),
    hint: `Cut at Up ${upLabel(speed)}. ${scan}`,
  }
}

// Keep the instruction through a vertical climb. A normal pass, descent or
// orbit insertion must keep its own guidance, even with little fuel left.
function climbSpeed(flight: Flight) {
  const { ship } = flight
  const up = inner(ship.position, ship.velocity) / norm(ship.position)
  if (up < -0.1) return
  if (groundDrift(flight, up) <= 60) return up
}

function climbAdvice(
  scene: MissionScene,
  action: string | undefined,
  jumps: number,
  reserve: number,
  up: number,
  orbiting: boolean,
) {
  const { flight, landingOpen } = scene
  const { primary, ship, altitude, controls, orbit } = flight
  const { body } = primary
  if (action) {
    if (!landingOpen || altitude > 5000 || up > 11) return
    const target = flight.target?.body.id === body.id ? action : 'Target'
    const detail =
      altitude < 0
        ? 'Rate · Raise Vertical to +10 m/s'
        : up > 0.5
          ? 'Zero rates → Close panel → ' + target
          : 'Close panel → ' + target
    return {
      detail,
      hint: 'Hover above the mean surface. To land, use Auto → Approach, then Rate → Settle −0.5.',
    }
  }
  if (up < 0.5) return
  if (canAffordAscent(flight, up)) {
    if (landingOpen && up <= 4 && altitude < 20_000)
      return {
        detail: 'Auto → To orbit',
        hint: 'Start the assisted climb while the ship is still rising slowly.',
      }
    return
  }
  const sandbox = scene.journal.mode === 'sandbox'
  if (!sandbox && (!reserve || remainingEvents(scene.journal) < jumps)) return
  if (orbiting && !sandbox && !jumpLeadsBack(scene)) return
  const clear = altitude > openHeight(flight) && !flight.density
  // Starting to burn sideways after a refuel is not a reason for another.
  if (clear && sandbox && ship.fuel >= (controls.throttle ? 17_000 : tankKg)) return
  const speed = climbTarget(scene, orbiting && servedAloft(scene))
  // Once the cue is due, judge the tank itself. The pilot is already
  // spending the reaction allowance. Keep Cut even if a fare is lost.
  if (!sandbox && ship.fuel < reserve)
    return {
      detail:
        controls.throttle && (clear || up >= speed)
          ? 'Cut thrust · Low fuel'
          : 'Low fuel · Check saved flights',
      hint: `The trip needs ${Math.ceil(reserve)} kg. Check Flights → New & saved flights for an earlier checkpoint.`,
    }
  const route = sandbox
    ? service
    : jumps === 2
      ? 'Galaxy · Check both jump fares'
      : 'Galaxy · Review the return jump'
  if (clear)
    return {
      detail: controls.throttle
        ? 'Cut thrust · Return to 1×'
        : landingOpen
          ? 'Close panel → ' + (sandbox ? 'Service' : 'Galaxy')
          : route,
      hint: 'Cut thrust and release controls at 1×. ' + route + '.',
    }
  const coasting =
    !controls.throttle && orbit.apoapsis && orbit.apoapsis > body.radius + openHeight(flight)
  if (coasting)
    return {
      detail: 'Coast clear · ' + (sandbox ? 'Service → Refuel' : 'Check jump fares'),
      hint: 'Keep thrust off. Once clear at 1×, use ' + route + '.',
    }
  if (!landingOpen && (sandbox || !controls.throttle)) return
  const { left, gentle } = up < speed ? levelClimb(scene, speed, up, !sandbox) : { left: reserve }
  if (left < (sandbox ? 0 : reserve)) {
    // A Sandbox climb is still the best way to service.
    if (sandbox && !orbiting) return
    if (!sandbox)
      return {
        detail: `Low fuel · Keep ${Math.ceil(reserve)} kg for fares`,
        hint: 'The full climb may leave too little fuel. Check Flights → New & saved flights for an earlier checkpoint.',
      }
  }
  const detail =
    up >= speed
      ? 'Cut thrust · Coast clear'
      : gentle && altitude < gentle.height
        ? 'Level · ' + gentleLabel(gentle)
        : 'Level · Full throttle to Up ' + upLabel(speed)
  return { detail, hint: 'Cut at Up ' + upLabel(speed) + '. Once clear at 1×, use ' + route + '.' }
}

export function launchAdvice(
  scene: MissionScene,
  mission: Mission,
  next: MissionProof['type'],
  here: boolean,
) {
  const { flight, journal, landingOpen } = scene
  const { ship, altitude, primary } = flight
  // The launch estimate prices a fresh start. During To orbit it would
  // charge the fuel already spent and can suggest interrupting the climb.
  if (scene.ascending)
    return {
      detail: 'To orbit in progress',
      hint: 'Let To orbit finish before choosing the next manoeuvre. Taking manual control stops the climb assist.',
    }
  const baseline =
    here && mission.kind === 'baseline' && flight.sources[0]?.body.id === mission.systemId
  const first = mission.proofs[0]
  if (baseline && first?.type === 'reading' && !ship.landed && !flight.station?.selected) {
    const turn = turnAdvice(scene, first)
    if (turn) return turn
  }
  if (!ship.landed) {
    if (flight.orbit.periapsis >= primary.body.radius || flight.station?.selected) return
    // A paid vertical coast can cross the usual 5 km handoff in seconds
    // and still fall back to the surface. Keep Galaxy until the pilot
    // changes course, plans a burn or stops rising.
    const paidCoast =
      journal.mode !== 'sandbox' &&
      journal.upgrades.jump > 0 &&
      !flight.controls.throttle &&
      !flight.nodes.length &&
      (flight.orbit.apoapsis ?? Infinity) < primary.soi
    if (!paidCoast && altitude > openHeight(flight) + 5000) return
  }
  const up = ship.landed ? 0 : climbSpeed(flight)
  if (up === undefined) return
  const reading = next === 'reading' && here && localReading(flight, mission)
  // Owning a drive does not move a local survey to another system.
  const orbiting = here && next === 'orbit'
  if ((orbiting || (baseline && !reading)) && needsSurveyTurn(flight)) {
    const bearing = bearingClimb(scene, up, orbiting || !!first, orbiting)
    if (bearing || !ship.landed) return bearing
    if (!orbiting && journal.mode !== 'sandbox')
      return {
        detail: (!ship.fuel ? 'Out of fuel' : 'No survey course') + ' · Check saved flights',
        hint: 'Check Flights → New & saved flights for an earlier checkpoint. A vertical launch alone won’t put the ship in orbit.',
      }
  }
  const action = reading ? 'Scan at 1×' : surveyAction(scene, mission, next, here)
  const sandbox = journal.mode === 'sandbox'
  // Where a return jump can't lead back here, keep one fare to get away.
  const stranded = orbiting && !sandbox && !jumpLeadsBack(scene)
  const jumps = flight.sources[0]?.body.id === mission.systemId && !stranded ? 2 : 1
  const reserve = jumps * jumpCost(journal.upgrades.jump, scene.shipLog.outfit, scene.merit).fuelKg
  if (!ship.landed) return climbAdvice(scene, action, jumps, reserve, up, orbiting)
  const direct = canAffordAscent(flight)
  const fuel = !ship.fuel ? 'Out of fuel · ' : direct || ship.fuel === 18000 ? '' : 'Low fuel · '
  if (action && !reading && altitude >= 0) {
    const selected = flight.target?.body.id === primary.body.id
    const detail = landingOpen
      ? 'Close panel → ' + (selected ? action : 'Target')
      : !selected
        ? 'Target this world'
        : action === 'Scan if new'
          ? action
          : action + ' from here'
    return {
      detail: fuel + detail,
      hint:
        'Close the landing controls. Target this world and choose ' +
        (action === 'Collect' ? action : action + ' → Collect') +
        ' from the ground.',
    }
  }
  const gap = Math.max(10, Math.ceil(-altitude) + 10)
  if (action && canHop(flight, gap))
    return {
      detail: fuel + 'Launch · Rate to ' + gap + ' m Pad gap',
      hint: `Launch sets Rate. Raise Vertical to +10 m/s. At Pad gap ${gap} m choose Zero rates. Close the panel and target this world. ${reading || action === 'Collect' ? action : action + ' → Collect'}. Land with Auto → Approach, then Rate → Settle −0.5.`,
    }
  if (direct)
    return {
      detail: 'Launch · Auto → To orbit',
      hint: 'In Landing controls, Launch and choose Auto → To orbit as soon as the pads lift clear.',
    }

  const aloft = orbiting && servedAloft(scene)
  const speed = climbTarget(scene, aloft)
  const trade = driveTrade(journal)
  const engine = trade?.item === 'engine' ? 0 : journal.upgrades.engine
  const { left, gentle } = levelClimb(scene, speed, 3, !sandbox, engine)
  const route = orbiting ? returnRoute(scene) : undefined
  if (route?.via === 'none') {
    if (left < reserve || !reserve)
      return {
        detail: 'No way back to orbit from here',
        hint: 'The ship cannot climb out on the fuel aboard and there is no fuel service on the ground. Import a backup from before the landing or start another flight. Filed reports and merit stay in this save.',
      }
    const arrival = jumpArrival(flight.sources)?.body.name ?? 'the star'
    return {
      detail: orbitOutOfReach,
      hint: `One tank won’t reach orbit from here, and a return jump arrives at ${arrival}. Choose Abandon mission to take another. The samples stay aboard. You can still launch, select Level and jump away once clear.`,
    }
  }
  const buy = orbiting && !sandbox ? engineAdvice(scene) : undefined
  if (stranded && buy) return buy
  const risky = 'Fuel is very tight. Export a backup in Flights before launch. '
  if (!stranded && (sandbox || remainingEvents(journal) >= jumps)) {
    if (!sandbox && (!reserve || left < reserve)) {
      const purchase = driveAdvice(scene, jumps, left, trade)
      if (purchase) return purchase
    } else if (left >= 0 || (sandbox && route)) {
      const next = sandbox
        ? service
        : jumps === 2
          ? 'Galaxy to check both fares before jumping away and back'
          : 'Galaxy to review the return jump'
      return {
        detail: gentle
          ? 'Launch → Level · ' + gentleLabel(gentle)
          : 'Launch → Level → Full throttle · ' + (sandbox ? 'Service' : 'Jump'),
        hint: `${left < 0 ? risky : ''}At Pad gap 6 m choose Level and ${gentle ? gentleLabel(gentle).toLowerCase() + ', then full' : 'full throttle'}. Cut at Up ${upLabel(speed)}, or as soon as the guide says so. Coast to Pad gap ${gapKm(flight) - (aloft ? 1 : 0)} km, close the panel at 1× and use ${next}.`,
      }
    }
  }
  if (buy) return buy
  if (route?.via === 'orbit')
    return {
      detail: 'Tight fuel · Launch → Level → Fly by hand',
      hint: `${risky}To orbit asks for more than the tank holds. At Pad gap 6 m choose Level and full throttle. ${handRule(scene)}`,
    }
  return {
    detail: fuel + 'Check saved flights',
    hint: 'Check Flights → New & saved flights for an earlier checkpoint. There is no fuel service on the ground.',
  }
}
