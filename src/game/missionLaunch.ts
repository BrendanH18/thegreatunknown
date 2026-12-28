import { farSide, floorRadius } from '../autopilot/orbits'
import { accelerationOf } from '../autopilot/surfaceThrust'
import type { Flight, Mission, MissionProof, MissionScene } from '../core/contracts'
import { baselineDegrees, readingAngle } from '../core/missions'
import { airSample, evaluateAir } from '../physics/air'
import { inner, norm } from '../physics/vectors'
import { engineExhaust, thrust } from '../ship/burn'
import { ascentEstimate, ascentGoal } from '../ship/landingAscent'
import { remainingEvents } from './journalCapacity'
import { jumpCost } from './payload'

// From rest on the pads all inertial speed comes from the world's rotation.
// Thin air still costs a full assisted ascent for an orbit or a station.
function canAscend(flight: Flight) {
  const { primary, ship } = flight
  const { body } = primary
  const r = norm(ship.position)
  const gravity = body.mu / (r * r)
  const full = accelerationOf(ship)
  const floor = floorRadius(body, null)
  const speed = norm(ship.velocity)
  if (full <= gravity || (body.atmosphere?.density ?? 0) > 0.02) return false
  if (ship.deltaV + speed < Math.sqrt(body.mu * (2 / r - 1 / floor))) return false
  const goal = ascentGoal(body, floor, farSide(flight, primary))
  return (
    goal >= floor + 5_000 &&
    ship.deltaV >= ascentEstimate(body, r, goal, gravity, 0, speed, full).need
  )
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
  const { x, y, z } = flight.ship.position
  const r = norm(flight.ship.position)
  return readingAngle(first, { x: x / r, y: y / r, z: z / r }) >= baselineDegrees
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

function upLabel(speed: number) {
  return speed >= 1000 ? (speed / 1000).toFixed(3) + ' km/s' : speed + ' m/s'
}

// Estimate a vertical Level burn at full throttle, then coast. Sample along
// the pole for zero wind and no help from rotation. One-second steps only
// price the instruction, including drag, a short Rate launch and time to Cut.
function canBoost({ flight, journal }: MissionScene, speed: number, reserve: number, up = 3) {
  const { ship, primary, altitude } = flight
  const { body } = primary
  const { pole, mu, radius } = body
  let r = radius + altitude
  const g = mu / (r * r)
  if (accelerationOf(ship) <= g) return false
  const exhaust = engineExhaust(journal.upgrades.engine)
  const rate = thrust / exhaust
  let mass = ship.dryMass + ship.fuel
  if (ship.landed) mass *= Math.exp(-(3 + 6 * g) / exhaust)
  const air = airSample()
  const trial = { position: { ...pole }, velocity: { ...pole } }
  let cut = false
  const goal = ship.landed ? r + gapKm(flight) * 1000 : radius + openHeight(flight)
  for (let second = 0; second < 600 && up > 0; second++) {
    if (r >= goal) return true
    if (up >= speed) cut = true
    const burn = cut ? 0 : rate
    if (mass - burn < ship.dryMass + reserve + rate) return false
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
    const change = (cut ? 0 : thrust / mass) - mu / (r * r) - air.dragRate * up
    r += up + change / 2
    up += change
    mass -= burn
  }
  return false
}

const service = 'Flights → New & saved flights → Service → Refuel'

function gapKm(flight: Flight) {
  return Math.ceil((openHeight(flight) - flight.altitude) / 1000) + 1
}

// Keep the instruction through a vertical climb. A normal pass, descent or
// orbit insertion must keep its own guidance, even with little fuel left.
function climbAdvice(
  scene: MissionScene,
  action: string | undefined,
  jumps: number,
  reserve: number,
) {
  const { flight, landingOpen } = scene
  const { primary, ship, altitude, controls, orbit } = flight
  const { body } = primary
  const up = inner(ship.position, ship.velocity) / norm(ship.position)
  if (up < -0.1) return
  const { position: p, velocity: v } = ship
  const { spinRate, pole } = body
  const radial = up / norm(p)
  const drift = Math.hypot(
    v.x - radial * p.x - spinRate * (pole.y * p.z - pole.z * p.y),
    v.y - radial * p.y - spinRate * (pole.z * p.x - pole.x * p.z),
    v.z - radial * p.z - spinRate * (pole.x * p.y - pole.y * p.x),
  )
  if (drift > 60) return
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
  if (canAscend(flight)) {
    if (landingOpen && up <= 4 && altitude < 20_000)
      return {
        detail: 'Auto → To orbit',
        hint: 'Start the assisted climb while the ship is still rising slowly.',
      }
    return
  }
  const sandbox = scene.journal.mode === 'sandbox'
  if (!sandbox && (!reserve || ship.fuel < reserve || remainingEvents(scene.journal) < jumps))
    return
  const clear = altitude > openHeight(flight) && !flight.density
  if (clear && sandbox && ship.fuel === 18000) return
  const speed = cutSpeed(flight)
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
  if (!landingOpen) return
  const coasting =
    !controls.throttle && orbit.apoapsis && orbit.apoapsis > body.radius + openHeight(flight)
  if (!coasting && up < speed && !canBoost(scene, speed, sandbox ? 0 : reserve, up)) return
  const detail = coasting
    ? 'Coast clear · ' + (sandbox ? 'Service → Refuel' : 'Check jump fares')
    : up >= speed
      ? 'Cut thrust · Coast clear'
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
  if (
    !ship.landed &&
    (flight.orbit.periapsis >= primary.body.radius ||
      altitude > openHeight(flight) + 5000 ||
      flight.station?.selected)
  )
    return
  const reading = next === 'reading' && here && localReading(flight, mission)
  const action = reading ? 'Scan at 1×' : surveyAction(scene, mission, next, here)
  const jumps = flight.sources[0]?.body.id === mission.systemId ? 2 : 1
  const reserve = jumps * jumpCost(journal.upgrades.jump, scene.shipLog.outfit, scene.merit).fuelKg
  if (!ship.landed) return climbAdvice(scene, action, jumps, reserve)
  const direct = canAscend(flight)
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

  const sandbox = journal.mode === 'sandbox'
  const speed = cutSpeed(flight)
  if (
    (sandbox || (reserve && remainingEvents(journal) >= jumps)) &&
    canBoost(scene, speed, sandbox ? 0 : reserve)
  ) {
    const km = gapKm(flight)
    const route = sandbox
      ? service
      : jumps === 2
        ? 'Galaxy to check both fares before jumping away and back'
        : 'Galaxy to review the return jump'
    return {
      detail: 'Launch → Level → Full throttle · ' + (sandbox ? 'Service' : 'Jump'),
      hint: `At Pad gap 6 m choose Level and full throttle. Cut at Up ${upLabel(speed)}. Coast to Pad gap ${km} km, close the panel at 1× and use ${route}.`,
    }
  }
  return {
    detail: fuel + 'Check saved flights',
    hint: 'Check Flights → New & saved flights for an earlier checkpoint. There is no fuel service on the ground.',
  }
}
