import type { Body, Outfit } from '../core/contracts'
import { rankFor } from '../core/missions'

export const spectrometerBonusPercent = 50
export const relayDiscountPercent = 20
export const baseJumpFuelKg = 500
export const stationApproachFuelKg = 100
/** Preferred after transfer. A basic outward and return jump plus an approach. */
export const onwardFuelKg = 2 * baseJumpFuelKg + stationApproachFuelKg
export const baseScanSeconds = 4
const baseScanMetres = 1_000_000
export const baseDustMetres = 500_000

// Like assisted insertion, leave 100 km above the air on deep worlds.
// Round the limit up to a whole kilometre so the displayed edge is usable.
export function dustRange(body: Body) {
  const topKm = Math.ceil((body.atmosphere?.top ?? 0) / 1000)
  return Math.max(baseDustMetres, (topKm + 100) * 1000)
}

// Keep both percentages integral until the final division. A limit that
// displays as 3450 km must include a ship exactly 3,450,000 metres away.
export function scanRange(level: number, outfit?: Outfit, merit?: number) {
  const bonus = outfit?.payload === 'spectrometer' ? spectrometerBonusPercent : 0
  const factor = (100 + bonus) * (100 + rankFor(merit).scanner)
  return (baseScanMetres * (1 + level) * factor) / 10_000
}

export function scannerScale(level: number, outfit?: Outfit, merit?: number) {
  return scanRange(level, outfit, merit) / baseScanMetres
}

export function jumpCost(level: number, outfit?: Outfit, merit?: number) {
  if (!Number.isInteger(level) || level < 1 || level > 3) return { fuelKg: 0, afterJumpSeconds: 0 }
  const discount = outfit?.payload === 'relay' ? relayDiscountPercent : 0
  const factor = (100 - discount) * (100 - rankFor(merit).drive)
  const divisor = 10_000 * level
  return { fuelKg: (baseJumpFuelKg * factor) / divisor, afterJumpSeconds: (60 * factor) / divisor }
}
