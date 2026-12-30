import { relativeState } from '../core'
import type { Flight, Journal, MissionScans, Mode, Outcome, Progression } from '../core/contracts'
import { dustBrake, passGuide } from './dustPass'
import {
  beforeTrade,
  cheaperDrive,
  checkDust,
  complete,
  instruction,
  lowDust,
  milestone,
  solReturn,
  surveyStatus,
} from './guide'
import { eventFull, primaryFits, remainingEvents, trackCapacity } from './journalCapacity'
import { fuelLabel, quoteJump as driveQuote } from './jump'
import { baseScanSeconds, dustRange, scanRange, scannerScale } from './payload'
import { targetName } from './targetName'
import { driveTrade, price, upgradeNames } from './upgradeCosts'
import {
  dataAward,
  items,
  journalLimit,
  nameKey,
  validateJournal,
  validId,
  validName,
} from './validation'

export { createFlightArchive, createVerifiedArchive } from './archive'
export { indexRecords } from './codex'
export { createEventLog } from './eventLog'
export { indexHistory } from './fieldGuide'
export { advanceHistory, readHistory } from './history'
export { loadRecords } from './records'
export { createSaveStore } from './storage'

const accept = (message: string): Outcome => ({ accepted: true, message })
const reject = (message: string): Outcome => ({ accepted: false, message })
const isEarth = (source: Flight['primary']) => source.body.id === 'earth'

export const quoteJump: typeof driveQuote = (star, journal, flight) => {
  const quote = driveQuote(star, journal, flight)
  // Even a return to a known star must append an arrival.
  return quote.blocked === null && !remainingEvents(journal)
    ? { ...quote, blocked: eventFull }
    : quote
}

