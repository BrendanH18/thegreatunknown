import { floorRadius } from '../autopilot/orbits'
import type { MissionKind, MissionOrder, MissionScene, ReturnTarget } from '../core/contracts'
import { sampleLimit } from '../core/field'
import { fieldWorld, missionPlans, reportLimit, surveyWorld } from '../core/missions'
import { portIds } from '../core/ports'
import { engineExhaust } from '../ship/burn'
import { assistedAir } from '../ship/landingAscent'
import { remainingEvents } from './journalCapacity'
import { returnRoute } from './missionLaunch'
import { scanRange } from './payload'
import { journalLimit } from './validation'

// Dust reaches above even a deep atmosphere. The scanner still needs to
// reach a safe orbit of its own before we can offer a first survey.
export function canScanAboveAir({ flight, journal, shipLog, merit }: MissionScene) {
  const { body } = flight.primary
  const floor = floorRadius(body, null) - body.radius
  const range = scanRange(journal.upgrades.scanner, shipLog.outfit, merit)
  return Math.ceil(floor / 1000) * 1000 <= range
}

/** Even a launch from the highest terrain on the equator must reach
 * orbital speed. Give the ship the benefit of its best engine and a
 * full tank. To orbit also refuses thick air. This can rule out a
 * climb, never promise one. */
export function needsReturnPlan({ primary, reliefBound, ship }: MissionScene['flight']) {
  const { body } = primary
  const radius = body.radius + (reliefBound ?? 16_000)
  const ideal = Math.sqrt(body.mu / radius) - Math.abs(body.spinRate) * radius
  if ((body.atmosphere?.density ?? 0) > assistedAir) return true
  return ideal > engineExhaust(3) * Math.log1p(18_000 / ship.dryMass)
}

/** Sandbox shows a doubtful trip with a caution, since fuel and backups are
 * free. Exploration waits until the usual estimate finds a way back. */
function worthOffering(scene: MissionScene) {
  const { via, tight, far } = returnRoute(scene)
  return via !== 'none' && !far && (scene.journal.mode === 'sandbox' || !tight)
}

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
  // A survey, and every jump, must append to the event log.
  const events = remainingEvents(journal)
  const room = journal.discoveries.length < journalLimit && events > 0
  if (surveyWorld(body)) {
    if (!surveyed && room && canScanAboveAir(scene)) offer('survey')
    if (surveyed) offer('baseline')
    if (port && !shipLog.berth) offer('shakedown')
    // A campaign pilot can return via a jump from above the air.
    // Sandbox can also request service there. Never strand a new pilot
    // by advertising a surface round trip that needs either capability.
    // Leave out worlds where nothing could take off and leave again.
    if (
      fieldWorld(body) &&
      (journal.mode === 'sandbox' || journal.upgrades.jump > 0 || !needsReturnPlan(flight)) &&
      worthOffering(scene)
    ) {
      if (samples.length <= sampleLimit - 2) offer('field')
      if (samples.length < sampleLimit) {
        if (port) offer('delivery')
        if (!flight.ship.landed && samples.some((s) => s.bodyId === bodyId)) offer('transect')
      }
    }
    if (port && !shipLog.berth) offer('circuit')
    // Arrive, scan the new world, then arrive back.
    if (surveyed && journal.upgrades.jump > 0 && room && events >= 3) offer('voyage')
  }
  if (targets.length) {
    const known = new Set(journal.discoveries.map((d) => d.bodyId))
    const visited = new Set(journal.visited)
    for (const t of targets) {
      if (
        t.bodyId === bodyId ||
        !known.has(t.bodyId) ||
        !visited.has(t.bodyId) ||
        (t.systemId !== systemId && !(journal.upgrades.jump && events)) ||
        done.has('return ' + t.bodyId)
      )
        continue
      returns.push({ kind: 'return', bodyId: t.bodyId, systemId: t.systemId })
      done.add('return ' + t.bodyId)
    }
  }
  return { local, returns }
}
