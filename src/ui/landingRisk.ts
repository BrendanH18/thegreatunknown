import type { Flight, LandingDisplay, LandingReading, Session } from '../core/contracts'
import { approachDriftLimit } from '../core/landing'
import { flightWarning } from '../game/guide'
import { dragFactor } from '../physics/air'
import { inner } from '../physics/vectors'
import { rotate } from '../ship/attitude'
import { maxAlpha, thrust } from '../ship/burn'

export const localRange = 5000
const handoverGap = 4500
const maxDescentRate = 10
const finalGap = 40
const hoverGap = 8
const lowGap = 5
const gearGap = 3
const descentGap = gearGap + 0.5
const settleSpeed = 0.5
const minimumLift = 0.7
const turnRate = 0.3
// Beyond the 0.5 rad that the pilot itself uses to slow drift.
const pilotTilt = 0.55
const switchSeconds = 5
const settleSeconds = 3
const roughStopSeconds = 4
const reserveSeconds = 15
const sidestepSeconds = 2 * settleSeconds + 5

// A ship already flying within the deck's touchdown limits doesn't need
// three seconds to turn and stop. Loaded pads can also start slightly
// below the nominal ground plane on the first powered tick of liftoff.
function controlledGearMotion(landing: LandingDisplay) {
  const { phase, reading, throttle, vertical } = landing
  return (
    landing.mode === 'rate' &&
    throttle > 0 &&
    reading.gap >= -0.5 &&
    reading.eligible &&
    !reading.hazard &&
    reading.tilt < 5 &&
    Math.hypot(reading.east, reading.north) < 0.5 &&
    ((phase === 'contact' && vertical >= -0.7 && reading.vertical >= -0.7) ||
      (phase === 'lifting' && vertical > 0 && reading.vertical > 0))
  )
}

// Split the drop into free fall and braking. For peak speed v and
// net braking acceleration a, v² + 2g(v² / 2a) = down² + 2g·gap.
// The burn costs v(1 + g/a) including gravity during the burn.
function fallCost(down: number, gap: number, gravity: number, brake: number) {
  return Math.sqrt((down * down + 2 * gravity * Math.max(0, gap)) * (1 + gravity / brake))
}

function approachBrake(flight: Flight, gravity: number) {
  const { ship } = flight
  return Math.min(4, 0.6 * (thrust / (ship.dryMass + ship.fuel) - gravity))
}

// A bound rise still costs fuel to land. Include its speed in the fall
// back to the pads, even when the upward drift comes from fixed trim.
function approachCost(reading: LandingReading, arrest: number) {
  const { gravity, gap, vertical, east, north } = reading
  const cost = fallCost(vertical, Math.abs(gap - hoverGap), gravity, arrest)
  // The pilot's braking profile adds 2.25 v to v²/(2a). Integrating
  // the extra time (2.25 dv/v) down to hover speed gives a taper
  // that shortens near the ground. Then Settle 8 m at 0.5 m/s.
  const peak = cost / (1 + gravity / arrest)
  const seconds = 2.25 * Math.log1p(peak / 0.08) + hoverGap / settleSpeed
  return cost + Math.hypot(east, north) + seconds * gravity
}

// Budget the initial stop, then hold the selected Rate until the deck
// calls for Settle. A hover or fixed trim has no promised descent speed,
// but the pilot still needs to cover the final gap at 0.5 m/s.
function rateCost(reading: LandingReading, rate: number, brake: number, flight: Flight) {
  const { vertical, gap, gravity } = reading
  const down = Math.max(0, -vertical)
  const remaining = Math.max(0, gap - (down * down) / (2 * brake))
  const final = Math.min(finalGap, remaining)
  const cruise = rate < 0 ? (remaining - final) / -rate : 0
  const finish = final / (rate < 0 && rate >= -0.7 ? -rate : settleSpeed)
  // At a steady Rate, drag supplies part of the lift. Use the current
  // density and mass. Do not assume air will get thicker or count on
  // sideways motion, and leave the slow final drop fully powered.
  const drag =
    cruise && flight.density > 0
      ? (dragFactor(flight.density, -rate) * -rate) / (flight.ship.dryMass + flight.ship.fuel)
      : 0
  const hold = gravity * (cruise + finish) - Math.min(drag, gravity) * cruise
  return down * (1 + gravity / brake) + Math.max(hold, fallCost(0, remaining, gravity, brake))
}