export function createProgression(
  mode: Mode,
  seed: number,
  saved?: Journal,
  scans?: MissionScans,
  arrival?: string,
): Progression {
  const level = mode === 'sandbox' ? 3 : 0
  const j =
    saved === undefined
      ? {
          mode,
          seed,
          discoveries: [],
          visited: mode === 'sandbox' && arrival && arrival !== 'sun' ? [arrival] : [],
          sampled: [],
          data: 0,
          resources: 0,
          cooldown: 0,
          objective: 'Survey',
          upgrades: { engine: level, scanner: level, shield: level, jump: level },
        }
      : { ...structuredClone(saved) }
  validateJournal(j)
  if (j.mode !== mode || j.seed !== seed) throw new RangeError('Wrong flight')
  let goal = milestone(j)
  let exchange = mode === 'unknown' ? driveTrade(j) : null
  j.objective = goal
  const visited = new Set(j.visited)
  const budget = trackCapacity(j, saved)
  const offset = { position: { x: 0, y: 0, z: 0 }, velocity: { x: 0, y: 0, z: 0 } }
  let scanning: string | null = null
  let reading: MissionScans | undefined
  let readingFeedback: string | undefined
  let progress = 0
  let disposed = false

  function addVisit(id: string) {
    visited.add(id)
    j.visited = [...visited]
  }

  function primary(f: Flight) {
    const id = f.primary.body.id
    const first = !visited.has(id)
    if (!first && !f.ship.landed && !budget.omittedLanding) return
    const fits = primaryFits(visited, id, f.ship.landed, budget.remaining)
    budget.omittedLanding = f.ship.landed && !fits ? id : null
    if (!first || !fits || !validId(id)) return
    budget.remaining--
    addVisit(id)
  }

  function journalProblem() {
    if (!budget.remaining) return eventFull
    if (visited.size === journalLimit) return 'Visit journal full'
    if (budget.omittedLanding) return eventFull
    return j.discoveries.length === journalLimit ? 'Discovery journal full' : ''
  }

  function scanProblem(f: Flight) {
    if (j.discoveries.length === journalLimit) return 'Discovery journal full'
    const first = !visited.has(f.primary.body.id) && visited.size < journalLimit
    const landing = f.ship.landed && !budget.settled
    return budget.remaining <= Number(first) + Number(landing) ? eventFull : ''
  }

  function cancel() {
    scanning = null
    reading = undefined
    progress = 0
  }

  // Use the targeted body's mean surface, even across an SOI boundary.
  function near({ primary, target, ship }: Flight, metres: number, source = target) {
    if (!source || primary.body.id !== ship.frameId || !(source.body.radius > 0)) return false
    relativeState(source.frame, primary.frame, offset)
    const x = ship.position.x - offset.position.x
    const y = ship.position.y - offset.position.y
    const z = ship.position.z - offset.position.z
    const height = Math.sqrt(x * x + y * y + z * z) - source.body.radius
    return height >= 0 && height <= metres
  }

  function discover(f: Flight) {
    const b = f.target!.body
    // Generated systems reuse "World 1", etc. A journal number must not
    // masquerade as a different planet in this system.
    const used = new Set<string>()
    for (const d of j.discoveries) used.add(nameKey(d.name))
    const local = new Set(f.sources.map((s) => nameKey(s.body.name)))
    let name = b.name.normalize('NFC')
    if (!validName(name) || used.has(nameKey(name))) {
      for (let n = j.discoveries.length + 1; ; n++) {
        name = local.has('WORLD ' + n) ? 'Survey ' + n : 'World ' + n
        if (!used.has(nameKey(name)) && !local.has(nameKey(name))) break
      }
    }
    const award = dataAward(b.id)
    budget.remaining--
    j.discoveries = [...j.discoveries, { bodyId: b.id, time: f.time, name, first: true }]
    j.data += award
    cancel()
    guide(f, true)
  }

  // Cache only the ledger facts for the current ID. The target and its
  // distance are borrowed from each committed flight and may change at once.
  let lastId: string | undefined
  let status: ReturnType<typeof surveyStatus> = 'scan'
  let lastPrimary: string | undefined
  let selectPrimary = ''
  function nearbySurvey(f: Flight, range: number) {
    const { id, name, kind } = f.primary.body
    if (mode !== 'unknown' || kind === 'star' || id === f.target?.body.id) return
    if (lastPrimary !== id) {
      lastPrimary = id
      selectPrimary = j.discoveries.some((d) => d.bodyId === id) ? '' : `Target → ${name} → Scan`
    }
    if (selectPrimary && near(f, range, f.primary)) return selectPrimary
  }
  function fieldObjective(f: Flight, changed: boolean, range: number) {
    if (changed) lastPrimary = undefined
    const home = solReturn(f, j)
    if (home === 'last')
      return j.cooldown > 0 ? 'Drive cooling · Wait in flight' : 'Maps → Galaxy → Sol · Review jump'
    const cheaper = cheaperDrive(f, j, exchange, lastId === f.primary.body.id ? status : undefined)
    if (cheaper === 'upgrade') return 'Flights → Upgrades → Jump drive ' + (j.upgrades.jump + 1)
    if (cheaper === 'trade' && exchange)
      return 'Upgrades · Trade ' + exchange.item + ' before scanning'
    if (typeof cheaper === 'number' || cheaper === 'reserve') {
      const brake = dustBrake(f, j, cheaper)
      if (typeof brake === 'number') return passGuide
      if (brake === 'unsafe') return 'Low fuel · Check saved flights'
      if (typeof cheaper === 'number') return lowDust
    }
    if (cheaper === 'scan' || cheaper === 'dust') {
      const scan = cheaper === 'scan'
      if (f.target !== f.primary)
        return 'Target ' + f.primary.body.name + (scan ? ' → Scan' : ' → Collect dust')
      if (f.altitude > (scan ? range : dustRange(f.primary.body)))
        return scan ? 'Scan near periapsis' : 'Collect dust near periapsis'
    }
    const choice = cheaper ?? (exchange ? beforeTrade(f, j) : undefined)
    if (typeof choice === 'number') return checkDust
    if (choice === 'fuel' || choice === 'reserve') return 'Low fuel · Check saved flights'
    if (choice === 'trade') return goal
    if (choice === 'transfer' || choice === 'approach')
      return 'Autopilot · Review course in Fly to…'
    if (status === 'sampled') {
      const nearby = nearbySurvey(f, range)
      if (nearby) return nearby
      if (j.cooldown > 0) return 'Drive cooling · Wait in flight'
      if (choice === 'survey') return selectPrimary + ' near periapsis'
      return mode === 'sol' ? 'Galaxy · Review a return to Sol' : goal
    }
    if (!f.target) {
      if (home === 'spare' && !j.cooldown) return 'Select a survey target or Galaxy → Sol'
      return nearbySurvey(f, range) ?? 'Select a survey target'
    }
    if (status === 'dust') {
      const limit = dustRange(f.target.body)
      return near(f, limit) ? 'Collect orbital dust' : `Check dust range · ${limit / 1000} km`
    }
    if (!near(f, range)) return nearbySurvey(f, range) ?? 'Check scanner range'
    return mode === 'unknown' && !j.discoveries.length && f.target === f.primary
      ? goal
      : 'Scan the selected target'
  }

  function guide(f: Flight, changed = false) {
    if (goal === complete) return
    if (changed) {
      goal = milestone(j)
      exchange = mode === 'unknown' ? driveTrade(j) : null
    }
    if (mode === 'sandbox') return
    const field = mode === 'unknown' || !f.sources.some(isEarth)
    const id = field && f.target ? f.target.body.id : f.primary.body.id
    if (changed || lastId !== id) {
      lastId = id
      status = surveyStatus(j, id)
    }
    const range = scanRange(j.upgrades.scanner, f.outfit, f.merit)
    const hint = instruction(
      goal,
      f,
      j,
      status,
      scanning !== null,
      range,
      field ? fieldObjective(f, changed, range) : undefined,
    )
    if (hint === complete) {
      if (!budget.remaining) {
        j.objective = eventFull
        return
      }
      budget.remaining--
      goal = complete
    }
    if (j.objective !== hint) j.objective = hint
  }

  return {
    journal: j,
    get scanProgress() {
      return progress
    },
    get readingFeedback() {
      return readingFeedback
    },
    advance(f, seconds) {
      readingFeedback = undefined
      if (disposed) return
      if (f.paused) {
        if (scanning) {
          cancel()
          guide(f)
        }
        return
      }
      if (!Number.isFinite(seconds) || seconds < 0) throw new RangeError('Invalid elapsed seconds')
      primary(f)
      if (j.cooldown > 0) {
        j.cooldown -= seconds
        if (j.cooldown < 1e-10) j.cooldown = 0
      }
      if (!scanning) {
        guide(f)
        return
      }
      // A frame switch or another event can consume the last row mid-scan.
      if (
        scanning !== f.target?.body.id ||
        !Number.isFinite(f.time) ||
        !near(f, scanRange(j.upgrades.scanner, f.outfit, f.merit)) ||
        (!reading && scanProblem(f))
      ) {
        cancel()
        return guide(f)
      }
      if (reading) {
        const problem = reading.requestReading(f)
        if (problem !== '') {
          cancel()
          readingFeedback = problem ?? 'Reading cancelled · mission changed'
          return guide(f)
        }
      }
      progress += (seconds * scannerScale(j.upgrades.scanner, f.outfit, f.merit)) / baseScanSeconds
      if (progress < 1 - 1e-12) return guide(f)
      if (!reading) return discover(f)
      // A reading belongs to the assignment alone. Retire the scan before
      // handing over the committed sample, even if the tracker rejects it.
      const receiver = reading
      cancel()
      readingFeedback = receiver.finishReading(f)
      guide(f)
    },
    act(action, f) {
      if (disposed) return reject('Survey closed')
      if (action.type === 'pause' || action.type === 'target') {
        if (action.type !== 'target' || action.id !== scanning) cancel()
        guide(f)
        return reject('Flight control')
      }
      const body = f.target?.body
      switch (action.type) {
        case 'scan':
        case 'collect': {
          if (f.paused) return reject('Resume flight first')
          if (action.type === 'scan' && scanning) {
            cancel()
            guide(f)
            return accept('Scan cancelled')
          }
          guide(f)
          if (!body || !validId(body.id))
            return reject(
              nearbySurvey(f, scanRange(j.upgrades.scanner, f.outfit, f.merit)) ??
                'Select a survey target',
            )
          const known = j.discoveries.find((d) => d.bodyId === body.id)
          const name = known ? targetName(body, known.name, f.sources) : body.name
          if (action.type === 'scan') {
            const problem = known ? (scans?.requestReading(f) ?? null) : scanProblem(f)
            if (problem === null) return reject(`${name} · ${body.composition} · already surveyed`)
            if (problem) return reject(problem)
            const range = scanRange(j.upgrades.scanner, f.outfit, f.merit)
            if (!near(f, range))
              return reject(
                nearbySurvey(f, range) ?? `Approach within ${range / 1000} km of ${name}`,
              )
            scanning = body.id
            reading = known ? scans : undefined
            guide(f)
            const detail = reading ? 'orbital reading' : body.kind
            return accept(`Scanning ${name} · ${detail} · scan again to cancel`)
          }
          if (scanning || !known) return reject(`Finish scanning ${body.name} first`)
          if (j.sampled.includes(body.id)) return reject(`${name} already sampled`)
          const range = dustRange(body)
          if (!near(f, range)) return reject(`Approach within ${range / 1000} km of ${name}`)
          j.sampled = [...j.sampled, body.id]
          j.resources += 2
          guide(f, true)
          return accept(`${name} orbital dust · +2 resources · ${body.composition}`)
        }
        case 'rename': {
          const d = j.discoveries.find((d) => d.bodyId === action.id)
          const name = action.name.normalize('NFC').trim()
          if (!d || !validName(name)) return reject('Choose a discovery and a valid name')
          if (j.discoveries.some((other) => other !== d && nameKey(other.name) === nameKey(name)))
            return reject('Name already taken')
          j.discoveries = j.discoveries.map((other) => (other === d ? { ...d, name } : other))
          return accept(`${d.name} renamed to ${name}`)
        }
        case 'upgrade': {
          const item = action.item
          if (!items.includes(item)) return reject('Unknown upgrade')
          if (action.tradeIn !== undefined) {
            const trade = driveTrade(j)
            if (item !== 'jump' || !trade || action.tradeIn !== trade.item)
              return reject('Trade-in unavailable · review upgrades again')
            j.data = trade.remaining.data
            j.resources = trade.remaining.resources
            j.upgrades = { ...j.upgrades, [trade.item]: 0, jump: 1 }
            guide(f, true)
            return accept(`Traded ${upgradeNames[trade.item]} 1 for Jump drive 1`)
          }
          const n = j.upgrades[item] + 1
          if (n > 3) return reject('Maximum level')
          const { data, resources } = price(item, n)
          const cost =
            `${data} data` +
            (resources ? ` and ${resources} resource${resources === 1 ? '' : 's'}` : '')
          if (j.data < data || j.resources < resources) return reject(`Requires ${cost}`)
          j.data -= data
          j.resources -= resources
          j.upgrades = { ...j.upgrades, [item]: n }
          guide(f, true)
          return accept(`${upgradeNames[item]} ${n} · Spent ${cost}`)
        }
        case 'jump': {
          const { blocked, fuelKg, afterJumpSeconds } = quoteJump(action.star, j, f)
          if (blocked !== null) return reject(blocked)
          cancel()
          j.objective = goal
          j.cooldown = afterJumpSeconds
          budget.remaining--
          if (!visited.has(action.star.id)) addVisit(action.star.id)
          return {
            accepted: true,
            message: `Jump to ${action.star.name} · ${fuelLabel(fuelKg)}`,
            jump: { fuelKg, cooldownSeconds: j.cooldown },
          }
        }
        default:
          return reject('Not a survey command')
      }
    },
    stats: () => ({
      scanning: scanning ?? '',
      reading: !!reading,
      goal,
      progress,
      cooldown: j.cooldown,
      discoveries: j.discoveries.length,
      journalProblem: journalProblem(),
    }),
    dispose() {
      disposed = true
      readingFeedback = undefined
      cancel()
    },
  }
}
