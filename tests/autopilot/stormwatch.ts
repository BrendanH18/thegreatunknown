import { readFileSync } from 'node:fs'
import type { FlightRecord } from '../../src/core/contracts'
import { kepler } from '../../src/physics/kepler'
import { solarSystem } from '../../src/universe'

/** G16's earned high orbit, or a later launch window on the same conic.
 * Only the starting epoch and state advance. The transfer flies normally. */
export function highOrbit(days: number): FlightRecord {
  const file = 'tasks/ops/gameplay-repair/G16/evidence/high-orbit.json'
  const record = JSON.parse(readFileSync(file, 'utf8')) as FlightRecord
  if (!days) return record
  const { voyage } = record
  const { snapshot } = voyage
  const { ship, time } = snapshot
  const { mu } = solarSystem().bodies.find(({ id }) => id === ship.frameId)!
  const dt = days * 86_400
  const later = { ...snapshot, time: time + dt, ship: { ...ship, ...kepler(ship, mu, dt) } }
  return { ...record, voyage: { ...voyage, snapshot: later } }
}
