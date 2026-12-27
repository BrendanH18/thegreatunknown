import type { FlightRecord, SaveTrajectory } from '../core/contracts'
import { isPreview, type SavePreview } from '../core/cloudProtocol'
import { portNames } from '../core/ports'

export interface SaveDetails {
  readonly preview?: SavePreview
  readonly savedAt?: number
  readonly unchecked?: true
}

// Derive labels from the saved frame, never from a selected target, player
// alias or a running simulation. Older records have the same snapshot.
export function previewFlight(
  record: FlightRecord,
  approach: SaveTrajectory = false,
): SavePreview | undefined {
  const snapshot = record?.voyage?.snapshot
  const id = snapshot?.ship?.frameId
  if (typeof id !== 'string' || !Array.isArray(snapshot.journal?.discoveries)) return
  const generated = /\/p(\d)(?:\/m(\d))?$/.exec(id)
  const world = generated
    ? 'World ' +
      (Number(generated[1]) + 1) +
      (generated[2] ? ' ' + String.fromCharCode(97 + Number(generated[2])) : '')
    : /^[a-z]+$/.test(id)
      ? id[0]!.toUpperCase() + id.slice(1)
      : id === snapshot.system?.id + '/binary/b'
        ? snapshot.system.name + ' B'
        : snapshot.system?.name
  if (typeof world !== 'string') return
  const port = 'shipLog' in record && record.shipLog?.berth
  const place = port
    ? 'Docked at ' + portNames[port.bodyId]
    : 'expedition' in record && record.expedition?.walker
      ? 'Exploring ' + world
      : snapshot.ship.landed
        ? 'Landed on ' + world
        : approach === 'unchecked'
          ? 'In flight near ' + world
          : world + (approach ? ' approach' : ' orbit')
  const location = generated ? place + ' · ' + snapshot.system?.name : place
  const preview = { location, surveyed: snapshot.journal.discoveries.length }
  return isPreview(preview) ? preview : undefined
}

export function saveDetails(
  record: FlightRecord,
  savedAt?: number,
  approach: SaveTrajectory = false,
): SaveDetails {
  const preview = previewFlight(record, approach)
  return {
    ...(preview && { preview }),
    ...(savedAt && { savedAt }),
    ...(approach === 'unchecked' && { unchecked: true }),
  }
}
