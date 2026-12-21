import type { Body, Outfit, Star } from '../core/contracts'
import type { indexHistory, indexRecords } from '../game'
import { fieldPlate } from './fieldPlate'

export interface JournalSample {
  readonly records: ReturnType<typeof indexRecords>
  readonly outfit?: Outfit | undefined
  readonly merit?: number | undefined
  readonly history?: ReturnType<typeof indexHistory>
  readonly notice: string
  readonly busy?: boolean
  readonly panel?: 'codex' | 'upgrades'
  resolve(id: string, signal: AbortSignal): Promise<{ body: Body; star?: Star } | null>
}
type Entry = NonNullable<ReturnType<JournalSample['records']['entry']>>

const unknown = 'Unknown'
const seconds = new Intl.NumberFormat('en', { maximumFractionDigits: 3 })
const physicalValue = new Intl.NumberFormat('en', { maximumSignificantDigits: 5 })
const time = (t?: number | null) => (t == null ? unknown : `${seconds.format(t)} s`)
const measure = (n: number | null, unit: string) =>
  n === null
    ? unknown
    : `${Math.abs(n) >= 1e10 ? n.toExponential(4) : physicalValue.format(n)} ${unit}`

function group(host: HTMLElement, heading: string) {
  const h = document.createElement('h4')
  h.textContent = heading
  const list = document.createElement('dl')
  host.append(h, list)
  return (name: string, value: string | null) => {
    const term = document.createElement('dt')
    const detail = document.createElement('dd')
    term.textContent = name
    detail.textContent = value ?? unknown
    list.append(term, detail)
  }
}

export function evidence(host: HTMLElement, entry: Entry, history: JournalSample['history']) {
  const { id, recordedVisit, discovery } = entry
  const log = history?.entry(id)
  const visit = log?.visit
  host.replaceChildren()
  const row = group(host, 'Flight log · TDB from J2000')
  if (discovery) {
    row(
      discovery.first ? 'First survey in journal' : 'Survey',
      time(discovery.timeTdbSeconds) + (log?.surveySource === 'v1' ? ' · legacy' : ''),
    )
    row('Survey award', `+${discovery.dataAward} data`)
    row('Orbital dust', discovery.sampled ? 'Collected · +2 resources' : 'No sample recorded')
  }
  row(
    'First visit',
    !recordedVisit
      ? 'No visit recorded'
      : visit?.source === 'v1'
        ? 'Legacy · time unknown'
        : visit
          ? `${visit.source} · ${time(visit.timeTdbSeconds)}`
          : 'Recorded · time unknown',
  )
  if (history && log) {
    row('Arrivals logged', String(log.recordedArrivals))
    if (log.lastArrivalTdbSeconds !== null) row('Last arrival', time(log.lastArrivalTdbSeconds))
    if (history.landedAtPrefix === id) row('Legacy checkpoint', 'On surface')
  }
  row('First logged landing', time(log?.firstRecordedLandingTdbSeconds))
  if (history?.source === 'v1') {
    const note = document.createElement('p')
    note.textContent = `Partial history. Arrival and landing logs begin at ${time(history.sinceTdbSeconds)}.`
    host.append(note)
  }
}

// All model and catalogue values come from the selected canonical W7 entry.
export function physical(host: HTMLElement, plate: HTMLElement, { id, discovery }: Entry) {
  const body = discovery?.body
  const star = discovery?.star
  if (!body) return false
  plate.replaceChildren(fieldPlate(body, id === 'earth'))
  host.replaceChildren()
  if (star) {
    const c = star.catalogue
    const row = group(host, c.source === 'generated' ? 'Generated star' : c.source)
    row(c.source === 'HYG observations' ? 'Catalogue label' : 'Stellar label', star.label)
    row('Spectral class', c.spectralClass)
    row('Absolute magnitude', c.absoluteMagnitude?.toString() ?? null)
  }
  const origin =
    id.startsWith('gen/') || (id.startsWith('hyg/') && body.kind !== 'star')
      ? 'Generated'
      : id.startsWith('hyg/')
        ? 'HYG star'
        : 'Sol'
  const row = group(host, origin + ' · ' + body.source)
  row('Model label', body.label)
  row('Type', body.kind)
  row('Composition', body.composition)
  row('Mean radius', measure(body.radiusM, 'm'))
  row('Gravity at radius', measure(body.atMeanRadius.gravityMPerS2, 'm/s²'))
  row('Escape at radius', measure(body.atMeanRadius.escapeSpeedMPerS, 'm/s'))
  row('Atmosphere', body.atmosphere ? body.atmosphere.composition : 'None modelled')
  if (body.atmosphere) row('Base pressure', measure(body.atmosphere.pressurePa, 'Pa'))
  const estimate = star?.estimated ?? body.estimated
  row('Mass estimate', measure(estimate.massKg, 'kg'))
  row('Temperature estimate', measure(estimate.temperatureK, 'K'))
  return true
}
