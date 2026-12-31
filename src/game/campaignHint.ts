import { relativeState } from '../core'
import type { Destination, Flight, Journal, Star } from '../core/contracts'
import { dockingFuel, pilotRange, portNames } from '../core/ports'
import { dustBrake, keepsStationAllowance } from './dustPass'
import {
  beforeTrade,
  cheaperDrive,
  checkDust,
  complete,
  considerDetour,
  driveFunding,
  fareLevel,
  flightWarning,
  fuelStation,
  jupiterDetour,
  lowDust,
  solReturn,
  returnViaStar,
  surveyMoonPlan,
  twoFareUpgrade,
  type GuideSession,
} from './guide'
import { fuelLabel, quoteJump, stationJumpBlock } from './jump'
import { surveyList } from './journalCapacity'
import { dustRange, jumpCost, scanRange, stationApproachFuelKg } from './payload'
import { targetName } from './targetName'
import { driveTrade, price } from './upgradeCosts'
import { dataAward, journalLimit, validateJournal, validId, validStar } from './validation'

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
    review: hint('Review ' + label, ('Flights → Upgrades · ' + amount + '. ' + purpose).trimEnd()),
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

// A local survey must be in reach now or on the current coast. A generic
// range check must not displace a plan for funding the journey home.
function survey(f: Flight, j: Journal, needs: string[], localOnly = false) {
  const { target, primary, sources } = f
  const limit = scanRange(j.upgrades.scanner, f.outfit, f.merit)
  // Prefer an achievable action over a distant selection. Only suggest a
  // longer excursion for a locked drive, using bodies on the current map.
  let approach: CampaignHint | undefined
  const alternative =
    !j.upgrades.jump &&
    sources.find(({ body }) =>
      j.mode === 'sol'
        ? body.id === 'moon'
        : body.kind !== 'star' && body.id !== primary.body.id && !j.sampled.includes(body.id),
    )
  for (const source of [target, primary, alternative]) {
    if (!source || !sources.includes(source)) continue
    const { id, radius, name } = source.body
    if (!validId(id) || source.frame.id !== id || !(radius > 0) || j.sampled.includes(id)) continue
    const distance = height(f, source)
    if (!(distance >= 0 && Number.isFinite(distance))) continue
    const known = j.discoveries.find((d) => d.bodyId === id)?.name
    const dust = dustRange(source.body)
    const range = known ? dust : limit
    const label = known ? targetName(source.body, known, sources) : name
    const requirement = 'Within ' + range / 1000 + ' km of ' + label
    const action = known ? 'Collect orbital dust' : 'Scan ' + label
    if (distance > range) {
      if (
        source === primary &&
        (localOnly
          ? f.orbit.apoapsis && f.orbit.apoapsis < primary.soi
          : j.mode === 'sol' && !j.upgrades.jump && considerDetour(f)) &&
        f.orbit.periapsis - radius <= range
      )
        return hint(
          'Coast to periapsis',
          `Autopilot → Coast to → Periapsis. Target ${label} and ${known ? 'collect dust' : 'scan'} within ${range / 1000} km.`,
          needs,
          id,
        )
      if (!localOnly && !j.upgrades.jump && !approach && f.ship.fuel > 0 && f.ship.deltaV > 0)
        approach = hint(
          'Check range to ' + label,
          id === 'moon' && primary.body.id === 'earth' && !j.upgrades.engine
            ? 'Target → Moon → Orbit. Review the course and fuel before a close pass.'
            : 'Review the orbit and fuel before a close pass.',
          [...needs, requirement],
          id,
        )
      continue
    }
    if (target !== source)
      return hint(
        'Select ' + label,
        'Open Target and choose ' + label + ' to ' + (known ? 'collect dust.' : 'scan.'),
        [...needs, 'Select target'],
        id,
      )
    if (known)
      return hint(action, requirement + ' · 2 resources once per surveyed body.', needs, id)
    return hint(
      action,
      `Stay within ${range / 1000} km for ${dataAward(id)} data. Then collect dust within ${dust / 1000} km.`,
      needs,
      id,
    )
  }
  return approach
}

