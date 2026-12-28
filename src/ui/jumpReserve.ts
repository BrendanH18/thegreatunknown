import { floorRadius } from '../autopilot/orbits'
import type { Flight, Session, TransferShortfall } from '../core/contracts'
import { highOrbitFeeKg, portIds, portNames } from '../core/ports'
import {
  considerDetour,
  jupiterDetour,
  returnViaStar,
  surveyMoonPlan,
  tradeCourse,
  twoFareUpgrade,
} from '../game/guide'
import { fuelLabel } from '../game/jump'
import { needsStormwatchLift } from '../game/missionBrief'
import { baseJumpFuelKg, dustRange, jumpCost, stationApproachFuelKg } from '../game/payload'
import { engineExhaust } from '../ship/burn'

const service = 'Flights → New & saved flights → Service → Refuel.'
const stormwatchDeparture =
  ' · Dock at Stormwatch via Flights → Space stations. Service ship → Quote high orbit. Recheck the route from there.'
const shepherdDeparture =
  ' · A full tank falls short here. Try Shepherd via Flights → Space stations. Dock, then Service ship → Depart → Move clear. Recheck the route.'
const tankKg = 18_000
// These moons priced above a full tank from Shepherd even at engine 3.
const shortFromShepherd = new Set(['tethys', 'dione', 'rhea', 'hyperion'])
// Only these departures usually fit a stock engine at the berth.
const readyFromShepherd = new Set(['titan', 'iapetus', 'phoebe'])

// A priced refusal can also be an incoming encounter. Around Saturn,
// stay between moon bands, outside the four-SOI approach range used by
// underway(). At Jupiter keep the lift below the moons or in a circular
// orbit at Io's distance, well clear of Io itself.
function stationDepartureOrbit({ orbit, primary, sources, ship }: Flight) {
  const high = orbit.apoapsis
  if (!high || high >= primary.soi) return false
  return sources.every(({ body, frame, soi }) => {
    if (body.parentId !== primary.body.id) return true
    if (!body.orbit) return false
    const { periapsis, eccentricity } = body.orbit
    const far = (periapsis * (1 + eccentricity)) / (1 - eccentricity)
    if (primary.body.id === 'saturn')
      return high < periapsis - 4 * soi || orbit.periapsis > far + 4 * soi
    if (high < periapsis - soi) return true
    if (body.id !== 'io' || orbit.eccentricity >= 1e-4) return false
    const { x, y, z } = frame.position
    const p = ship.position
    return high <= far + soi && Math.hypot(p.x - x, p.y - y, p.z - z) > 2 * soi
  })
}

/** Keep a navigation refusal focused on the next hop or orbit change.
 * Only point to fuel when the solver priced a route and found a shortfall. */
