import type {
  Action,
  Authority,
  CreateAtlas,
  CreateVoyage,
  DeviceAction,
  OpenStoredWorld,
  VerifiedArchive,
  SlotAssessment,
  RecoveryDecision,
  RecoverableArchive,
  RecoveryOffer,
  RecoveryTicket,
  VoyageCommand,
  FlightArchive,
  FlightRecord,
  JumpQuote,
  SlotHeader,
} from '../../src/core/contracts'
import type { quoteJump, readHistory } from '../../src/game'
import type { createAtlas } from '../../src/ui'
import type { createVoyage } from '../../src/universe'

type Assert<T extends true> = T
type History = Awaited<ReturnType<typeof readHistory>>
export type Checks = [
  Assert<typeof createVoyage extends CreateVoyage ? true : false>,
  Assert<Authority extends Parameters<typeof readHistory>[1] ? true : false>,
  Assert<History['record'] extends FlightRecord['voyage'] ? true : false>,
  Assert<ReturnType<typeof quoteJump> extends JumpQuote ? true : false>,
  Assert<typeof createAtlas extends CreateAtlas<HTMLElement> ? true : false>,
]

declare const archive: FlightArchive
declare const flight: FlightRecord
declare const header: SlotHeader
declare const authority: Authority
declare const signal: AbortSignal
// @ts-expect-error A stale revision cannot be ignored.
void archive.write(flight, authority, signal)
// @ts-expect-error An untrusted header cannot replace a canonical authority.
void archive.read(header, header, signal)
// @ts-expect-error A v2 history alone would silently drop heat and shield state.
void archive.write(header, flight.voyage, authority, signal)

type NoVoyageCommand = Extract<DeviceAction['type'], VoyageCommand>
export type DeviceIsolation = Assert<[NoVoyageCommand] extends [never] ? true : false>
declare const dispatch: (action: DeviceAction) => void
// @ts-expect-error A device measurement cannot resume a player save.
dispatch({ type: 'resumeVoyage', mode: 'sol' })
// @ts-expect-error A measurement cannot trigger a save download.
dispatch({ type: 'backupVoyage', mode: 'sandbox' })
// @ts-expect-error A measurement cannot stage a recovery.
dispatch({ type: 'prepareRecovery', mode: 'unknown' })
// @ts-expect-error A measurement cannot replace a slot.
dispatch({ type: 'recoverVoyage', mode: 'unknown', fingerprint: '' })
// @ts-expect-error A measurement cannot inspect preserved copies.
dispatch({ type: 'listPreserved', mode: 'sol', after: null })
// @ts-expect-error A measurement cannot download a preserved copy.
dispatch({ type: 'exportPreserved', mode: 'sol', fingerprint: '' })

declare const command: (action: Action) => void
// @ts-expect-error A replacement must be bound to the exact reviewed bytes.
command({ type: 'recoverVoyage', mode: 'sol' })
// @ts-expect-error A mode alone cannot identify a preserved copy.
command({ type: 'exportPreserved', mode: 'sandbox' })
// @ts-expect-error The first request must explicitly reset pagination to null.
command({ type: 'listPreserved', mode: 'unknown' })

declare const storage: RecoverableArchive
declare const ticket: RecoveryTicket
declare const offer: RecoveryOffer
void storage.prepareRecovery('sol', signal)
void ticket.replace(flight, authority, signal)
// @ts-expect-error The displayed offer is not a write capability.
void offer.replace(flight, authority, signal)
// @ts-expect-error A confirmed replacement still needs a matching authority.
void ticket.replace(flight, signal)

declare const verified: VerifiedArchive
declare const openStored: OpenStoredWorld
declare const assessment: SlotAssessment
declare const result: RecoveryDecision
void verified.assessSlot('sol', openStored, signal)
void verified.listPreserved('sol', null, signal)
if (assessment.kind === 'damaged') {
  void verified.reviewSlot(assessment, openStored, signal)
  // @ts-expect-error Even an actual assessment cannot authorize a replacement.
  void assessment.ticket
}
// @ts-expect-error The player-facing offer lacks the stored revision watermark.
void verified.reviewSlot(offer, openStored, signal)
// @ts-expect-error The current flight's authority cannot verify arbitrary stored worlds.
void verified.assessSlot('unknown', authority, signal)
// @ts-expect-error No access to the experimental ticket factory through this boundary.
void verified.prepareRecovery('sol', signal)
if (result.kind === 'ready') {
  void result.ticket.replace(flight, authority, signal)
} else {
  // @ts-expect-error Healthy, missing, conflicting or unverified data cannot grant a ticket.
  void result.ticket
}