// Local Approach cuts thrust on a climb and cancels above 5 km. Include
// time on the current trim while the pilot opens Auto, then the unpowered
// rise. Don't count on atmospheric drag to keep the ship in range.
function outgrowsApproach({ reading, hover, throttle }: LandingDisplay, seconds: number) {
  const { vertical, gravity, gap } = reading
  if (vertical <= 0 || gravity <= 0) return false
  // After Cut the pilot is already coasting through the reaction time.
  if (!throttle) return gap + vertical ** 2 / (2 * gravity) > localRange
  const acceleration = hover > 0 ? gravity * Math.max(0, throttle / hover - 1) : 0
  const speed = vertical + seconds * acceleration
  return gap + ((vertical + speed) * seconds) / 2 + speed ** 2 / (2 * gravity) > localRange
}

// Only suggest the local command with room to turn, a clear site and
// time to select both Approach and Settle. Future terrain is still unknown.
export function canTryApproach(flight: Flight, landing: LandingDisplay) {
  const { mode, reading } = landing
  const { gap, tilt, east, north, vertical, gravity } = reading
  const arrest = approachBrake(flight, gravity)
  const down = Math.max(0, -vertical, mode === 'rate' ? -landing.vertical : 0)
  return (
    mode !== 'approach' &&
    mode !== 'ascent' &&
    landing.canFly &&
    landing.phase === 'free' &&
    !landing.message.startsWith('Impact ') &&
    !reading.hazard &&
    !landing.siteHazard &&
    gap >= finalGap &&
    gap <= localRange &&
    !outgrowsApproach(landing, switchSeconds) &&
    tilt < 5 &&
    Math.hypot(east, north) < 0.5 &&
    arrest > 0 &&
    gap - hoverGap > switchSeconds * down + down ** 2 / (2 * arrest) &&
    flight.ship.deltaV >= approachCost(reading, arrest) + (switchSeconds + settleSeconds) * gravity
  )
}

function atApproachHover({ mode, reading }: LandingDisplay) {
  return (
    mode === 'approach' &&
    Math.abs(reading.gap - hoverGap) < 0.15 &&
    Math.abs(reading.vertical) < 0.08
  )
}

function lowRateHeight(
  { phase, reading }: LandingDisplay,
  hazard: string,
  seconds = settleSeconds,
) {
  // Allow 0.2 m for the first reading and drift before the 3.5 m stop limit.
  const limit = hazard === 'Uneven ground' ? descentGap + seconds * settleSpeed + 0.2 : lowGap
  return phase === 'free' && reading.gap <= limit
}