export function transferAlternative(
  { flight, journal }: Pick<Session, 'flight' | 'journal'>,
  target: string,
  { needsFuel, shortfallDeltaV = 0 }: TransferShortfall,
) {
  const { primary, ship, orbit } = flight
  if (ship.landed) return ''
  // A refill can only add the difference between the two rocket-equation
  // budgets. Compare with the unrounded deficit on this course. A station
  // visit changes the orbit and time, so the pilot must check a fresh quote.
  const sandbox = journal.mode === 'sandbox'
  const { id, parentId } = primary.body
  const destination =
    id === 'jupiter' ? flight.sources.find(({ body }) => body.id === target)?.body : undefined
  const lift = !sandbox && !!destination && destination.parentId === parentId
  const refill = tankKg - (lift ? highOrbitFeeKg : 0)
  const extra = refill - ship.fuel
  // Station service also replaces the ablator. Sandbox Refuel leaves it alone.
  const servicedMass = sandbox ? ship.dryMass : 6000
  // Subtract the two budgets exactly as the transfer quote does. Changing
  // the order of operations can reject a capture that uses the last m/s.
  const exhaust = engineExhaust(journal.upgrades.engine)
  const gain =
    exhaust * Math.log((servicedMass + refill) / servicedMass) -
    exhaust * Math.log((ship.dryMass + ship.fuel) / ship.dryMass)
  const fits = needsFuel && shortfallDeltaV > 0 && shortfallDeltaV <= gain
  if (target === 'saturn' && !fits && needsStormwatchLift(flight))
    return ' · For high orbit, dock at Stormwatch via Flights → Space stations.'
  // A navigation refusal can still precede a scan that closes the only
  // viable exchange. Preserve the solver's reason and flag that choice.
  const moon = parentId !== 'sun' && considerDetour(flight)
  const returning = target === 'earth' || (moon && target === parentId)
  const plan = returning && twoFareUpgrade(flight, journal)
  const home = target === 'earth' ? ' · ' : ' · For Earth instead · '
  if (plan && plan.via === 'trade') return home + plan.reason
  if (!needsFuel) return ''
  if (plan && (plan.via === 'approach' || plan.via === 'short')) return home + plan.reason
  const port = portIds.find((port) => port === id)
  const local = orbit.apoapsis && orbit.apoapsis < primary.soi
  const jovianMoon = destination?.parentId === 'jupiter'
  const freeOrbit =
    (jovianMoon || port === 'saturn') &&
    local &&
    !flight.station?.docked &&
    !flight.station?.selected &&
    orbit.periapsis > floorRadius(primary.body, null)
  const canSuggestLift = freeOrbit && jovianMoon && (target === 'callisto' || target === 'ganymede')
  if (fits && extra >= stationApproachFuelKg) {
    if (sandbox) return ' · ' + service
    if (port && port !== target && local) {
      // A refill here would cover the estimate, but the station moves
      // the ship. Only the two outer moons fit the tested lift budget.
      if (canSuggestLift) return stormwatchDeparture
      if (jovianMoon || (port === 'saturn' && shortFromShepherd.has(target)))
        return ` · Docking at ${portNames[port]} changes your orbit. Even a full tank there may fall short.`
      const stop = lift ? 'fuel and high orbit' : 'fuel'
      return ` · Check for ${stop} at ${portNames[port]} via Flights → Space stations. Review the route again after service.`
    }
  }
  const canSuggestShepherd = freeOrbit && port === 'saturn' && readyFromShepherd.has(target)
  if (
    (canSuggestLift || canSuggestShepherd) &&
    shortfallDeltaV > 0 &&
    stationDepartureOrbit(flight)
  ) {
    // An immediate return to the same berth can repeat a bad departure
    // window. The live station sample only exists within 30 km.
    if (canSuggestShepherd && flight.station?.id === port)
      return ' · You’re near Shepherd. Once clear, let time pass in flight and recheck the route.'
    if (!fits) return canSuggestLift ? stormwatchDeparture : shepherdDeparture
  }
  // A round trip through the Atlas always returns to Earth, even when
  // the unaffordable departure from Jupiter was for a different planet.
  const jovianDeparture = lift && local && shortfallDeltaV > 0
  if (
    (!returning && !jovianDeparture) ||
    id === target ||
    (id !== 'sun' && parentId !== 'sun' && !moon)
  )
    return !lift && extra >= stationApproachFuelKg && shortfallDeltaV > gain
      ? ' · Even a full tank falls short of this estimate.'
      : ''

  const via = plan ? plan.via : returnViaStar(flight, journal)
  if (via === 'jump') {
    const fare = jumpCost(journal.upgrades.jump, flight.outfit, flight.merit).fuelKg
    return `${home}In Maps → Galaxy, jump to another star, then back to Sol (${fuelLabel(fare)} each way).`
  }
  if (typeof via === 'number')
    return (
      home +
      'Flights → Upgrades. ' +
      (plan ? plan.reason : `Reach Jump drive ${via}, then jump to another star and back to Sol.`)
    )
  if (via === 'trade') {
    if (tradeCourse(flight)) return home + 'Check the course before trading your upgrade.'
    return (
      home +
      'Flights → Upgrades · Trade for a jump drive. Then jump to another star and back to Sol.'
    )
  }
  if (local && (via === 'scan' || via === 'dust')) {
    const dust = orbit.periapsis - primary.body.radius <= dustRange(primary.body)
    const action =
      via === 'dust'
        ? 'Collect dust here'
        : 'Scan ' + primary.body.name + (dust ? ' and collect dust' : '')
    if (plan) return `${home}${action} near periapsis. Flights → Upgrades. ${plan.reason}`
    return `${home}${action} near periapsis. Check Flights → Upgrades for a jump drive, then jump out and back to Sol.`
  }
  if (!local || id === 'sun') return ''
  if (id === 'saturn') return ' · Check Fly to… → Jupiter as a first stop.'
  if (jovianDeparture) {
    const detour = jupiterDetour(flight, journal)
    if (detour === 'fuel')
      return home + 'Check fuel for two jumps at Stormwatch via Flights → Space stations.'
    if (detour === 'lift')
      return ' · For a moon survey, dock at Stormwatch via Flights → Space stations. Service ship → Quote high orbit.'
    if (!detour) return ' · Check Flights → New & saved flights for an earlier checkpoint.'
    return home + 'Check ' + surveyMoonPlan(flight, journal, detour)
  }
  if (!port)
    return ' · No station here. Check Flights → New & saved flights for an earlier checkpoint.'
  return ''
}

