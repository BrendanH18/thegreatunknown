import { relativeState } from '../core'
import type { Destination, Flight, Journal, Session, Star } from '../core/contracts'
import { fuelLabel, quoteJump } from './jump'
import { journalLimit, price, validId } from './validation'

export interface CampaignHint {
  readonly title: string
  readonly reason: string
  readonly unmet: readonly string[]
  readonly targetId?: string
}

interface Observations {
  readonly home: Star
  // From the same progression as the committed flight. A new scan can
  // already be active at zero progress. Include any journey restriction.
  readonly scanning: boolean
  readonly journalProblem: string
  // A selection is only a cue to check the atlas again. It can go stale
  // without a change of seed, time or ID. Never echo it as a destination.
  readonly destination?: Destination
}

function hint(
  title: string,
  reason: string,
  unmet: string[] = [],
  targetId?: string,
): CampaignHint {
  return { title, reason, unmet, ...(targetId && { targetId }) }
}

function materials(n: number) {
  return n + (n === 1 ? ' resource' : ' resources')
}

function offer(j: Journal, item: 'jump' | 'scanner', purpose: string) {
  const level = j.upgrades[item] + 1
  const cost = price(item, level)
  const unmet = []
  const name = item === 'jump' ? 'Drive' : 'Scanner'
  if (cost.data > j.data) unmet.push(name + ' needs ' + (cost.data - j.data) + ' more data')
  if (cost.resources > j.resources)
    unmet.push(name + ' needs ' + materials(cost.resources - j.resources))
  const label = (item === 'jump' ? 'Jump drive ' : 'Scanner ') + level
  const amount = cost.data + ' data' + (cost.resources ? ' + ' + materials(cost.resources) : '')
  return {
    unmet,
    review: hint('Review ' + label, 'Flights → Upgrades · ' + amount + '. ' + purpose),
  }
}

// Match Progression.near, including its rounding at the inclusive limit.
// An altitude above the primary says nothing about a different target.
function height(f: Flight, source: Flight['primary']) {
  const offset = { position: { x: 0, y: 0, z: 0 }, velocity: { x: 0, y: 0, z: 0 } }
  try {
    relativeState(source.frame, f.primary.frame, offset)
  } catch {
    return NaN
  }
  const p = f.ship.position
  const x = p.x - offset.position.x
  const y = p.y - offset.position.y
  const z = p.z - offset.position.z
  return Math.sqrt(x * x + y * y + z * z) - source.body.radius
}

function survey(f: Flight, j: Journal, needs: string[], atHome: boolean) {
  const { target, primary, sources } = f
  const limit = 1_000_000 * (1 + j.upgrades.scanner)
  // Prefer an achievable action over a distant selection. Only suggest a
  // longer excursion for a locked drive, using bodies on the current map.
  let approach: CampaignHint | undefined
  const moon = atHome && sources.find((s) => s.body.id === 'moon')
  for (const source of [target, primary, moon]) {
    if (!source || !sources.includes(source)) continue
    const { id, radius, name } = source.body
    if (!validId(id) || source.frame.id !== id || !(radius > 0) || j.sampled.includes(id)) continue
    const distance = height(f, source)
    if (!(distance >= 0 && Number.isFinite(distance))) continue
    const known = j.discoveries.find((d) => d.bodyId === id)?.name
    const range = known ? 500_000 : limit
    const label = known ?? name
    const requirement = 'Within ' + range / 1000 + ' km of ' + label
    const action = known ? 'Collect orbital dust' : 'Scan ' + label
    if (distance > range) {
      if (!j.upgrades.jump && !approach && f.ship.fuel > 0 && f.ship.deltaV > 0)
        approach = hint(
          'Check range to ' + label,
          (known ? 'Collection' : 'Scanning') + ' requires a close pass. Review the orbit first.',
          [...needs, requirement],
          id,
        )
      continue
    }
    if (target !== source)
      return hint(
        'Select ' + label,
        action + ' needs this target in range.',
        [...needs, 'Select target'],
        id,
      )
    if (known)
      return hint(
        action,
        'One sample per surveyed body · within 500 km of ' + label + '.',
        needs,
        id,
      )
    return hint(action, 'Stay within ' + range / 1000 + ' km until the survey finishes.', needs, id)
  }
  return approach
}