function landingFuelRisk(flight: Flight, landing: LandingDisplay) {
  const { ship, primary, orbit } = flight
  const { reading, mode } = landing
  const { gravity, gap, vertical, east, north } = reading
  const drift = Math.hypot(east, north)
  const fixedTrim = mode === 'manual' || mode === 'level'
  // Keep a bound climb and the coast back through 5 km in view. Outside
  // this local band the orbital forecast owns the warning.
  const returning =
    fixedTrim &&
    landing.phase === 'free' &&
    orbit.energy < 0 &&
    drift < 0.5 &&
    gap >= handoverGap &&
    gap <= 2 * localRange &&
    (vertical > 0 || !landing.throttle)
  if (
    gap < 0 ||
    (gap > localRange && !returning) ||
    landing.settling ||
    landing.phase === 'supported' ||
    landing.phase === 'lifting'
  )
    return false
  // The small climb away from a rough site is part of landing. Even
  // with an atmosphere, leave time for a slow drop and another move.
  if (mode === 'rate' && landing.vertical > 0) {
    const action = lowRateAction(landing)
    if (action === 'climb' || action === 'hover')
      return ship.deltaV < gravity * (gap / settleSpeed + reserveSeconds) + Math.hypot(east, north)
  }
  if (primary.body.atmosphere && gap > finalGap) {
    // Rate or fixed trim can spend the whole reserve before the final
    // 40 m. Include a rise on inherited trim, but skip faster falls than
    // Rate can command. Once Approach takes over in dense air, its coast
    // and braking profile no longer follows the vacuum estimate.
    // Keep the warning through the returning coast even above 10 m/s.
    if (
      (mode === 'approach' && primary.body.atmosphere.density > 0.02) ||
      landing.phase !== 'free' ||
      (vertical < -maxDescentRate && !returning) ||
      drift > approachDriftLimit
    )
      return false
  } else if (primary.body.atmosphere) {
    // A Settle from hover takes longer than the pilot's 15 s warning.
    // Budget the slow final drop on either side of gear deployment.
    // A rough site still consumes hover fuel while the pilot looks for a better one.
    if (landing.phase !== 'free' && landing.phase !== 'contact') return false
    const slowRate =
      mode === 'rate' &&
      landing.vertical >= -0.7 &&
      landing.vertical <= 0 &&
      vertical >= -0.7 &&
      vertical < settleSpeed
    if (!slowRate && !atApproachHover(landing)) return false
  }
  const radius = primary.body.radius + flight.altitude
  const pads = radius - gap
  if ((vertical >= 0 && orbit.energy >= 0) || orbit.periapsis > pads) return false
  // Leave time to switch modes, including Rate → Settle at the 8 m hover.
  const arrest = approachBrake(flight, gravity)
  if (drift <= approachDriftLimit && arrest > 0) {
    if (mode === 'approach')
      return ship.deltaV < approachCost(reading, arrest) + (switchSeconds + settleSeconds) * gravity
    // Allow three seconds per tap to start and stop, and about five to
    // reach 1 m/s. Keep that allowance over uneven ground even below
    // the sidestep limit and through braking on a clear patch.
    const moving = landing.east !== 0 || landing.north !== 0 || drift >= 0.08
    const hazard = landing.siteHazard || reading.hazard
    const lowHover =
      landing.vertical === 0 && (gap >= descentGap || !hazard || hazard === 'Uneven ground')
    const sidestep =
      mode === 'rate' &&
      lowRateHeight(landing, hazard) &&
      (lowHover || landing.vertical === -settleSpeed) &&
      (moving || hazard === 'Uneven ground')
    const reserve = (reserveSeconds + (sidestep ? sidestepSeconds : 0)) * gravity
    // If fixed trim is about to carry us past the Approach ceiling,
    // leave enough fuel to get back to the 4.5 km handover at Rate's
    // fastest descent (10 m/s). Warn while Approach is still available.
    // Do not charge a ship already settling for climbing back to hover.
    if (gap > finalGap) {
      const nearLimit =
        returning || (fixedTrim && drift < 0.5 && outgrowsApproach(landing, reserveSeconds))
      const recovery = nearLimit ? gravity * ((localRange - handoverGap) / maxDescentRate) : 0
      if (ship.deltaV < approachCost(reading, arrest) + reserve + recovery) return true
    }
    if (gap > finalGap && (mode !== 'rate' || landing.vertical >= 0))
      return ship.deltaV < (gravity * finalGap) / settleSpeed + drift + reserve
    const brake = thrust / (ship.dryMass + ship.fuel) - gravity
    const rate = mode === 'rate' ? landing.vertical : 0
    return ship.deltaV < rateCost(reading, rate, brake, flight) + drift + reserve
  }
  // Beyond the local pilot's drift limit, test only an ideal stop and
  // credit the radial support from sideways motion at the pads.
  const tangent2 = Math.max(0, inner(ship.velocity, ship.velocity) - vertical * vertical)
  const load = gravity - (tangent2 * (radius / pads) ** 2) / pads
  return vertical * vertical + 2 * load * gap > (ship.deltaV + 5) ** 2
}

