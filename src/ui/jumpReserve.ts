import type { Session } from '../core/contracts'
import { highOrbitFeeKg, portIds, portNames } from '../core/ports'
import { returnViaStar } from '../game/guide'
import { fuelLabel } from '../game/jump'
import { needsStormwatchLift } from '../game/missionBrief'
import { baseJumpFuelKg, dustRange, jumpCost, stationApproachFuelKg } from '../game/payload'
import { engineExhaust } from '../ship/burn'

const service = 'Flights → New & saved flights → Service → Refuel.'

/** Keep a navigation refusal focused on the next hop or orbit change.
 * Only point to fuel when the solver priced a route and found a shortfall. */
export function transferAlternative(
  { flight, journal }: Pick<Session, 'flight' | 'journal'>,
  target: string,
  needsFuel: boolean,
) {
  const { primary, ship, orbit } = flight
  if (target === 'saturn' && needsStormwatchLift(flight) && !ship.landed)
    return ' · For high orbit, dock at Stormwatch via Flights → Space stations.'
  if (!needsFuel || ship.landed) return ''
  if (journal.mode === 'sandbox' && ship.fuel < 9000) return ' · ' + service
  const port = portIds.find((id) => id === primary.body.id)
  const local = orbit.apoapsis && orbit.apoapsis < primary.soi
  if (
    port &&
    port !== target &&
    local &&
    (ship.fuel < 9000 ||
      (port === 'mars' && target === 'earth' && ship.fuel <= 18_000 - stationApproachFuelKg))
  )
    return ` · Check for fuel at ${portNames[port]} via Flights → Space stations.`
  const { id, parentId } = primary.body
  if (target !== 'earth' || id === target || (id !== 'sun' && parentId !== 'sun')) return ''

  const via = returnViaStar(flight, journal)
  if (via === 'jump') {
    const fare = jumpCost(journal.upgrades.jump, flight.outfit, flight.merit).fuelKg
    return ` · In Maps → Galaxy, jump to another star, then back to Sol (${fuelLabel(fare)} each way).`
  }
  if (typeof via === 'number')
    return ` · Flights → Upgrades. Fit Jump drive ${via}, then jump to another star and back to Sol.`
  if (via === 'trade')
    return ' · Flights → Upgrades · Trade for a jump drive. Then jump to another star and back to Sol.'
  if (local && (via === 'scan' || via === 'dust')) {
    const dust = orbit.periapsis - primary.body.radius <= dustRange(primary.body)
    const action =
      via === 'dust'
        ? 'Collect dust here'
        : 'Scan ' + primary.body.name + (dust ? ' and collect dust' : '')
    return ` · ${action} near periapsis. Check Flights → Upgrades for a jump drive, then jump out and back to Sol.`
  }
  if (!local || id === 'sun') return ''
  if (id === 'saturn') return ' · Check Fly to… → Jupiter as a first stop.'
  if (id === 'jupiter')
    return needsStormwatchLift(flight)
      ? ' · Check high orbit at Stormwatch via Flights → Space stations, then review a stop at Mars.'
      : ' · Check a stop at Mars. A later departure may help.'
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
  const departureFuel = 18_000 - (port === 'jupiter' ? highOrbitFeeKg : 0)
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
