import type {
  Authority,
  Expedition,
  FieldSample,
  FlightRecord,
  LandingSite,
  WalkPose,
} from '../core/contracts'
import { sampleKinds, sampleLimit } from '../core/field'
import { InvalidEnvelope } from './archiveVerified'
import { readHistory } from './history'
import { validId } from './validation'

function check(ok: unknown): asserts ok {
  if (!ok) throw new InvalidEnvelope('Invalid flight archive')
}

function fields(value: object, names: readonly string[]) {
  check(
    value &&
      Object.getPrototypeOf(value) === Object.prototype &&
      Object.keys(value).length === names.length &&
      names.every((key) => Object.hasOwn(value, key)),
  )
}

const base = ['version', 'voyage', 'temperatureK', 'shieldKg']
const parked = [...base, 'surface']
const field = [...parked, 'expedition']
const coordinates = ['bodyId', 'latitude', 'longitude', 'altitude']
const pose = [...coordinates, 'heading', 'distance']
const sample = [...coordinates, 'kind', 'time']

function location(site: LandingSite, keys: readonly string[], altitudeLimit = 16_000): LandingSite {
  fields(site, keys)
  const { bodyId, latitude, longitude, altitude } = site
  check(
    validId(bodyId) &&
      Number.isFinite(latitude) &&
      Math.abs(latitude) <= 90 &&
      Number.isFinite(longitude) &&
      Math.abs(longitude) <= 180 &&
      Number.isFinite(altitude) &&
      Math.abs(altitude) <= altitudeLimit,
  )
  return { bodyId, latitude, longitude, altitude }
}

function captureExpedition(
  source: Expedition,
  surface: LandingSite | null,
  voyage: FlightRecord['voyage'],
): Expedition {
  fields(source, ['walker', 'samples'])
  const { walker, samples } = source
  let saved: WalkPose | null = null
  if (walker !== null) {
    const site = location(walker, pose)
    const { heading, distance } = walker
    check(
      surface?.bodyId === site.bodyId &&
        Number.isFinite(heading) &&
        heading >= 0 &&
        heading < 360 &&
        Number.isFinite(distance) &&
        distance >= 0,
    )
    saved = Object.freeze({ ...site, heading, distance })
  }
  check(
    Array.isArray(samples) &&
      samples.length <= sampleLimit &&
      Object.keys(samples).length === samples.length,
  )
  const log: FieldSample[] = []
  const sites = new Set<string>()
  let previous = voyage.prefix?.time
  for (let i = 0; i < samples.length; i++) {
    check(Object.hasOwn(samples, i))
    const row = samples[i]!
    const site = location(row, sample)
    const { kind, time } = row
    check(
      sampleKinds.includes(kind) &&
        Number.isFinite(time) &&
        time >= previous &&
        time <= voyage.snapshot.time,
    )
    // A pole or date-line site has more than one representation. Normalize
    // only the comparison key, leaving the recorded signed degrees untouched.
    const { bodyId, latitude, longitude } = site
    const east = Math.abs(latitude) === 90 ? 0 : longitude === -180 ? 180 : longitude
    const key = bodyId + ' ' + latitude + ' ' + east
    check(!sites.has(key))
    sites.add(key)
    log.push(Object.freeze({ ...site, kind, time }))
    previous = time
  }
  return Object.freeze({ walker: saved, samples: Object.freeze(log) })
}

/** Validate and detach the small mutable part before any asynchronous work.
 * readHistory separately owns the large bounded snapshot and journal lists. */
export function flightEnvelope(input: FlightRecord): FlightRecord {
  fields(input, input?.version === 5 ? field : input?.version === 4 ? parked : base)
  const { version, voyage, temperatureK, shieldKg } = input
  check(
    (version === 3 || version === 4 || version === 5) &&
      voyage?.version === 2 &&
      voyage.snapshot?.version === 1 &&
      voyage.snapshot.generatorVersion === 1,
  )
  const { ship, nodes } = voyage.snapshot
  check(
    Number.isFinite(shieldKg) &&
      shieldKg >= 0 &&
      shieldKg <= 24 &&
      Number.isFinite(temperatureK) &&
      temperatureK >= 0 &&
      temperatureK <= (shieldKg > 0 ? 1200 : 500_000) &&
      ship?.dryMass === 5976 + shieldKg &&
      ship.heat === Math.max(0, Math.min(1, (temperatureK - 300) / 1200)),
  )
  if (input.version === 3) {
    check(ship.landed === false)
    return { version: 3, voyage, temperatureK, shieldKg }
  }
  const site = input.surface
  let surface: LandingSite | null = null
  check(ship.landed === (site !== null))
  if (site !== null) {
    // Leave headroom above the terrain for the ship centre.
    surface = Object.freeze(location(site, coordinates, 16_050))
    check(
      surface.bodyId === ship.frameId &&
        ship.hold === 'manual' &&
        ship.integrity > 0 &&
        nodes?.length === 0,
    )
  }
  if (input.version === 4) return { version: 4, voyage, temperatureK, shieldKg, surface }
  const expedition = captureExpedition(input.expedition, surface, voyage)
  return { version: 5, voyage, temperatureK, shieldKg, surface, expedition }
}

/** Keep the wire version through verification, including the final streamed
 * byte comparison and device-local revision changes on cloud restore. */
export async function verifyFlight(input: FlightRecord, authority: Authority, signal: AbortSignal) {
  signal.throwIfAborted()
  const captured = flightEnvelope(input)
  const samples = captured.version === 5 ? captured.expedition.samples : undefined
  const { record } = await readHistory(captured.voyage, authority, signal, samples)
  signal.throwIfAborted()
  return Object.freeze(flightEnvelope({ ...captured, voyage: record }))
}

/** Lazy migration leaves the stored bytes, recovery copy and cloud base alone. */
export function currentRecord(input: FlightRecord): Extract<FlightRecord, { version: 5 }> {
  const record = flightEnvelope(input)
  if (record.version === 5) return record
  return {
    ...record,
    version: 5,
    surface: record.version === 3 ? null : record.surface,
    expedition: Object.freeze({ walker: null, samples: Object.freeze([]) }),
  }
}
