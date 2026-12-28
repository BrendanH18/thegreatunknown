import { farSide, floorRadius } from '../autopilot/orbits'
import { accelerationOf } from '../autopilot/surfaceThrust'
import type { Flight, Mission, MissionProof, MissionScene } from '../core/contracts'
import { baselineDegrees } from '../core/missions'
import { airSample, evaluateAir } from '../physics/air'
import { bearingSite } from '../physics/bearingPlan'
import { cross, inner, norm } from '../physics/vectors'
import { engineExhaust, thrust } from '../ship/burn'
import { ascentEstimate, ascentGoal } from '../ship/landingAscent'
import { remainingEvents } from './journalCapacity'
import { needsSurveyTurn, turnAdvice } from './missionBearing'
import { separation } from './missionOrbit'
import { jumpCost } from './payload'
import { driveTrade, price, upgradeNames } from './upgradeCosts'
import { journalLimit } from './validation'

// Match To orbit's fuel check. Total speed counts towards the energy
// minimum, but only motion along the launch heading buys orbital speed.
function canAffordAscent(flight: Flight, up = 0) {
  const { primary, ship } = flight
  const { body } = primary
  const floor = floorRadius(body, null)
  // Higher coasts can pass even the target orbit. Price from the
  // highest legal starting radius there, never a negative climb.
  const r = Math.min(norm(ship.position), floor)
  const gravity = body.mu / (r * r)
  const full = accelerationOf(ship)
  const speed = norm(ship.velocity)
  if (full <= gravity || (body.atmosphere?.density ?? 0) > 0.02) return false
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

function upLabel(speed: number) {
  return speed >= 1000 ? (speed / 1000).toFixed(3) + ' km/s' : speed + ' m/s'
}

// Three seconds to react plus one display refresh and input latency.
const cutDelay = 3.25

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
  const goal = ship.landed ? r + gapKm(flight) * 1000 : radius + openHeight(flight)
  for (let second = 0; second < 600 && up > 0; second++) {
    if (up >= speed) cut = true
    if (cut && r >= goal) return mass - ship.dryMass - allowance
    const burn = cut ? 0 : rate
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
    const change = (cut ? 0 : thrust / mass) - mu / (r * r) - air.dragRate * up
    const dt = paid && !cut && up + change >= speed ? (speed - up) / change : 1
    r += dt * (up + (change * dt) / 2)
    up += change * dt
    mass -= burn * dt
    if (mass < ship.dryMass + allowance) return -1
  }
  return -1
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

const service = 'Flights → New & saved flights → Service → Refuel'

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
function bearingClimb(scene: MissionScene, up: number, repeat: boolean) {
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
  const scan = repeat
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
    if (!site || left < reserve) {
      if (slow || !canHop(flight, gap)) return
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
function climbSpeed({ primary, ship }: Flight) {
  const up = inner(ship.position, ship.velocity) / norm(ship.position)
  if (up < -0.1) return
  const { position: p, velocity: v } = ship
  const { spinRate, pole } = primary.body
  const radial = up / norm(p)
  const drift = Math.hypot(
    v.x - radial * p.x - spinRate * (pole.y * p.z - pole.z * p.y),
    v.y - radial * p.y - spinRate * (pole.z * p.x - pole.x * p.z),
    v.z - radial * p.z - spinRate * (pole.x * p.y - pole.y * p.x),
  )
  if (drift <= 60) return up
}

function climbAdvice(
  scene: MissionScene,
  action: string | undefined,
  jumps: number,
  reserve: number,
  up: number,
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
  const clear = altitude > openHeight(flight) && !flight.density
  if (clear && sandbox && ship.fuel === 18000) return
  const speed = cutSpeed(flight)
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
  if (up < speed && boostFuel(scene, speed, up, !sandbox) < (sandbox ? 0 : reserve)) {
    if (sandbox) return
    return {
      detail: `Low fuel · Keep ${Math.ceil(reserve)} kg for fares`,
      hint: 'The full climb may leave too little fuel. Check Flights → New & saved flights for an earlier checkpoint.',
    }
  }
  const detail =
    up >= speed ? 'Cut thrust · Coast clear' : 'Level · Full throttle to Up ' + upLabel(speed)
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
  if (baseline && !reading && needsSurveyTurn(flight)) {
    const bearing = bearingClimb(scene, up, !!first)
    if (bearing || !ship.landed) return bearing
    if (journal.mode !== 'sandbox')
      return {
        detail: (!ship.fuel ? 'Out of fuel' : 'No survey course') + ' · Check saved flights',
        hint: 'Check Flights → New & saved flights for an earlier checkpoint. A vertical launch alone won’t put the ship in orbit.',
      }
  }
  const action = reading ? 'Scan at 1×' : surveyAction(scene, mission, next, here)
  const jumps = flight.sources[0]?.body.id === mission.systemId ? 2 : 1
  const reserve = jumps * jumpCost(journal.upgrades.jump, scene.shipLog.outfit, scene.merit).fuelKg
  if (!ship.landed) return climbAdvice(scene, action, jumps, reserve, up)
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

  const sandbox = journal.mode === 'sandbox'
  const speed = cutSpeed(flight)
  if (sandbox || remainingEvents(journal) >= jumps) {
    const trade = driveTrade(journal)
    const engine = trade?.item === 'engine' ? 0 : journal.upgrades.engine
    const left = boostFuel(scene, speed, 3, !sandbox, engine)
    if (!sandbox && (!reserve || left < reserve)) {
      const purchase = driveAdvice(scene, jumps, left, trade)
      if (purchase) return purchase
    } else if (left >= 0) {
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
  }
  return {
    detail: fuel + 'Check saved flights',
    hint: 'Check Flights → New & saved flights for an earlier checkpoint. There is no fuel service on the ground.',
  }
}