// Orbital Descend (from Approach or the Autopilot panel) coasts and
// brakes sideways before turning upright. Check that the ship could
// still stop vertically, allowing the controller's three seconds to turn.
export function canBrake(
  flight: Flight,
  landing: LandingDisplay | null | undefined,
  controller: 'orbital' | 'local' = 'orbital',
) {
  const { ship, primary, altitude } = flight
  const local = controller === 'local' ? landing : undefined
  const { atmosphere, mu } = primary.body
  if (!(ship.fuel > 0 && ship.integrity > 0)) return false
  if (atmosphere && !(local?.mode === 'ascent' && altitude > atmosphere.top)) return false
  if (landing && (!landing.canFly || landing.fuel <= 0 || landing.message.startsWith('Impact ')))
    return false
  const radius = primary.body.radius + altitude
  const gap = landing?.reading.gap ?? (flight.clearance ?? altitude) - 8
  const vertical = inner(ship.position, ship.velocity) / radius
  const down = Math.max(0, -vertical)
  const gravity = mu / (radius * radius)
  const full = thrust / (ship.dryMass + ship.fuel)
  const brake = full - gravity
  const turn = 3
  if (!(brake > 0)) return false
  const stopping = (down * down) / (2 * brake)
  if (!(gap > turn * down + stopping) && !(local && controlledGearMotion(local))) return false

  // Rate and orbital guidance need enough Δv to arrest the current fall.
  // Keep the pilot's 15 seconds of hover for settling and corrections.
  let need = (down * full) / brake
  if (local?.mode === 'ascent') {
    // To orbit coasts sideways before burning to raise periapsis.
    const flat = Math.sqrt(Math.max(0, inner(ship.velocity, ship.velocity) - vertical * vertical))
    need += Math.max(0, Math.sqrt(mu / radius) - flat)
  } else if (local) {
    // Match the pilot's thrust cutoff and the HUD's final Rate warning.
    const { tilt, east, north } = local.reading
    if (
      !(Math.cos((tilt * Math.PI) / 180) >= 0.7) ||
      (local.mode === 'rate' && local.vertical < -0.7 && gap < finalGap) ||
      local.message.startsWith('Low fuel')
    )
      return false
    if (landingFuelRisk(flight, local)) return false
    if (local.mode === 'approach') {
      // Approach targets an 8 m hover and caps its braking acceleration.
      const arrest = Math.min(4, 0.6 * brake)
      need = fallCost(vertical, gap - hoverGap, gravity, arrest) + turn * gravity
    } else if (local.mode === 'rate' && local.vertical <= 0) {
      need = rateCost(local.reading, local.vertical, brake, flight)
    }
    need += Math.hypot(east, north)
  }
  return ship.deltaV >= need + reserveSeconds * gravity
}

// Match the deck's final approach and allowance for ten seconds to react
// before full upright braking. An unsafe speed alone can be minutes away
// from the pads. Keep climbs signed and clear a fall already braking in time.
function descentRisk(
  gap: number,
  down: number,
  gravity: number,
  full: number,
  lift: number,
  forecastOnly = false,
) {
  const acceleration = gravity - lift
  const speed = down + 10 * Math.max(0, acceleration)
  if (speed <= 0.7 || down * down + 2 * acceleration * gap <= 0.7 ** 2) return false
  // A distant orbital collision can qualify for a reminder even when
  // there is still time to brake. Only imminent danger interrupts commands.
  if (forecastOnly) return true
  const fall = 5 * (down + speed)
  const brake = full - gravity
  return gap < 40 || brake <= 0 || gap <= fall + (speed * speed) / (2 * brake)
}

export function trimRisk(
  reading: Pick<LandingReading, 'vertical' | 'gravity' | 'gap'>,
  throttle: number,
  hover: number,
  upright: number,
) {
  if (!(hover > 0)) return true
  const full = reading.gravity / hover
  return descentRisk(
    reading.gap,
    -reading.vertical,
    reading.gravity,
    full,
    full * throttle * upright,
    reading.gap > localRange,
  )
}

const nose = { x: 0, y: 0, z: -1 }
const axis = { x: 0, y: 0, z: 0 }

function motionRisk(flight: Flight, gap: number, throttle: number, panel = false) {
  const { ship, primary } = flight
  const { body } = primary
  if (body.kind === 'gas') return false
  // The HUD already carries vacuum forecasts. The panel owns the whole
  // warning when open, so it needs the braking estimate in vacuum too.
  if (!panel && gap > localRange && (!body.atmosphere || flight.altitude > body.atmosphere.top))
    return false
  const { position, velocity } = ship
  const radius = body.radius + flight.altitude
  const down = -inner(position, velocity) / radius
  const full = ship.fuel > 0 ? thrust / (ship.dryMass + ship.fuel) : 0
  if (gap > localRange) {
    if (down <= 0 || flight.orbit.periapsis > radius - gap) return false
    // With little spare lift (e.g. a full tank on Earth), constant mass
    // can imply a huge stopping distance even in a slow drift. Look ahead
    // one minute at current speed plus braking distance without gravity.
    const stoppingDistance = full > 0 ? (down * down) / (2 * full) : 0
    if (gap > 60 * down + stoppingDistance) return false
  }
  const tangent2 = Math.max(0, inner(velocity, velocity) - down * down)
  const gravity = body.mu / (radius * radius) - tangent2 / radius
  rotate(ship.attitude, nose, axis)
  const upright = inner(axis, position) / radius
  return descentRisk(gap, down, gravity, full, full * throttle * upright)
}