// Waiting out cooldown cannot fix a shortfall. A cheaper drive may still
// put Sol in reach, either now or after earning the missing funds here.
function shortFare(f: Flight, j: Journal, step?: ReturnType<typeof cheaperDrive>) {
  const current = jumpCost(j.upgrades.jump || 1, f.outfit, f.merit).fuelKg
  const warning = `Not enough fuel for the ${fuelLabel(current)} fare. `
  const fallback = 'Check Flights → New & saved flights for an earlier checkpoint.'
  const level = fareLevel(f, j, 1)
  const funds = step ?? driveFunding(f, j, level)
  // driveFunding returns a purchasable level. cheaperDrive already
  // labels purchases and uses a number only for a descent limit.
  const via = !step && typeof funds === 'number' ? 'upgrade' : funds
  const local = survey(f, j, [], true)
  const selected = local && f.target?.body.id === local.targetId
  if (!level || !via || via === 'fuel') {
    const reason = warning + fallback
    if (j.mode === 'sol' && selected) return { ...local, reason: reason + ' ' + local.reason }
    return hint('Check fuel reserves', reason)
  }
  const fare = fuelLabel(jumpCost(level, f.outfit, f.merit).fuelKg)
  const route = warning + `Jump drive ${level} lowers the fare to ${fare}.`
  if (via === 'upgrade' && (j.mode === 'unknown' || !selected))
    return offer(j, 'jump', route).review
  const { body } = f.primary
  const trade = driveTrade(j)
  const exchange = trade
    ? `Flights → Upgrades · Trade your ${trade.item} for Jump drive 1 before scanning. `
    : ''
  if (j.mode === 'unknown' && (typeof via === 'number' || via === 'reserve')) {
    const brake = dustBrake(f, j, via, level)
    if (brake === 'unsafe')
      return hint('Check fuel reserves', `${route} No safe dust pass to recommend. ${fallback}`)
    if (typeof brake === 'number') {
      const km = dustRange(body) / 1000 - 50
      const { apoapsis, periapsis } = f.orbit
      const nearTop =
        apoapsis && apoapsis - body.radius - f.altitude <= 0.001 * (apoapsis - periapsis)
      const allowance = keepsStationAllowance(brake, via)
        ? `Keep ${stationApproachFuelKg} kg extra for station approach.`
        : `You may have less than the usual ${stationApproachFuelKg} kg extra for station approach.`
      const reserve = `Jump drive ${level} cuts the fare from ${fuelLabel(current)} to ${fare}. ${allowance}`
      if (f.nodes.length)
        return hint(
          'Review your Orbit plan',
          `Check existing burns before planning a dust pass. ${reserve}`,
        )
      if (!nearTop)
        return hint(
          'Coast to apoapsis',
          `Maps → Autopilot → Coast to → Apoapsis. Reopen this guide there for a short retrograde burn to lower periapsis to ${km} km. ${trade ? 'Wait to trade or scan. ' : ''}\n${reserve}`,
          [],
          body.id,
        )
      return hint(
        'Lower periapsis at apoapsis',
        `Maps → Orbit → T+60 s · Prograde -${brake} m/s (retrograde) · Normal and Radial 0. Add burn → Execute next burn. Thrust stops automatically.\nCheck Autopilot for Pe near ${km} km, then Coast to → Periapsis. ${exchange}\n${reserve}`,
        [],
        body.id,
      )
    }
  }
  if (via === 'reserve')
    return hint(
      'Check fuel reserves',
      `${route} No descent budget after reserving the fare and ${stationApproachFuelKg} kg for station approach. ${fallback}`,
    )
  if (typeof via === 'number') {
    const km = dustRange(body) / 1000 - 50
    const scan = j.discoveries.some((d) => d.bodyId === body.id) ? '' : 'scan and '
    return hint(
      lowDust,
      `${route} Check Autopilot → Change altitude → ${km} km. Only fly if the estimate is under ${via} m/s. ${exchange}At ${body.name}, ${scan}collect dust for Jump drive ${level}. Over budget? ${fallback}`,
      [],
      body.id,
    )
  }
  if (via === 'trade') {
    const coast = f.altitude > dustRange(body) ? 'Autopilot → Coast to → Periapsis. ' : ''
    return hint(
      'Review drive trade-in',
      `${exchange}${route} ${coast}Scan ${body.name} and collect dust within ${dustRange(body) / 1000} km to buy Jump drive ${level}.`,
      [],
      body.id,
    )
  }
  if (local && (selected || local.targetId === body.id)) {
    const buy =
      via === 'upgrade' ? 'See Flights → Upgrades.' : 'Use survey earnings in Flights → Upgrades.'
    return { ...local, reason: `${route} ${local.reason} ${buy}` }
  }
  return hint('Check fuel reserves', warning + fallback)
}

