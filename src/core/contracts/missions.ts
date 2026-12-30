import type { FieldSample } from './expedition'
import type { Payload, ShipLog } from './ports'
import type { Flight, Journal } from './runtime'
import type { Subsystem } from './world'

export type MissionKind =
  | 'survey'
  | 'shakedown'
  | 'baseline'
  | 'field'
  | 'return'
  | 'delivery'
  | 'transect'
  | 'circuit'
  | 'voyage'

/** The anchor is always a world. A mission may take the pilot beyond it. */
export interface MissionOrder {
  readonly kind: MissionKind
  readonly bodyId: string
  readonly systemId: string
}

interface Observation {
  readonly time: number
  readonly bodyId: string
}

/** Position direction in the primary's inertial frame. SI except for solar elevation in degrees. */
export interface OrbitReading extends Observation {
  readonly type: 'reading'
  readonly x: number
  readonly y: number
  readonly z: number
  readonly height: number
  readonly speed: number
  readonly elevation: number
}

export type MissionProof =
  | (Observation & { readonly type: 'discover' | 'dust' | 'orbit' })
  | (Observation & { readonly type: 'dock'; readonly call: number })
  | (Observation & { readonly type: 'depart'; readonly payload: Exclude<Payload, 'standard'> })
  | (Observation & { readonly type: 'sample'; readonly index: number })
  | OrbitReading

export interface Mission extends MissionOrder {
  readonly started: number
  /** Primary at acceptance. Different from bodyId only for a return survey. */
  readonly fromId: string
  /** Zero-based index of the original camp's sample for transects only. */
  readonly reference: number | null
  readonly proofs: readonly MissionProof[]
}

export interface MissionReport extends Mission {
  readonly filed: number
}

export interface MissionLedger {
  readonly active: Mission | null
  readonly reports: readonly MissionReport[]
}

/** A known, visited world resolved by the current voyage's authority. */
export interface ReturnTarget {
  readonly bodyId: string
  readonly systemId: string
  readonly name: string
  /** The original world name when the pilot uses an alias. */
  readonly catalogueName?: string
  readonly system: string
}

export interface MissionScans {
  /** Null means ordinary scan rules. An empty string permits a mission reading. */
  requestReading(flight: Flight): string | null
  /** Recheck the committed flight and record a fresh pass, returning pilot feedback. */
  finishReading(flight: Flight): string
}

export interface MissionTracker extends MissionScans, Subsystem {
  /** Immutable replacements. No borrowed flight or journal is retained. */
  readonly ledger: MissionLedger
  readonly merit: number
  readonly revision: number
  /** First observation primes the event cursors. Call on committed steps and actions. */
  observe(flight: Flight, journal: Journal, shipLog: ShipLog, samples: readonly FieldSample[]): void
  /** The caller verifies availability against current offers and the voyage authority. */
  accept(
    order: MissionOrder,
    flight: Flight,
    journal: Journal,
    shipLog: ShipLog,
    samples: readonly FieldSample[],
  ): string
  cancel(): string
  file(time: number): string
}

export interface MissionScene {
  readonly flight: Flight
  /** The pilot can already operate the surface controls from here. */
  readonly landingOpen?: boolean
  /** To orbit still owns the ship, including with the surface panel closed. */
  readonly ascending?: boolean
  /** Rate is targeting zero on all three axes. The ship can still be moving. */
  readonly zeroRates?: boolean
  /** Local Approach is flying, including with the landing panel closed. */
  readonly approaching?: boolean
  readonly journal: Journal
  readonly shipLog: ShipLog
  readonly samples: readonly FieldSample[]
  readonly ledger: MissionLedger
  readonly merit: number
}

export interface MissionStep {
  readonly label: string
  readonly hint: string
  /** Telemetry for finished work or the current step. */
  readonly detail?: string
}

/** All copy is plain text. The panel uses textContent even for custom aliases. */
export interface MissionBrief extends MissionOrder {
  readonly title: string
  readonly destination: string
  readonly catalogueName?: string
  readonly system: string
  readonly description: string
  readonly reward: number
  readonly steps: readonly MissionStep[]
  readonly completed: number
  readonly result?: string
  readonly filed?: number
  /** Only a real route to a known body or system. Omit when no route is available. */
  readonly route?: { readonly label: string; readonly bodyId: string; readonly systemId: string }
}

export interface MissionBoard {
  readonly merit: number
  readonly active: MissionBrief | null
  readonly offers: readonly MissionBrief[]
  readonly returns: readonly MissionBrief[]
  readonly reports: readonly MissionBrief[]
  readonly notice: string
  /** Resolving further destinations. Local work remains available. */
  readonly searching: boolean
}

export type MissionCommand =
  | { type: 'accept'; order: MissionOrder }
  | { type: 'file' | 'cancel' | 'close' }
  | { type: 'route'; bodyId: string; systemId: string }

export interface MissionPanel extends Subsystem {
  update(board: MissionBoard): void
}
