import type { Flight, LandingDisplay, LandingReading, Session } from '../core/contracts'
import { flightWarning } from '../game/guide'
import { inner } from '../physics/vectors'
import { rotate } from '../ship/attitude'
import { thrust } from '../ship/burn'

const localRange = 5000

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

// Warn in flight only if even coasting to the pads and stopping
// instantly looks unaffordable. Allow 5 m/s for uncertainty and gear
// contact. Use the current gravity and credit sideways motion for the
// radial support it would provide at the bottom of the fall.
function landingFuelRisk(flight: Flight, reading: LandingReading) {
  const { ship, primary } = flight
  const { gravity, gap, vertical } = reading
  if (gap < 40 || gap > localRange || vertical >= 0.08 || primary.body.atmosphere) return false
  const radius = primary.body.radius + flight.altitude
  const pads = radius - gap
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
      (local.mode === 'rate' && local.vertical < -0.7 && gap < 40) ||
      local.message.startsWith('Low fuel')
    )
      return false
    if (local.mode === 'approach') {
      // Approach targets an 8 m hover and caps its braking acceleration.
      const arrest = Math.min(4, 0.6 * brake)
      need = fallCost(vertical, gap - 8, gravity, arrest) + turn * gravity
    } else if (local.mode === 'rate' && local.vertical <= 0) {
      // Rate brakes to the requested speed. Subtract the distance spent
      // braking (including the final stop), then budget gravity for the
      // rest of the descent. Even a hover needs fuel to get down later.
      const remaining = Math.max(0, gap - stopping)
      const hold = local.vertical < 0 ? (gravity * remaining) / -local.vertical : 0
      need += Math.max(hold, fallCost(0, remaining, gravity, brake))
    }
    need += Math.hypot(east, north)
  }
  return ship.deltaV >= need + 15 * gravity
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
export const thrustAdvice = 'Impact risk · Check thrust'
export const fuelAdvice = 'Low fuel · Impact risk'

export function panelDescentAdvice(
  landing: LandingDisplay,
  session?: Pick<Session, 'flight' | 'autopilot' | 'planner'>,
) {
  const { reading, mode, fuel, hover, throttle } = landing
  const { gap, vertical } = reading
  if (landing.settling) return ''
  if (
    session &&
    !session.autopilot?.engaged &&
    !session.planner?.guidance &&
    fuel > 0 &&
    mode !== 'ascent' &&
    !(mode === 'rate' && landing.vertical > 0) &&
    landingFuelRisk(session.flight, reading)
  )
    return fuelAdvice
  if (vertical > 0) return ''
  const fast = vertical < -0.7
  // Descend started outside the deck leaves its mode set to Manual.
  const auto = session?.autopilot
  if (session && auto?.engaged && auto.request?.program === 'descend')
    return fast && !canBrake(session.flight, landing) ? thrustAdvice : ''
  if (mode === 'approach' && !landing.message.startsWith('Impact ')) return ''
  const manual = mode === 'manual' || mode === 'level'
  if (!manual || !(fuel > 0 && hover > 0)) return fast && gap < 40 ? 'Slow descent to 0.5 m/s' : ''
  // Keep the warning even when the ship lacks the lift to recommend Rate.
  const urgent = hover < 1 ? brakeAdvice : thrustAdvice
  if (fast && gap < 40) return urgent
  const upright = Math.cos((reading.tilt * Math.PI) / 180)
  if (gap <= localRange)
    return (fast || hover >= 1) && trimRisk(reading, throttle, hover, upright) ? urgent : ''
  if (!session) return ''
  const { flight } = session
  // Opening the deck replaces reference altitude with a terrain sample.
  // Keep the earlier of the two warnings, including over a valley.
  const clearance = Math.min(gap, (flight.clearance ?? flight.altitude) - 8)
  if (motionRisk(flight, clearance, throttle, true)) return urgent
  // A deorbit can cross terrain while the ship is still nearly horizontal.
  if (flight.paused || !trimRisk(reading, throttle, hover, upright)) return ''
  const forecast = flightWarning(flight, throttle > 0 ? 'powered' : undefined)
  return forecast?.startsWith('Impact risk') || forecast?.startsWith('Terrain risk') ? forecast : ''
}
