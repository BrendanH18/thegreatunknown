import type { Borrowed, ShieldState } from '../../../src/core/contracts'
import type { Owner } from '../../physics/earth-split'
import type { Reading } from '../earth-support/rig'
import type { ReturnSample } from '../return-guidance'

// The camera uses radial clearance above the height field. Only contact.stats
// carries the signed pad gap and the nearest mesh distance to the ship centre.
type Picture = Pick<
  ReturnSample,
  | 'time'
  | 'tick'
  | 'elapsed'
  | 'altitude'
  | 'clearance'
  | 'up'
  | 'drift'
  | 'relativeSpeed'
  | 'relativeVelocity'
  | 'bodyRotation'
  | 'bodyFixedUp'
  | 'ship'
  | 'controls'
  | 'throttle'
  | 'fuel'
  | 'temperature'
  | 'integrity'
  | 'ablator'
  | 'sun'
  | 'air'
>

type State =
  | { phase: 'descent' | 'settling' | 'departing' | 'away'; departure: false }
  | { phase: 'supported'; departure: true }
  | { phase: 'refused'; departure: false; reason: string }

// A detached picture of one accepted endpoint. No world, command or ticket.
// A provisional permit during the observation period does not enable flight.
export type EarthFrame = Borrowed<
  Picture &
    State & {
      generation: number
      contact: Reading
      shield: ShieldState
      offTicks: number
      streak: number
      driftMetres: number
      peakDepth: number
      permitted: boolean
      firstPermit: number
      permitLosses: number
    }
>

export interface EarthSequence {
  /** Same identity until a commit or state transition. */
  sample(): EarthFrame
  /** Advance at most one paid or idle 60 Hz tick. False means no commit. */
  step(): boolean
  /** Only a fresh pilot request at this exact held frame can begin departure. */
  depart(shown: EarthFrame): boolean
  dispose(): void
}

// This private boundary only borrows the still-frozen Earth gate. Its owner
// must remain live until disposal. An abort also retires a pending open.
export type OpenEarthSequence = (
  bits: Uint8Array,
  owner: Owner,
  gate: ReturnSample,
  signal: AbortSignal,
) => Promise<EarthSequence>