/** A transfer already budgets every margin. Compare the remaining mass
 * with what a fitted drive (or the first drive the pilot could buy) costs. */
export function transferReserve(
  { flight, journal }: Pick<Session, 'flight' | 'journal'>,
  kg: number,
  route?: { destination: string; underway?: boolean; captureRisk?: boolean },
) {
  const { destination, underway, captureRisk } = route ?? {}
  const arrivingAt = underway ? destination : undefined
  const { jump } = journal.upgrades
  const { fuelKg } = jumpCost(jump || 1, flight.outfit, flight.merit)
  const limited = kg < 2 * fuelKg
  if (journal.mode === 'sandbox')
    return {
      confirm: false,
      warning: limited ? 'Low fuel · ' + service : '',
    }

  // Once the ship is on its way, a departure stop is no longer an option.
  const port = portIds.find((id) => id === (arrivingAt ?? flight.primary.body.id))
  // Damping spends fuel on the first tick. Only recommend another stop
  // if it could add at least the station approach allowance to the tank.
  // At Stormwatch the same high departure would also cost another lift.
  const departureFuel = tankKg - (port === 'jupiter' ? highOrbitFeeKg : 0)
  const nearFull = departureFuel - flight.ship.fuel < stationApproachFuelKg
  const after = captureRisk ? 'If you reach orbit' : 'After capture'
  const stop =
    !arrivingAt && nearFull
      ? ''
      : port
        ? (arrivingAt ? after : 'Before leaving') +
          `, check if you can refuel at ${portNames[port]} via Flights → Space stations.`
        : (arrivingAt ? '' : 'Consider a cheaper route. ') + 'Only Sol stations offer refuelling.'
  // A tight but affordable return from a world without service needs both
  // fares. Leave the stronger one-way and stranding warnings intact.
  if (
    !limited &&
    kg < 3 * fuelKg &&
    destination &&
    flight.sources[0]?.body.id === 'sun' &&
    !portIds.some((id) => id === destination)
  ) {
    const world = flight.sources.find((s) => s.body.id === destination)?.body.name
    if (world)
      return {
        confirm: false,
        warning: `No station at ${world}. Keep fuel for two jumps (${fuelLabel(fuelKg)} each).`,
      }
  }
  // A stock lunar return can cover the two basic fares with little to spare.
  if (!limited)
    return {
      confirm: false,
      warning: (arrivingAt ? !!port : port === 'moon') && kg < 3 * baseJumpFuelKg ? stop : '',
    }

  const confirm = kg < fuelKg
  const fare = fuelLabel(fuelKg)
  const drive = jump ? 'Your drive' : 'A basic drive'
  const hazard = captureRisk ? 'You could miss orbit and be stranded.' : 'You could be stranded.'
  const risk = confirm
    ? `${hazard} ${drive} needs ${fare} per jump.`
    : `Fuel for one jump only. ${drive} needs ${fare} each way.`
  return { confirm, warning: stop ? risk + ' ' + stop : risk }
}

// Snapshot the two Δv limits while the planner is paused. A draft can
// change between HUD samples. Its budget must not borrow a live ship.
export function jumpReserve({ flight, journal }: Pick<Session, 'flight' | 'journal'>) {
  const { jump, engine } = journal.upgrades
  if (!jump) return null
  const { fuel, dryMass } = flight.ship
  const { fuelKg } = jumpCost(jump, flight.outfit, flight.merit)
  const exhaust = engineExhaust(engine)
  const budget = (kg: number) => exhaust * Math.log1p((fuel - kg) / (dryMass + kg))
  return { basic: budget(baseJumpFuelKg), fitted: budget(fuelKg), fuelKg }
}

export function reserveWarning(reserve: ReturnType<typeof jumpReserve>, deltaV: number) {
  if (!reserve || !(deltaV > 0 && deltaV > reserve.basic)) return ''
  const fare = fuelLabel(reserve.fuelKg)
  const risk =
    deltaV > reserve.fitted
      ? `Low fuel · This plan may leave less than ${fare} for a jump.`
      : `Low reserve · Under ${baseJumpFuelKg} kg may remain. Your jump costs ${fare}.`
  return risk + ' Free refuelling at Sol stations.'
}
