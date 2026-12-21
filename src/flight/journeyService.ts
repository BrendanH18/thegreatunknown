import type { FlightRecord, Progression, Session, StarSystem, Voyage } from '../core/contracts'
import { verifyFlight } from '../game/flightRecord'
import { reviewSandbox, sameCheckpoint, type Service } from '../game/sandbox'
import type { createActions } from './actions'
import type { Passage } from './journey'
import type { trackFlight } from './journeyRecord'
import { fitsService, serviceCheckpoint } from './serviceSize'
import type { Ticks } from './ticks'

export interface ServiceTransfer {
  kind: 'service'
  source: Session
  voyage: Voyage
  message: string
  record: FlightRecord
  confirm(candidate: Session, system: StarSystem, prepared: FlightRecord): void
}

export async function verifiedService(
  request: ServiceTransfer,
  voyage: Voyage,
  source: Session | undefined,
  signal: AbortSignal,
): Promise<FlightRecord> {
  if (source !== request.source || voyage !== request.voyage || voyage.authority.mode !== 'sandbox')
    throw Error('Inactive Sandbox flight')
  if (!fitsService(request.record)) throw Error('Service flight changed')
  const record = await verifyFlight(request.record, voyage.authority, signal)
  signal.throwIfAborted()
  if (record.voyage.snapshot.ship.landed) throw Error('Service flight changed')
  return record
}

// Only a live journey supplies the passage, log and committed ticks.
// The source remains paused throughout preparation, including all GPU work.
export async function serviceFlight(
  command: Service,
  passage: Passage,
  game: Progression,
  t: Ticks,
  actions: ReturnType<typeof createActions>,
  log: ReturnType<typeof trackFlight>,
  manualPause: boolean,
  ownsMenu: () => boolean,
  signal: AbortSignal,
) {
  const { voyage, system } = passage
  const { authority } = voyage
  const source = actions.read()
  function boundary() {
    signal.throwIfAborted()
    if (
      !ownsMenu() ||
      document.hidden ||
      actions.read() !== source ||
      source.panel !== 'menu' ||
      !t.nav.paused ||
      voyage.authority !== authority ||
      source.journal !== game.journal
    )
      throw Error('Inactive menu')
    return {
      owner: passage,
      generation: passage.generation,
      signal,
      manualPause,
      mode: source.journal.mode,
      authority,
      system: system.star,
      flight: t.current(),
      journal: game.journal,
      thermal: t.entry.read(),
      committed: true,
      isolated: false,
      pending: !!t.nav.trajectory || t.planning.display.state === 'computing',
      scanning: Boolean(game.stats().scanning),
      guidance: !!t.planning.display.guidance || !!t.autopilot?.busy,
    }
  }
  const initial = boundary()
  if (initial.mode !== 'sandbox' || authority.mode !== 'sandbox')
    return 'Service is only available in a Sandbox flight'
  if (t.ship.landed || t.landing?.local) return 'Reach open space before servicing'
  const problem = log.problem()
  if (problem) return problem
  const checkpoint = serviceCheckpoint(initial.journal, t.nav.nodes, log)
  if (typeof checkpoint === 'string') return checkpoint
  const result = reviewSandbox(command, checkpoint, initial)
  if (!result.accepted) return result.message
  const { message, record } = result
  await passage.exchange(
    {
      kind: 'service',
      source,
      voyage,
      message,
      record,
      confirm(candidate, destination, prepared) {
        // While the old flight is still held, compare what the archive
        // verified and what the new renderer will actually reveal.
        const live = boundary()
        if (log.problem() || !fitsService(record) || !fitsService(prepared))
          throw Error('Source flight changed')
        const current = serviceCheckpoint(live.journal, t.nav.nodes, log)
        if (typeof current === 'string' || !result.confirm(current, live, prepared).accepted)
          throw Error('Source flight changed')
        const { snapshot } = prepared.voyage
        const { flight } = candidate
        if (
          !sameCheckpoint(snapshot.system, destination.star) ||
          !sameCheckpoint(snapshot.ship, flight.ship) ||
          !sameCheckpoint(snapshot.journal, candidate.journal) ||
          snapshot.time !== flight.time ||
          snapshot.targetId !== (flight.target?.body.id ?? null) ||
          flight.nodes.length ||
          flight.paused ||
          flight.warp !== 1 ||
          flight.rails ||
          Object.values(flight.controls).some((value) => value !== 0)
        )
          throw Error('Service flight changed')
      },
    },
    signal,
  )
  return ''
}
