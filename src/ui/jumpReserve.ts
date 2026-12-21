import type { Session } from '../core/contracts'
import { fuelLabel } from '../game/jump'
import { baseJumpFuelKg, jumpCost } from '../game/payload'
import { engineExhaust } from '../ship/burn'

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
