import type { Body, Discovery, Flight, Journal, Star } from '../core/contracts'
import { milestone } from './guide'
import { driveTrade, price } from './upgradeCosts'
import { dataAward, items, nameKey, validateJournal, validName } from './validation'

// Catalogue labels have a wider alphabet than player aliases (e.g. CO₂ and
// uncertain spectra). Pass these to textContent only. Never echo rejected text.
function label(value: string) {
  if (typeof value !== 'string' || value.length > 512 || /[<>\p{C}\p{Zl}\p{Zp}]/u.test(value))
    return null
  return value.trim().normalize('NFC') || null
}

const finite = (n: number) => (Number.isFinite(n) ? n : null)
const positive = (n: number) => (n > 0 ? finite(n) : null)

function bodyFacts(body: Body) {
  const radiusM = positive(body.radius)
  const muM3PerS2 = positive(body.mu)
  const air = body.atmosphere
  // Spherical model at mean radius, independent of rotation and terrain.
  const potential = radiusM && muM3PerS2 ? muM3PerS2 / radiusM : null
  return {
    source: 'simulation model',
    label: label(body.name),
    kind: label(body.kind),
    composition: label(body.composition),
    radiusM,
    muM3PerS2,
    spinRadPerS: finite(body.spinRate),
    estimated: {
      massKg: positive(body.mass),
      temperatureK: positive(body.temperature),
    },
    atMeanRadius: {
      gravityMPerS2: potential && radiusM ? positive(potential / radiusM) : null,
      escapeSpeedMPerS: potential ? positive(Math.sqrt(2 * potential)) : null,
    },
    atmosphere: air
      ? { composition: label(air.composition), pressurePa: positive(air.pressure) }
      : null,
  } as const
}

// The root must resolve the full ID in the current universe before calling.
// Sol's game values differ from HYG row zero.
function sourceOf(id: string) {
  if (id === 'sun') return 'Sol reference'
  if (/^hyg\/[1-9]\d{0,5}$/.test(id)) return 'HYG observations'
  if (id.startsWith('gen/1/')) return 'generated'
  return 'unknown'
}

function starFacts(star: Star) {
  const { id, position, spectralClass } = star
  const source = sourceOf(id)
  const dark = source === 'generated' && spectralClass === 'BH'
  const { x, y, z } = position
  return {
    label: label(star.name),
    catalogue: {
      source,
      spectralClass: spectralClass === 'Unknown' ? null : label(spectralClass),
      absoluteMagnitude: dark ? null : finite(star.absoluteMagnitude),
      positionM: [x, y, z].every(Number.isFinite) ? { x, y, z } : null,
    },
    estimated: {
      massKg: positive(star.mass),
      temperatureK: dark ? null : positive(star.temperature),
    },
  } as const
}

function upgradeOptions(j: Journal) {
  return items.map((item) => {
    const level = j.upgrades[item]
    if (level === 3) return { item, level, next: null } as const
    const cost = price(item, level + 1)
    const missing = {
      data: Math.max(0, cost.data - j.data),
      resources: Math.max(0, cost.resources - j.resources),
    }
    const affordable = missing.data === 0 && missing.resources === 0
    return { item, level, next: { level: level + 1, cost, missing, affordable } } as const
  })
}

interface Context {
  readonly flight?: Flight
  readonly body?: Body
  readonly star?: Star
}

// Build on ledger changes, never in the render loop. Keep only detached
// values. Resolve visible entries on demand against the current tick.
export function indexRecords(j: Journal) {
  validateJournal(j)
  const visited = new Set(j.visited)
  const sampled = new Set(j.sampled)
  const discoveries = new Map<string, Discovery>()
  const names = new Map<string, string>()
  for (const { bodyId, time, name, first } of j.discoveries) {
    discoveries.set(bodyId, { bodyId, time, name, first })
    names.set(nameKey(name), bodyId)
  }

  function entry(id: string, { flight, body, star }: Context = {}) {
    const d = discoveries.get(id)
    const recordedVisit = visited.has(id)
    if (!d && !recordedVisit) return null
    const landedNow =
      flight &&
      Number.isFinite(flight.time) &&
      flight.primary.body.id === id &&
      flight.primary.frame.id === id &&
      flight.ship.frameId === id
        ? flight.ship.landed
        : null
    return {
      id,
      recordedVisit,
      landedNow,
      discovery: d
        ? {
            first: d.first,
            timeTdbSeconds: d.time,
            name: d.name,
            dataAward: dataAward(id),
            sampled: sampled.has(id),
            body: body?.id === id ? bodyFacts(body) : null,
            star: star?.id === id ? starFacts(star) : null,
          }
        : null,
    } as const
  }

  // Preview only. Progression still decides whether to accept an action.
  function proposedName(id: string, input: string) {
    if (!discoveries.has(id) || typeof input !== 'string') return null
    const name = input.normalize('NFC').trim()
    if (!validName(name)) return null
    const owner = names.get(nameKey(name))
    return owner === undefined || owner === id ? name : null
  }

  return {
    mode: j.mode,
    objective: milestone(j),
    data: j.data,
    resources: j.resources,
    upgrades: upgradeOptions(j),
    driveTrade: driveTrade(j),
    discoveredIds: [...discoveries.keys()],
    visitedIds: [...visited],
    entry,
    proposedName,
  } as const
}
