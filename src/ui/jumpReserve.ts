import type { Session } from '../core/contracts'
import { portIds, portNames } from '../core/ports'
import { fuelLabel } from '../game/jump'
import { baseJumpFuelKg, jumpCost } from '../game/payload'
import { engineExhaust } from '../ship/burn'

/** A transfer already budgets every margin. Compare the remaining mass
 * with what a fitted drive (or the first drive the pilot could buy) costs. */
export function transferReserve(
  { flight, journal }: Pick<Session, 'flight' | 'journal'>,
  kg: number,
) {
  const { jump } = journal.upgrades
  const { fuelKg } = jumpCost(jump || 1, flight.outfit, flight.merit)
  const limited = kg < 2 * fuelKg
  if (journal.mode === 'sandbox')
    return {
      confirm: false,
      warning: limited ? 'Low fuel · Flights → New & saved flights → Service → Refuel.' : '',
    }

  const port = portIds.find((id) => id === flight.primary.body.id)
  const stop = port
    ? `Before leaving, check if you can refuel at ${portNames[port]} via Flights → Space stations.`
    : 'Consider a cheaper route. Only Sol stations offer refuelling.'
  // A stock lunar return can cover the two basic fares with little to spare.
  if (!limited)
    return { confirm: false, warning: port === 'moon' && kg < 3 * baseJumpFuelKg ? stop : '' }

  const confirm = kg < fuelKg
  const fare = fuelLabel(fuelKg)
  const drive = jump ? 'Your drive' : 'A basic drive'
  const risk = confirm
    ? `You could be stranded. ${drive} needs ${fare} per jump.`
    : `Fuel for one jump only. ${drive} needs ${fare} each way.`
  return { confirm, warning: risk + ' ' + stop }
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
