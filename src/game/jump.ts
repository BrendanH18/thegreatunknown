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
  else if (fuelKg === 0)
    blocked =
      journal.mode === 'unknown'
        ? 'Unlock the jump drive first · Flights → Upgrades'
        : 'Unlock the jump drive first'
  else if (cooldownSeconds !== journal.cooldown) blocked = 'Invalid drive cooldown'
  else if (cooldownSeconds > 0)
    blocked = `Drive cooling · Return to flight for ${Math.ceil(cooldownSeconds)} s unpaused`
  else if (!validStar(star) || f.sources.some((s) => s.body.id === star.id))
    blocked = 'Choose a different star'
  else if (star.id.endsWith('/binary/b')) blocked = 'Choose the primary star'
  else if (journal.visited.length >= journalLimit && !journal.visited.includes(star.id))
    blocked = 'Visit journal full'
  else if (!(ship.integrity > 0 && ship.integrity <= 1))
    blocked = 'Hull compromised · Load a flight or start again'
  else if (f.excursion) blocked = 'Board the ship and take off before jumping'
  else if (ship.landed) blocked = 'Take off and reach open space before jumping'
  else if (ship.frameId !== f.primary.body.id)
    blocked = 'Return to flight and wait for the change of primary to finish'
  else if (!Number.isFinite(f.time) || !Number.isFinite(f.altitude))
    blocked = 'Flight data unavailable · Reload the flight'
  else if (f.density !== 0) blocked = 'Leave the atmosphere before jumping'
  else if (f.altitude <= 0) blocked = 'Climb clear of the surface before jumping'
  else if (!(ship.heat >= 0 && ship.heat < 1)) blocked = 'Let the ship cool before jumping'
  else if (controls.throttle !== 0) blocked = 'Cut thrust before jumping'
  else if (Object.values(controls).some((axis) => axis !== 0))
    blocked = 'Release the flight controls before jumping'
  else if (availableKg < fuelKg) blocked = `Need ${fuelLabel(fuelKg)} of fuel`
  else if (f.paused) blocked = 'Resume flight before jumping'
  else if (f.warp !== 1) blocked = 'Reduce time warp to 1× before jumping'
  else if (f.rails) blocked = 'Coast briefly at 1× after time warp'

  return { fuelKg, availableKg, cooldownSeconds, afterJumpSeconds, blocked }
}