function travel(f: Flight, j: Journal, o: Observations, atHome: boolean) {
  const { destination, home } = o
  const quote = quoteJump(destination?.star ?? home, j, f)
  const fare = fuelLabel(quote.fuelKg)
  const cost = 'Current fare · ' + fare + '. '
  if (j.cooldown > 0)
    return hint('Let the drive cool', cost + 'Only unpaused flight counts.', [
      Math.ceil(j.cooldown) + ' s remaining',
    ])
  if (f.warp !== 1 || f.rails || Object.values(f.controls).some((axis) => axis !== 0))
    return hint('Check the coast', cost + 'Release flight controls before reviewing a jump.', [
      '1× coasting in open space',
    ])
  if (quote.availableKg < quote.fuelKg)
    return hint('Check fuel reserves', cost + 'This tank cannot pay the fare.', [
      fare + ' required',
    ])
  if (
    destination &&
    (!destination.available || quote.blocked || (!atHome && destination.star.id !== home.id))
  )
    return hint('Recheck the star map', cost + 'Check the selection against a fresh atlas quote.', [
      'Available destination',
    ])
  const note = f.nodes.length ? 'A jump clears the plan.' : 'Check the quote and return fuel first.'
  if (!atHome)
    return hint('Review a return to Sol', cost + 'Browse stars for home. ' + note, [], home.id)
  return hint(
    destination ? 'Recheck the jump quote' : 'Browse stars',
    cost + 'Open the Galaxy map. ' + note,
    destination ? [] : ['Choose a destination'],
  )
}

/** On demand, after an observed tick. No commands, forecasts or catalogue queries. */
export function campaignHint(
  {
    flight: f,
    journal: j,
    planner,
    panel,
    scanProgress,
  }: Pick<Session, 'flight' | 'journal' | 'planner' | 'panel' | 'scanProgress'>,
  o: Observations,
): CampaignHint | null {
  if (j.mode !== 'sol' || o.home.id !== 'sun') return null
  const { ship, primary } = f
  if (
    ship.landed ||
    !(ship.integrity > 0 && ship.integrity <= 1) ||
    !(f.altitude > 0) ||
    !(ship.heat >= 0 && ship.heat < 1) ||
    f.density !== 0 ||
    ship.frameId !== primary.body.id ||
    !f.sources.includes(primary) ||
    !Number.isFinite(f.time + f.altitude)
  )
    return hint('Check ship status', 'Campaign guidance needs flight in open space.', [
      'Flightworthy ship',
    ])
  if (planner?.guidance || ship.hold === 'pilot')
    return hint('Monitor burn guidance', 'Finish or abort guidance before reviewing a jump.', [
      'Idle guidance',
    ])
  if (panel !== 'flight' || f.paused || planner?.state === 'computing')
    return hint(
      'Review flight when ready',
      'Keep your current decision. Check again in active flight.',
      ['Active flight'],
    )
  if (
    o.journalProblem ||
    j.discoveries.length >= journalLimit ||
    j.visited.length >= journalLimit ||
    j.sampled.length >= journalLimit
  )
    return hint('Check the journal', 'Further progress may be limited.', [
      o.journalProblem || 'Journal full',
    ])
  if (o.scanning || scanProgress > 0)
    return hint('Monitor the scan', 'Keep the target in range. Pausing cancels the scan.', [
      'Finish scanning',
    ])

  const atHome = f.sources.some((source) => source.body.id === o.home.id)
  const drive = j.upgrades.jump
  if (!drive) {
    const next = offer(j, 'jump', 'Unlocks paid travel.')
    if (!next.unmet.length) return next.review
    return (
      survey(f, j, next.unmet, atHome) ??
      hint(
        'Check other survey targets',
        'Only new surveys and unsampled bodies can add funds.',
        next.unmet,
      )
    )
  }
  if (atHome) {
    // A visit to the Sun alone need not be a return from another star.
    const local = new Set(f.sources.map((s) => s.body.id))
    if (j.visited.some((id) => !local.has(id)))
      return hint('Review the journal', 'Compare your surveys and choose your next goal.')
    if (!j.upgrades.scanner && !o.destination) {
      const scanner = offer(
        j,
        'scanner',
        'Double scan speed and range, or browse stars without it.',
      )
      if (!scanner.unmet.length) return scanner.review
    }
  } else {
    const local = survey(f, j, [], false)
    if (local && !o.destination) return local
    if (drive === 1 && !o.destination) {
      const next = offer(j, 'jump', 'Optional · lowers the fare without resetting cooldown.')
      if (!next.unmet.length) return next.review
    }
  }
  return travel(f, j, o, atHome)
}