// Inside the local approach the landing instruments already assess the
// controller and trim. Further out, include orbital motion in the estimate.
export function inLandingRange(flight: Flight, landing: LandingDisplay) {
  const { gap } = landing.reading
  return gap <= localRange
    ? flight.primary.body.kind !== 'gas'
    : motionRisk(flight, gap, landing.throttle)
}

// Cut and direct thrust release the instruments. Allow 8 m for the pads.
export function unassistedRisk(flight: Flight) {
  return motionRisk(flight, (flight.clearance ?? flight.altitude) - 8, flight.controls.throttle)
}

export const brakeAdvice = 'Fast descent · Rate to brake'
export const climbAdvice = 'Low gap · Set Vertical to +1 m/s'
export const thrustAdvice = 'Impact risk · Check thrust'
export const turnAdvice = 'Impact risk · Turning upright'
export const fuelAdvice = 'Low fuel · Impact risk'

export function roughSite(gap: number, hazard: string) {
  return gap <= finalGap && (hazard === 'Uneven ground' || hazard === 'Slope too steep')
}

function slowTraverse(target: number, drift: number, tilt: number, tiltLimit = 10) {
  return target <= 1 && drift <= 1.1 && tilt < tiltLimit
}

function slowDescent(display: LandingDisplay) {
  const { vertical } = display.reading
  return (
    display.mode === 'rate' &&
    display.vertical >= -settleSpeed &&
    display.vertical < 0 &&
    vertical >= -0.7 &&
    vertical < settleSpeed
  )
}

const rateCues = {
  arrest: 'Rough · Zero rates',
  climb: 'Rough · Zero rates at 7 m',
  hover: 'Rough · Zero rates to hover',
  move: 'Rough · East or North ±1 m/s',
  cross: 'Zero rates once clear',
  stop: 'Zero rates to stop',
  braking: 'Stopping drift',
}

// Choose the manoeuvre independently of the fuel warning. A short
// reserve can still change when to brake or rule out a new move.
function lowRateAction(display: LandingDisplay) {
  const { reading, mode, throttle, hover, vertical } = display
  const { gap, tilt } = reading
  const hazard = display.siteHazard || reading.hazard
  if (
    mode !== 'rate' ||
    display.phase !== 'free' ||
    !(gap > gearGap && gap <= finalGap) ||
    !reading.eligible ||
    !display.canFly ||
    display.settling ||
    !(display.fuel > 0 && throttle > 0 && hover >= 0 && hover < 1)
  )
    return ''

  const target = Math.hypot(display.east, display.north)
  const drift = Math.hypot(reading.east, reading.north)
  // A small vertical trim out of a low gap keeps climbing indefinitely.
  // Leave a second at +1 m/s to stop near the 8 m approach hover.
  // Launch commands +3 m/s and has its own departure guidance.
  if (
    roughSite(gap, hazard) &&
    vertical > 0 &&
    vertical <= 1 &&
    reading.vertical > 0 &&
    reading.vertical <= 1.1 &&
    !target &&
    drift < 0.5 &&
    tilt < 10 &&
    hover < Math.cos((tilt * Math.PI) / 180)
  )
    return gap < hoverGap - 1 ? 'climb' : 'hover'

  // The deck offers a move over steep slopes above 5 m. Only uneven
  // ground also allows a low sidestep or an interrupted descent.
  const crossing = roughSite(gap, hazard) && gap > lowGap && target > 0 && vertical === 0
  if (hazard && hazard !== 'Uneven ground' && !crossing) return ''
  // Rate can aim up to atan(0.5) ≈ 26.6° from vertical on a light moon.
  // Allow that turn where we offer the move, with enough vertical thrust.
  if (!slowTraverse(target, drift, tilt, crossing ? 27 : 10)) return ''
  if (crossing && hover >= Math.cos((tilt * Math.PI) / 180)) return ''
  const descending = slowDescent(display)
  const low = lowRateHeight(display, hazard, descending ? roughStopSeconds : settleSeconds)
  // Interrupt Settle with half a metre left for braking. Once Zero rates
  // is selected, use the remaining fall at Rate's 1.5/s damping instead.
  if (low && descending && gap >= descentGap && hazard) return 'arrest'
  if (vertical !== 0 || Math.abs(reading.vertical) >= settleSpeed) return ''
  if (gap + reading.vertical / 1.5 <= gearGap) return ''
  // Keep the sidestep going until the footprint clears.
  if (hazard && target) return 'cross'
  if (!low) return ''
  if (hazard) return 'move'
  if (target) return 'stop'
  return drift >= 0.08 ? 'braking' : ''
}

