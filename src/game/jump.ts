import type { Flight, Journal, JumpQuote, Star } from '../core/contracts'
import { jumpCost } from './payload'
import { journalLimit, validStar } from './validation'

// Display only. The root debits the unrounded Outcome.jump.fuelKg.
export const fuelLabel = (kg: number) => `${+kg.toFixed(2)} kg`

export function stationJumpBlock({ station }: Flight) {
  if (station?.docked) return 'Depart the station before jumping'
  return station?.selected ? 'Close station controls before jumping' : null
}

// The root resolves a canonical star and checks for active guidance. Neither
// destination provenance nor a burn in progress is encoded in a Flight.
export function quoteJump(star: Star, journal: Journal, f: Flight): JumpQuote {
  const { ship, controls } = f
  const { fuelKg, afterJumpSeconds } = jumpCost(journal.upgrades.jump, f.outfit, f.merit)
  const availableKg = Number.isFinite(ship.fuel) && ship.fuel >= 0 ? ship.fuel : 0
  const cooldownSeconds =
    Number.isFinite(journal.cooldown) && journal.cooldown >= 0 ? journal.cooldown : 0

  const station = stationJumpBlock(f)
  let blocked: string | null = null
  if (station) blocked = station
  else if (fuelKg === 0) blocked = 'Unlock the jump drive first'
  else if (cooldownSeconds !== journal.cooldown) blocked = 'Invalid drive cooldown'
  else if (cooldownSeconds > 0) blocked = `Drive cooling · ${Math.ceil(cooldownSeconds)} s`
  else if (!validStar(star) || f.sources.some((s) => s.body.id === star.id))
    blocked = 'Choose a different star'
  else if (star.id.endsWith('/binary/b')) blocked = 'Choose the primary star'
  else if (journal.visited.length >= journalLimit && !journal.visited.includes(star.id))
    blocked = 'Visit journal full'
  else if (f.paused) blocked = 'Resume flight first'
  else if (
    ship.landed ||
    ship.frameId !== f.primary.body.id ||
    f.density !== 0 ||
    !Number.isFinite(f.time) ||
    !Number.isFinite(f.altitude) ||
    f.altitude <= 0 ||
    !(ship.integrity > 0 && ship.integrity <= 1) ||
    !(ship.heat >= 0 && ship.heat < 1) ||
    Object.values(controls).some((axis) => axis !== 0) ||
    f.warp !== 1 ||
    f.rails
  )
    blocked = 'Coast at 1× in open space with a flightworthy ship'
  else if (availableKg < fuelKg) blocked = `Need ${fuelLabel(fuelKg)} of fuel`

  return { fuelKg, availableKg, cooldownSeconds, afterJumpSeconds, blocked }
}