function travel(f: Flight, j: Journal, o: Observations, atHome: boolean) {
  const station = stationJumpBlock(f)
  if (station) return hint('Return to free flight', station + '.')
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
  if (destination && (!destination.available || quote.blocked))
    return hint('Recheck the star map', cost + 'Check the selection against a fresh atlas quote.', [
      'Available destination',
    ])
  const note = f.nodes.length ? 'A jump clears the plan.' : 'Check the quote and return fuel first.'
  if (!atHome && (!destination || destination.star.id === home.id))
    return hint(
      j.mode === 'sol' ? 'Review a return to Sol' : 'Review a return home',
      cost +
        (j.mode === 'sol'
          ? 'Maps → Galaxy → Sol → Review jump.' + (f.nodes.length ? ' ' + note : '')
          : 'Browse stars for ' + home.name + '. ' + note),
      [],
      home.id,
    )
  if (atHome && j.mode === 'sol' && considerDetour(f)) {
    if (quote.availableKg < 2 * quote.fuelKg)
      return hint('Check return fuel', `Jumping away and back to Sol needs two fares of ${fare}.`)
    if (!destination)
      return hint(
        'Return to Earth by jump drive',
        `Maps → Galaxy. Jump to another star, let the drive cool in flight, then choose Sol. Each jump costs ${fare}.` +
          (quote.availableKg - 2 * quote.fuelKg < stationApproachFuelKg
            ? ' At Earth, check Meridian’s transfer quote and review a tow if offered.'
            : '') +
          (f.nodes.length ? ' A jump clears the plan.' : ''),
      )
  }
  return hint(
    destination ? 'Recheck the jump quote' : 'Browse stars',
    cost + `Galaxy atlas → Browse stars → ${surveyList(j)}. ` + note,
    destination ? [] : ['Choose a destination'],
  )
}