export function lowRateCue(display: LandingDisplay) {
  const action = lowRateAction(display)
  // One + tap asks for just 0.1 m/s. Keep the target through the
  // intermediate settings, leaving a metre to read the 7 m stop.
  if (action === 'climb' && display.vertical < 0.8 && display.reading.gap < hoverGap - 2)
    return climbAdvice
  return action ? rateCues[action] : ''
}

// Changing the command just as the pilot reaches for Zero rates can
// carry the pads straight across a narrow clear patch. Allow the extra
// tap only when the stop and the slow drop still fit the reserve.
export function canFinishStop(display: LandingDisplay, flight: Flight) {
  const { reading } = display
  const { gap, gravity, east, north, tilt } = reading
  const drift = Math.hypot(east, north)
  const target = Math.hypot(display.east, display.north)
  return (
    gap > lowGap &&
    gap < finalGap &&
    !display.siteHazard &&
    !reading.hazard &&
    reading.eligible &&
    display.canFly &&
    display.throttle > 0 &&
    display.hover >= 0 &&
    display.hover < 1 &&
    display.vertical === 0 &&
    Math.abs(reading.vertical) < settleSpeed &&
    target > 0 &&
    slowTraverse(target, drift, tilt) &&
    flight.ship.deltaV >= gravity * (gap / settleSpeed + 2 * settleSeconds) + drift
  )
}

