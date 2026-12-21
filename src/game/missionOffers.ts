import type { MissionKind, MissionOrder, MissionScene, ReturnTarget } from '../core/contracts'
import { sampleLimit } from '../core/field'
import { fieldWorld, missionPlans, reportLimit, surveyWorld } from '../core/missions'
import { portIds } from '../core/ports'
import { journalLimit } from './validation'

/** Rebuild on the paused board and again when accepting. Only the current
 * primary and destinations resolved by this voyage may issue an order. */
export function missionOffers(scene: MissionScene, targets: readonly ReturnTarget[]) {
  const { flight, journal, ledger, shipLog, samples, merit } = scene
  const local: MissionOrder[] = []
  const returns: MissionOrder[] = []
  const body = flight.primary.body
  const systemId = flight.sources[0]?.body.id
  const { id: bodyId } = body
  if (
    !systemId ||
    ledger.reports.length >= reportLimit ||
    !(flight.ship.integrity > 0) ||
    bodyId !== flight.ship.frameId ||
    !journal.visited.includes(bodyId)
  )
    return { local, returns }
  const done = new Set(ledger.reports.map((row) => row.kind + ' ' + row.bodyId))
  if (ledger.active) done.add(ledger.active.kind + ' ' + ledger.active.bodyId)
  function offer(kind: MissionKind) {
    if (merit >= missionPlans[kind].requires && !done.has(kind + ' ' + bodyId))
      local.push({ kind, bodyId, systemId: systemId! })
  }
  const surveyed = journal.discoveries.some((d) => d.bodyId === bodyId)
  const port = systemId === 'sun' && portIds.some((id) => id === bodyId)
  const room = journal.discoveries.length < journalLimit
  if (surveyWorld(body)) {
    if (!surveyed && room) offer('survey')
    if (surveyed) offer('baseline')
    if (port && !shipLog.berth) offer('shakedown')
    if (fieldWorld(body)) {
      if (samples.length <= sampleLimit - 2) offer('field')
      if (samples.length < sampleLimit) {
        if (port) offer('delivery')
        if (!flight.ship.landed && samples.some((s) => s.bodyId === bodyId)) offer('transect')
      }
    }
    if (port && !shipLog.berth) offer('circuit')
    if (surveyed && journal.upgrades.jump > 0 && room) offer('voyage')
  }
  if (targets.length) {
    const known = new Set(journal.discoveries.map((d) => d.bodyId))
    const visited = new Set(journal.visited)
    for (const t of targets) {
      if (
        t.bodyId === bodyId ||
        !known.has(t.bodyId) ||
        !visited.has(t.bodyId) ||
        (t.systemId !== systemId && !journal.upgrades.jump) ||
        done.has('return ' + t.bodyId)
      )
        continue
      returns.push({ kind: 'return', bodyId: t.bodyId, systemId: t.systemId })
      done.add('return ' + t.bodyId)
    }
  }
  return { local, returns }
}
