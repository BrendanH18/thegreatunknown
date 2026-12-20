import type { FlightRecord, LandingSite } from '../core/contracts'
import { InvalidEnvelope } from './archiveVerified'
import { validId } from './validation'

function check(ok: unknown): asserts ok {
  if (!ok) throw new InvalidEnvelope('Invalid flight archive')
}

function fields(value: object, names: string[]) {
  check(
    value &&
      Object.getPrototypeOf(value) === Object.prototype &&
      Object.keys(value).length === names.length &&
      names.every((key) => Object.hasOwn(value, key)),
  )
}

/** Validate and detach the small mutable part before any asynchronous work.
 * readHistory separately owns the large bounded snapshot and journal lists. */
export function flightEnvelope(input: FlightRecord): FlightRecord {
  const base = ['version', 'voyage', 'temperatureK', 'shieldKg']
  fields(input, input?.version === 4 ? [...base, 'surface'] : base)
  const { version, voyage, temperatureK, shieldKg } = input
  check(
    (version === 3 || version === 4) &&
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
    fields(site, ['bodyId', 'latitude', 'longitude', 'altitude'])
    const { bodyId, latitude, longitude, altitude } = site
    check(
      validId(bodyId) &&
        bodyId === ship.frameId &&
        Number.isFinite(latitude) &&
        Math.abs(latitude) <= 90 &&
        Number.isFinite(longitude) &&
        Math.abs(longitude) <= 180 &&
        Number.isFinite(altitude) &&
        Math.abs(altitude) <= 16_050 &&
        ship.hold === 'manual' &&
        ship.integrity > 0 &&
        nodes?.length === 0,
    )
    surface = Object.freeze({ bodyId, latitude, longitude, altitude })
  }
  return { version: 4, voyage, temperatureK, shieldKg, surface }
}

/** Lazy migration leaves the stored bytes, recovery copy and cloud base alone. */
export function currentRecord(input: FlightRecord) {
  const record = flightEnvelope(input)
  return record.version === 3 ? { ...record, version: 4 as const, surface: null } : record
}