// Keep the action in the warning itself. The pilot's low-fuel message
// replaces its hover message, and the note can be below the fold.
export function lowFuelCue(
  display: LandingDisplay,
  flight?: Flight,
  autoMenu = false,
  short = false,
): string {
  const { reading: ground, mode } = display
  const { gap, gravity, tilt, vertical } = ground
  const hazard = display.siteHazard || ground.hazard
  if (flight && !hazard && canTryApproach(flight, display))
    return autoMenu ? 'Low fuel · Choose Approach' : 'Low fuel · Try Auto → Approach'
  if (
    flight &&
    (mode === 'level' || mode === 'manual') &&
    gap > finalGap &&
    !hazard &&
    ground.eligible &&
    flight.orbit.energy < 0 &&
    ground.tilt < 5 &&
    Math.hypot(ground.east, ground.north) < 0.5 &&
    (gap > localRange || outgrowsApproach(display, switchSeconds))
  ) {
    const arrest = approachBrake(flight, gravity)
    if (
      arrest > 0 &&
      flight.ship.deltaV >= approachCost(ground, arrest) + (switchSeconds + settleSeconds) * gravity
    ) {
      if (vertical > 0 && display.throttle > 0)
        return gap > localRange
          ? 'Low fuel · Cut · Coast to 5 km'
          : 'Low fuel · Cut · Approach on descent'
      if (!display.throttle)
        return gap > localRange ? 'Low fuel · Coast to 5 km' : 'Low fuel · Coast to peak'
    }
  }
  const risk = hazard && gap <= finalGap ? 'Low fuel · ' + hazard : fuelAdvice
  if (
    !ground.eligible ||
    !flight ||
    !(display.hover >= 0 && display.hover < 1) ||
    gap <= 0 ||
    gap > finalGap
  )
    return risk

  const rough = roughSite(gap, hazard)
  const closeAuto = short ? 'Low fuel · Back to Modes' : 'Low fuel · Close Auto'
  const action = lowRateAction(display)
  const drift = Math.hypot(ground.east, ground.north)
  const rate = mode === 'rate'
  const target = rate ? Math.hypot(display.east, display.north) : 0
  const level = Math.abs(vertical) < settleSpeed
  const holding = rate && display.vertical === 0 && level
  const settling = slowDescent(display) && display.vertical === -settleSpeed && !target
  const approachHover = atApproachHover(display)

  // Settle zeroes both lateral targets. Low over clear ground, keep a
  // separate stop until even the vertical drop alone leaves less than
  // one command's worth of hover. Check drift too before promising power.
  const slow = slowTraverse(target, drift, tilt)
  const hold = (gravity * gap) / settleSpeed
  const lastTap = flight.ship.deltaV < hold + settleSeconds * gravity
  const traverse =
    slow && (gap > lowGap || (display.phase === 'free' && gap >= descentGap && !hazard && lastTap))
  if (action === 'arrest') return autoMenu ? closeAuto : 'Low fuel · ' + rateCues.arrest
  if (action === 'climb' || action === 'hover') {
    // Stop once the sidestep is available instead of spending the last
    // reserve on the climb. Do not offer a hover at an unaffordable site.
    if (gap <= lowGap || flight.ship.deltaV < hold + drift + 2 * settleSeconds * gravity)
      return risk
    return autoMenu ? closeAuto : 'Low fuel · Zero rates to hover'
  }
  if (holding && target && (!traverse || rough)) {
    if (autoMenu) return closeAuto
    if (action === 'cross' && lastTap) return 'Low fuel · Move until clear'
    return 'Low fuel · ' + (action === 'cross' ? rateCues.cross : rateCues.stop)
  }
  if (!level && !settling) return risk
  if ((mode === 'approach' && !approachHover) || (rate && !holding && !settling)) return risk

  // Rate can lean past 10° while braking before its 3 m tilt cap.
  // Allow that turn on a powered Settle only after the pilot selects it.
  const tiltLimit = settling && gap >= 3 && display.throttle > 0 ? 15 : 10
  const correcting =
    rate &&
    !target &&
    (gap > 1.5 ? tilt < tiltLimit : settling && tilt < 6) &&
    drift <= Math.min(1.5, 0.75 + (0.09 * gravity * gap) / settleSpeed)
  const affordable = flight.ship.deltaV >= hold + drift
  // A brief clear patch can pass under the pads during braking. Wait
  // while the usual reserve lasts, then let Settle finish the stop.
  if (action === 'braking' && flight.ship.deltaV >= hold + drift + reserveSeconds * gravity)
    return 'Low fuel · ' + rateCues.braking
  if (!(rate && traverse) && !correcting && (drift >= 0.5 || tilt >= 5)) {
    // After Zero rates the ship can still be turning as drift crosses
    // 0.5 m/s. Keep the braking status until it levels enough to descend.
    const levelling = gap >= 3 && tilt < 20 && drift >= 0.08 && affordable
    if (
      holding &&
      !target &&
      !hazard &&
      gap > 1.5 &&
      (drift >= 0.5 || levelling) &&
      display.throttle > 0
    )
      return 'Low fuel · ' + rateCues.braking
    return risk
  }

  if (hazard) {
    if (!affordable) return risk
    if (rough && approachHover) return 'Low fuel · Rough · Rate to move'
    if (action === 'move') {
      // Budget both Zero rates and Settle before starting a new move.
      if (flight.ship.deltaV < hold + drift + 2 * settleSeconds * gravity) return risk
      return autoMenu ? closeAuto : 'Low fuel · ' + rateCues.move
    }
    if (rough && holding && gap > lowGap && drift < 0.08)
      return autoMenu ? closeAuto : 'Low fuel · Rough · Adjust East or North'
    return risk
  }
  if (!affordable) {
    // At the last opportunity a dry touchdown is possible. Estimate
    // the unpowered tail from the gear's 2 m/s first-contact limit.
    // Keep the risk explicit and never replace Settle with a hover.
    const margin = (2 ** 2 - settleSpeed ** 2) / (2 * settleSpeed)
    if (!rate || flight.ship.deltaV < hold - margin) return risk
    if (settling) return 'Impact risk · Settle −0.5 active'
    return autoMenu ? closeAuto : 'Impact risk · Try Settle −0.5'
  }
  if (settling) return 'Low fuel · Settle −0.5 active'
  if (autoMenu) return closeAuto
  return rate ? 'Low fuel · Settle −0.5 now' : 'Low fuel · Rate → Settle −0.5'
}

/** The local vertical in the ship's axes, with the nose along -Z. */
const seen = { x: 0, y: 0, z: 0 }

/** Radians per second. Positive while the ship tips further over. */
function tipping({ attitude, angularVelocity: w }: Flight['ship'], up: LandingReading['up']) {
  rotate(attitude, up, seen, -1)
  const { x, y } = seen
  const sine = Math.hypot(x, y)
  return sine > 1e-6 ? (w.y * x - w.x * y) / sine : 0
}