/** On demand, after an observed tick. No commands, forecasts or catalogue queries. */
export function campaignHint(session: GuideSession, o: Observations): CampaignHint | null {
  const { flight: f, journal: j, planner, autopilot, panel, scanProgress } = session
  // The caller authenticates voyage.home and the journal seed against the
  // same authority. Never derive a home from the first visit or the target.
  if (j.mode === 'sandbox' || !validStar(o.home)) return null
  const home = o.home.id
  const atHome = f.sources.some((source) => source.body.id === home)
  if (j.mode === 'sol' ? home !== 'sun' : !home.startsWith('gen/1/')) return null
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
  if (
    planner?.guidance ||
    autopilot?.phase === 'steering' ||
    autopilot?.phase === 'burning' ||
    ship.hold === 'pilot'
  )
    return hint('Monitor burn guidance', 'Finish or abort guidance before reviewing a jump.', [
      'Idle guidance',
    ])
  if (panel !== 'flight' || f.paused || planner?.state === 'computing')
    return hint(
      'Review flight when ready',
      'Keep your current decision. Check again in active flight.',
      ['Active flight'],
    )
  // A full record already forbids the offer. Avoid walking a capped journal
  // twice as the player opens the menu.
  if (
    o.journalProblem ||
    j.discoveries?.length >= journalLimit ||
    j.visited?.length >= journalLimit ||
    j.sampled?.length >= journalLimit
  )
    return hint('Check the journal', 'Further progress may be limited.', [
      o.journalProblem || 'Journal full',
    ])
  try {
    validateJournal(j, f.time)
  } catch {
    return hint('Check the journal', 'Cannot verify survey earnings or upgrade costs.', [
      'Valid survey record',
    ])
  }
  if (!atHome && !j.upgrades.jump) return null
  if (j.mode === 'unknown') {
    const otherStart = (id: string) => id.includes('/start/') && !id.startsWith(home + '/start/')
    if (j.visited.some(otherStart) || f.sources.some((s) => otherStart(s.body.id))) return null
  }
  if (o.scanning || scanProgress > 0)
    return hint('Monitor the scan', 'Keep the target in range. Pausing cancels the scan.', [
      'Finish scanning',
    ])
  if (autopilot?.engaged && autopilot.request?.program === 'transfer')
    return hint('Monitor Autopilot', 'Check survey range and upgrade costs after arrival.')
  const warning = flightWarning(f)
  if (warning) return hint('Check flight safety', warning)
  if (
    j.mode === 'sol' &&
    primary.body.id === 'sun' &&
    f.target?.body.parentId === 'sun' &&
    !o.destination
  )
    return hint(
      'Review the transfer',
      'Autopilot → Fly to… · Check the course and fuel before continuing.',
    )

  const port = fuelStation(session)
  const next = nextStep(f, j, o, atHome, !!port)
  if (!port) return next
  const stop =
    port === 'beforeEarth'
      ? 'For fuel before Earth, check ' + portNames.moon
      : 'For fuel, check ' + portNames[port]
  const local = f.station && f.station.range <= pilotRange
  const route = !local
    ? 'Flights → Space stations → Quote transfer. Review the transfer or tow if offered.'
    : f.ship.fuel === 0
      ? `Flights → Space stations → Request ${dockingFuel} kg of emergency fuel.`
      : 'Flights → Space stations.'
  const dock = 'Within 1 km, try Guided approach → Capture → Service ship.'
  return { ...next, reason: `${next.reason}\n${stop}. ${route} ${dock}` }
}

