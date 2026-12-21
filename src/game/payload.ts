import type { Outfit } from '../core/contracts'

export const spectrometerBonusPercent = 50
export const relayDiscountPercent = 20
export const baseScanSeconds = 4

// The spectrometer improves the whole scanner, including its level-zero capability.
export function scannerScale(level: number, outfit?: Outfit) {
  const bonus = outfit?.payload === 'spectrometer' ? spectrometerBonusPercent : 0
  return (1 + level) * (1 + bonus / 100)
}

export function scanRange(level: number, outfit?: Outfit) {
  return 1_000_000 * scannerScale(level, outfit)
}

export function jumpCost(level: number, outfit?: Outfit) {
  if (!Number.isInteger(level) || level < 1 || level > 3) return { fuelKg: 0, afterJumpSeconds: 0 }
  const discount = outfit?.payload === 'relay' ? relayDiscountPercent : 0
  const factor = 1 - discount / 100
  return { fuelKg: (500 * factor) / level, afterJumpSeconds: (60 * factor) / level }
}
