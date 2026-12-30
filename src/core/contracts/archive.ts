import type { Mode } from './runtime'
import type { Authority, Voyage, VoyageRecord } from './voyage'
import type { Subsystem } from './world'
import type { LandingSite } from './landing'
import type { Expedition } from './expedition'
import type { MissionLedger } from './missions'
import type { ShipLog } from './ports'
import type { SavePreview } from '../cloudProtocol'

/** The embedded ship owns hull integrity. Heat and dry mass are derived checks. */
interface ArchiveState {
  readonly voyage: VoyageRecord
  readonly temperatureK: number
  readonly shieldKg: number
}

/** Older versions remain readable in place until the flight progresses. */
export type FlightRecord = ArchiveState &
  (
    | { readonly version: 3 }
    | { readonly version: 4; readonly surface: LandingSite | null }
    | { readonly version: 5; readonly surface: LandingSite | null; readonly expedition: Expedition }
    | {
        readonly version: 6
        readonly surface: LandingSite | null
        readonly expedition: Expedition
        readonly shipLog: ShipLog
      }
    | {
        readonly version: 7
        readonly surface: LandingSite | null
        readonly expedition: Expedition
        readonly shipLog: ShipLog
        readonly missions: MissionLedger
      }
  )

/** A revision is scoped to one mode. Zero denotes an empty slot. */
export interface SlotHeader {
  readonly mode: Mode
  readonly revision: number
  readonly seed: number | null
  readonly time: number | null
}

/** Only false establishes that an unpowered coast is clear. */
export type SaveTrajectory = boolean | 'unchecked'

export interface SavePosition {
  /** Retain the last clear flight through both hazards and uncertain encounters. */
  readonly approach?: SaveTrajectory
  /** A new flight may begin descending before its first durable edit. */
  readonly launch?: FlightRecord
}

export interface FlightArchive extends Subsystem {
  inspect(mode: Mode, signal: AbortSignal): Promise<SlotHeader>
  /** Null only for a matching empty slot. A stale header rejects with a conflict. */
  read(
    header: SlotHeader,
    authority: Authority,
    signal: AbortSignal,
    checkpoint?: boolean,
  ): Promise<FlightRecord | null>
  write(
    expected: SlotHeader,
    next: FlightRecord,
    authority: Authority,
    signal: AbortSignal,
    options?: SavePosition & {
      preservePrevious?: boolean | 'separate'
      deferSync?: boolean
      commitId?: string
      /** The first edit on a fresh attempt should keep the original campaign. */
      retry?: boolean
    },
  ): Promise<SlotHeader>
  /** Best effort JSON for recovery, including rejected records. Never interpret it as HTML. */
  exportCopy(mode: Mode, signal: AbortSignal): Promise<Blob | null>
}

export type CreateFlightArchive = () => FlightArchive

/** A description for confirmation. Possession does not authorize a write. */
export interface RecoveryOffer {
  readonly mode: Mode
  readonly fingerprint: string
  readonly bytes: number
}

/** Kept by the archive owner during review. One attempt consumes it. */
export interface RecoveryTicket extends Subsystem {
  readonly offer: RecoveryOffer
  replace(
    next: FlightRecord,
    authority: Authority,
    signal: AbortSignal,
    position?: SavePosition,
  ): Promise<SlotHeader>
}

/** C1407 storage experiment only. It cannot authorize the live recovery menu. */
export interface RecoverableArchive extends FlightArchive {
  prepareRecovery(mode: Mode, signal: AbortSignal): Promise<RecoveryTicket>
  exportPreserved(mode: Mode, fingerprint: string, signal: AbortSignal): Promise<Blob | null>
}

/** Open a disposable authority for the stored world, independent of the current flight. */
export type OpenStoredWorld = (
  mode: Mode,
  seed: number,
  signal: AbortSignal,
) => Promise<Pick<Voyage, 'authority' | 'dispose'>>

/** A replacement must also be playable in the record's original layout. */
export type OpenTransferWorld = (
  mode: Mode,
  seed: number,
  signal: AbortSignal,
  starter?: boolean,
) => Promise<
  Pick<Voyage, 'authority' | 'dispose'> & {
    verifyStart(
      record: FlightRecord,
      limit?: AbortSignal,
    ): Promise<void | { approach: true | 'unchecked' }>
  }
>

/** Any uncertain failure keeps the slot intact and permits only a best-effort export. */
export type RecoveryRefusal =
  | { readonly kind: 'healthy'; readonly header: SlotHeader }
  | { readonly kind: 'missing' }
  | { readonly kind: 'conflict' }
  | { readonly kind: 'unverified' }

/** Keep the revision watermark with the owner. Only show the offer to the pilot. */
export interface DamagedSlot {
  readonly kind: 'damaged'
  readonly offer: RecoveryOffer
  readonly generation: number
}

/** A read-only menu assessment never holds an open transaction or grants a write. */
export type SlotAssessment = RecoveryRefusal | DamagedSlot

export type RecoveryDecision =
  RecoveryRefusal | { readonly kind: 'ready'; readonly ticket: RecoveryTicket }

/** Ascending lowercase SHA-256 keys, at most 16. The next cursor is exclusive. */
export interface PreservedPage {
  readonly mode: Mode
  readonly fingerprints: readonly string[]
  readonly next: string | null
  /** Display only, keyed by file fingerprint. Older and damaged originals may have no entry. */
  readonly summaries?: Readonly<
    Record<string, { readonly preview?: SavePreview; readonly savedAt?: number }>
  >
}

/** The only recovery surface for the live owner. No unconditional ticket factory. */
export interface VerifiedArchive extends FlightArchive {
  assessSlot(mode: Mode, open: OpenStoredWorld, signal: AbortSignal): Promise<SlotAssessment>
  /** Capture and classify again. Refuse a different mode, size, digest or generation. */
  reviewSlot(
    expected: DamagedSlot,
    open: OpenStoredWorld,
    signal: AbortSignal,
  ): Promise<RecoveryDecision>
  listPreserved(mode: Mode, after: string | null, signal: AbortSignal): Promise<PreservedPage>
  exportPreserved(mode: Mode, fingerprint: string, signal: AbortSignal): Promise<Blob | null>
}

export interface MenuSample {
  readonly recovery?: RecoveryOffer
  readonly canRecover?: boolean
  /** Show the read-only collection even if the live slot is absent or healthy. */
  readonly canListPreserved?: boolean
  /** Omit until requested. Kept separate from the offer for a current damaged slot. */
  readonly preserved?: PreservedPage
  readonly mode: Mode
  readonly seed: number
  readonly slots: readonly SlotHeader[]
  readonly busy: boolean
  /** Persistence status for this flight, independent of account-wide sync. */
  readonly autosave?: string
  readonly notice: string
  readonly canSave: boolean
  readonly canTravel: boolean
}

export interface FlightMenu extends Subsystem {
  update(sample: MenuSample): void
}