function nextStep(f: Flight, j: Journal, o: Observations, atHome: boolean, hasStation: boolean) {
  const drive = j.upgrades.jump
  const trade = driveTrade(j)
  const cheaper = cheaperDrive(f, j, trade)
  if (cheaper && cheaper !== 'transfer' && cheaper !== 'approach') return shortFare(f, j, cheaper)
  if (j.mode === 'sol' && !atHome && drive) {
    const fare = jumpCost(drive, f.outfit, f.merit).fuelKg
    if (f.ship.fuel < fare) return shortFare(f, j)
  }
  const detour = atHome && j.mode === 'sol' && considerDetour(f)
  const plan = detour && twoFareUpgrade(f, j)
  if (plan) {
    const { via, reason } = plan
    if (via === 'approach') return hint('Review the approach', 'Autopilot → Fly to… · ' + reason)
    if (via === 'short') return hint('Check return fuel', reason)
    if (via === 'trade') return hint('Review drive trade-in', reason, [], f.primary.body.id)
    if (typeof via === 'number') return offer(j, 'jump', reason).review
    const local = survey(f, j, [], true)
    if (local) return { ...local, reason: local.reason + ' ' + reason }
  }
  if (
    detour &&
    !hasStation &&
    j.objective === complete &&
    !o.destination &&
    f.target === f.primary
  ) {
    const selected = survey(f, j, [], true)
    if (selected?.targetId === f.primary.body.id) return selected
  }
  if (!drive) {
    const next = offer(
      j,
      'jump',
      hasStation ? '' : 'Reserve this amount for paid travel before buying other gear.',
    )
    if (!next.unmet.length) return next.review
    if (detour && !hasStation && f.primary.body.id === 'jupiter' && !returnViaStar(f, j)) {
      // A survey near the planet cannot always be reached from high orbit.
      // Preserve a deliberate choice to explore another moon or planet.
      const route = jupiterDetour(f, j)
      const target = f.target?.body.id
      const returning =
        !target || target === 'earth' || target === 'jupiter' || j.sampled.includes(target)
      if (route === 'lift' && returning)
        return hint(
          'Review the Stormwatch lift',
          'Dock at Stormwatch via Flights → Space stations. Service ship → Quote high orbit.',
          next.unmet,
        )
      if (typeof route === 'object' && (returning || target === route.id))
        return hint(
          'Plan a survey at ' + route.name,
          'Autopilot → ' + surveyMoonPlan(f, j, route),
          next.unmet,
          route.id,
        )
    }
    // Keep the opening Moon survey on course after a purchase at Earth.
    if (trade && (j.mode === 'unknown' || f.primary.body.id !== 'earth')) {
      const course = cheaper ?? beforeTrade(f, j)
      if (course === 'survey') {
        const nearby = survey(f, j, next.unmet, true)
        if (nearby) return nearby
      }
      if (course === 'transfer')
        return hint(
          'Review the transfer',
          'Autopilot → Fly to… · Choose a planet and check the course and fuel.',
        )
      if (course === 'approach')
        return hint(
          'Review the approach',
          'Autopilot → Fly to… · Check whether you can enter orbit before trading your upgrade.',
        )
      const fare = fuelLabel(jumpCost(1, f.outfit, f.merit).fuelKg)
      if (typeof course === 'number') {
        const { body } = f.primary
        // Aim inside the collection limit so small orbit errors still leave dust in reach.
        const km = dustRange(body) / 1000 - 50
        return hint(
          checkDust,
          `Check Autopilot → Change altitude → ${km} km. Only fly if the estimate is under ${course} m/s to keep ${fare} for a jump. Then scan ${body.name} and collect dust. Otherwise check Flights → Upgrades. Scanning ends the shield trade-in.`,
          next.unmet,
          body.id,
        )
      }
      if (course === 'station')
        return hint(
          'Check fuel before scanning',
          'Check Far Lantern in Flights → Space stations before lowering your orbit. Scanning ends the shield trade-in.',
        )
      if (!course || course === 'trade') {
        return hint(
          'Review drive trade-in',
          `Flights → Upgrades · Trade your ${trade.item} upgrade for Jump drive 1 before your next survey.` +
            (course === 'trade' ? ` Keep ${fare} for a jump.` : ''),
          next.unmet,
        )
      }
    }
    return (
      survey(f, j, next.unmet) ??
      hint(
        'Check other survey targets',
        'Only new surveys and unsampled bodies can add funds.',
        next.unmet,
      )
    )
  }
  // An available local survey still matters at home, e.g. a lunar pass
  // after buying a drive. A resolved jump selection always gets its recheck.
  if (o.destination || (!atHome && solReturn(f, j) === 'last')) return travel(f, j, o, atHome)
  const via = detour ? returnViaStar(f, j) : undefined
  const returnFirst =
    !hasStation &&
    (!f.target || f.target.body.id === 'earth') &&
    (via === 'jump' || typeof via === 'number')
  if (!returnFirst) {
    const localSurvey = survey(f, j, [], via === 'scan' || via === 'dust')
    if (localSurvey) return localSurvey
  }
  // At a fuel stop, explain an unaffordable jump before optional purchases.
  if (hasStation && f.ship.fuel < jumpCost(drive, f.outfit, f.merit).fuelKg)
    return travel(f, j, o, atHome)
  if (atHome) {
    if (detour) {
      if (typeof via === 'number')
        return offer(j, 'jump', `Reach level ${via} to afford both jumps back to Earth.`).review
      return travel(f, j, o, atHome)
    }
    // A visit to the Sun alone need not be a return from another star.
    const local = new Set(f.sources.map((s) => s.body.id))
    if (j.visited.some((id) => !local.has(id)))
      return hint('Review the journal', 'Compare your surveys and choose your next goal.')
    if (j.mode === 'sol' && !j.upgrades.scanner) {
      const scanner = offer(
        j,
        'scanner',
        'Double scan speed and range, or browse stars without it.',
      )
      if (!scanner.unmet.length) return scanner.review
    }
  } else if (drive === 1) {
    const next = offer(j, 'jump', 'Optional · lowers the fare without resetting cooldown.')
    if (!next.unmet.length) return next.review
  }
  return travel(f, j, o, atHome)
}