// The pilot holds thrust off below a minimum vertical projection. Fly the
// best recovery from the present rotation: turn upright as fast as the jets
// allow, then brake the way the pilot does. That can still leave more than
// the 2 m/s that the gear takes at the ground.
function turnsTooLate(landing: LandingDisplay, ship?: Flight['ship']) {
  const { mode, reading, hover, vertical: rate } = landing
  const { gravity, vertical } = reading
  // Stopping with less than the gear's own height to spare is a risk too.
  let gap = reading.gap - gearGap
  let tilt = (reading.tilt * Math.PI) / 180
  if ((mode !== 'rate' && mode !== 'approach') || !(hover > 0) || tilt < pilotTilt) return false
  let spin = ship ? tipping(ship, reading.up) : 0
  const dt = 0.02
  let speed = vertical
  for (let t = 0; t < 60 && gap > 0; t += dt) {
    const goal = -Math.min(turnRate, tilt)
    spin += Math.max(-maxAlpha * dt, Math.min(maxAlpha * dt, goal - spin))
    tilt += spin * dt
    // Past upright or upside down, the same rotation tips the other way.
    if (tilt < 0 || tilt > Math.PI) {
      tilt = tilt < 0 ? -tilt : 2 * Math.PI - tilt
      spin = -spin
    }
    const lift = Math.cos(tilt)
    const before = speed
    const wanted = gravity + 1.5 * (rate - speed)
    speed += ((lift < minimumLift ? 0 : Math.min((gravity / hover) * lift, wanted)) - gravity) * dt
    gap += ((before + speed) * dt) / 2
    if (lift >= minimumLift && speed > -2) return false
  }
  return speed < -2
}

export function panelDescentAdvice(
  landing: LandingDisplay,
  session?: Pick<Session, 'flight' | 'autopilot' | 'planner'>,
) {
  const { reading, mode, fuel, hover, throttle } = landing
  const { gap, vertical } = reading
  if (landing.settling) return ''
  const manual = mode === 'manual' || mode === 'level'
  const fast = vertical < -0.7
  // Descend started outside the deck leaves its mode set to Manual.
  const auto = session?.autopilot
  if (session && auto?.engaged && auto.request?.program === 'descend')
    return fast && !canBrake(session.flight, landing) ? thrustAdvice : ''
  if (fuel > 0 && turnsTooLate(landing, session?.flight.ship)) return turnAdvice
  const urgent = hover < 1 ? brakeAdvice : thrustAdvice
  // An imminent fall on trim needs braking before a fuel decision.
  if (manual && vertical <= 0 && gap <= localRange && fuel > 0 && hover > 0) {
    const upright = Math.cos((reading.tilt * Math.PI) / 180)
    if (fast && gap < 40) return urgent
    if ((fast || hover >= 1) && trimRisk(reading, throttle, hover, upright)) return urgent
  }
  if (session && manual && gap > localRange && vertical <= 0 && fuel > 0 && hover > 0) {
    // Never replace an urgent braking command with a fuel cue on return.
    const { flight } = session
    const clearance = Math.min(gap, (flight.clearance ?? flight.altitude) - 8)
    if (motionRisk(flight, clearance, throttle, true)) return urgent
  }
  if (
    session &&
    !session.autopilot?.engaged &&
    !session.planner?.guidance &&
    fuel > 0 &&
    mode !== 'ascent' &&
    !landing.message.startsWith('Impact ') &&
    landingFuelRisk(session.flight, landing)
  )
    return fuelAdvice
  if (vertical > 0) return ''
  if (mode === 'approach' && !landing.message.startsWith('Impact ')) return ''
  if (!manual || !(fuel > 0 && hover > 0)) {
    if (!fast || gap >= 40) return ''
    // Never ask for a speed that the pilot in control can no longer reach.
    return landing.message.startsWith('Impact ') ? landing.message : 'Slow descent to 0.5 m/s'
  }
  if (!session || gap <= localRange) return ''
  const { flight } = session
  // A deorbit can cross terrain while the ship is still nearly horizontal.
  const upright = Math.cos((reading.tilt * Math.PI) / 180)
  if (flight.paused || !trimRisk(reading, throttle, hover, upright)) return ''
  const forecast = flightWarning(flight, throttle > 0 ? 'powered' : undefined)
  return forecast?.startsWith('Impact risk') || forecast?.startsWith('Terrain risk') ? forecast : ''
}
