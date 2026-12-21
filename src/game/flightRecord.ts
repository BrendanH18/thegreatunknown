import type {
  Authority,
  Expedition,
  FieldSample,
  FlightRecord,
  LandingSite,
  PortCall,
  ShipLog,
  WalkPose,
} from '../core/contracts'
import { isFlightVersion } from '../core/cloudProtocol'
import { sampleKinds, sampleLimit } from '../core/field'
import { emptyMissions } from '../core/missions'
import { emptyShipLog, finishes, payloads, portIds } from '../core/ports'
import { InvalidEnvelope } from './archiveVerified'
import { readHistory } from './history'
import { captureMissions, verifyMissions } from './missionProof'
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
const fitted = [...field, 'shipLog']
const recordKeys = { 3: base, 4: parked, 5: field, 6: fitted, 7: [...fitted, 'missions'] }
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

function captureShipLog(source: ShipLog, voyage: FlightRecord['voyage']): ShipLog {
  fields(source, ['outfit', 'berth', 'calls'])
  const { outfit, berth, calls } = source
  fields(outfit, ['finish', 'payload'])
  const { finish, payload } = outfit
  check(finishes.includes(finish) && payloads.includes(payload))
  check(
    Array.isArray(calls) &&
      calls.length <= portIds.length &&
      Object.keys(calls).length === calls.length,
  )
  const log: PortCall[] = []
  const epochs = new Set<number>()
  const { snapshot, prefix } = voyage
  let previous = -Infinity
  let latest = -Infinity
  for (let i = 0; i < calls.length; i++) {
    check(Object.hasOwn(calls, i))
    const row = calls[i]!
    fields(row, ['bodyId', 'first', 'last', 'count'])
    const { bodyId, first, last, count } = row
    // Visits to different ports can interleave. Only the first capture
    // orders rows, and a single capture cannot belong to two stations.
    check(
      portIds.includes(bodyId) &&
        !log.some((call) => call.bodyId === bodyId) &&
        Number.isSafeInteger(count) &&
        count > 0 &&
        Number.isFinite(first) &&
        Number.isFinite(last) &&
        first >= prefix?.time &&
        first > previous &&
        (count === 1 ? first === last : first < last) &&
        last <= snapshot.time &&
        !epochs.has(first) &&
        !epochs.has(last),
    )
    previous = first
    latest = Math.max(latest, last)
    epochs.add(first)
    epochs.add(last)
    log.push(Object.freeze({ bodyId, first, last, count }))
  }
  let saved: ShipLog['berth'] = null
  if (berth !== null) {
    fields(berth, ['bodyId', 'time'])
    const { bodyId, time } = berth
    const { ship, nodes, system } = snapshot
    check(
      system?.id === 'sun' &&
        ship.frameId === bodyId &&
        !ship.landed &&
        ship.hold === 'damp' &&
        ship.integrity > 0 &&
        ship.integrity <= 1 &&
        nodes?.length === 0 &&
        time === latest &&
        log.some((call) => call.bodyId === bodyId && call.last === time),
    )
    saved = Object.freeze({ bodyId, time })
  }
  return Object.freeze({
    outfit: Object.freeze({ finish, payload }),
    berth: saved,
    calls: Object.freeze(log),
  })
}

/** Local and streamed readers require exactly the fields for this generation. */
export function checkFlightFields(input: FlightRecord) {
  check(isFlightVersion(input?.version))
  fields(input, recordKeys[input.version])
}

/** Validate and detach the small mutable part before any asynchronous work.
 * readHistory separately owns the large bounded snapshot and journal lists. */
export function flightEnvelope(input: FlightRecord): FlightRecord {
  checkFlightFields(input)
  const { voyage, temperatureK, shieldKg } = input
  check(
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
  const missions = 'missions' in input ? captureMissions(input.missions, voyage) : undefined
  const expedition = captureExpedition(input.expedition, surface, voyage)
  if (input.version === 5)
    return { version: 5, voyage, temperatureK, shieldKg, surface, expedition }
  const shipLog = captureShipLog(input.shipLog, voyage)
  if (missions)
    return { version: 7, voyage, temperatureK, shieldKg, surface, expedition, shipLog, missions }
  return { version: 6, voyage, temperatureK, shieldKg, surface, expedition, shipLog }
}

/** Keep the wire version through verification, including the final streamed
 * byte comparison and device-local revision changes on cloud restore. */
export async function verifyFlight(input: FlightRecord, authority: Authority, signal: AbortSignal) {
  signal.throwIfAborted()
  const captured = flightEnvelope(input)
  const samples = 'expedition' in captured ? captured.expedition.samples : undefined
  const shipLog = 'shipLog' in captured ? captured.shipLog : undefined
  const { record } = await readHistory(captured.voyage, authority, signal, samples, shipLog)
  signal.throwIfAborted()
  const verified = flightEnvelope({ ...captured, voyage: record })
  if ('missions' in verified) {
    await verifyMissions(
      verified.missions,
      record,
      verified.expedition,
      verified.shipLog,
      authority,
      signal,
    )
    signal.throwIfAborted()
  }
  return Object.freeze(verified)
}

/** Lazy migration leaves the stored bytes, recovery copy and cloud base alone. */
export function currentRecord(input: FlightRecord): Extract<FlightRecord, { version: 7 }> {
  const record = flightEnvelope(input)
  if ('missions' in record) return record
  return {
    ...record,
    version: 7,
    surface: record.version === 3 ? null : record.surface,
    expedition:
      'expedition' in record
        ? record.expedition
        : Object.freeze({ walker: null, samples: Object.freeze([]) }),
    shipLog: 'shipLog' in record ? record.shipLog : captureShipLog(emptyShipLog(), record.voyage),
    missions: captureMissions(emptyMissions(), record.voyage),
  }
}
