import type { Borrowed } from '../../../src/core/contracts'
import type { EarthFrame, EarthSequence, OpenEarthSequence } from '../earth-link'

// Both policies require an explicit choice. A second request at the visible
// one-second ascent hold may authorize a bounded powered continuation.
// The last launch command belongs to the old endpoint, never the next step.
export type AirPolicy = 'ascent' | 'coast'
export const decisionStep = 60
export const hoverEnd = 30 * decisionStep

export type AirFrame = Borrowed<
  Pick<EarthFrame, 'generation' | 'time' | 'tick' | 'ship' | 'controls' | 'shield' | 'air'> & {
    policy: AirPolicy
    steps: number
    padGap: number
    clearance: number
    sweptMargin: number
  }
>

export interface AirFlight {
  readonly exit: EarthFrame
  readonly policy: AirPolicy
  /** Keep presenting exit until the first accepted airborne step. */
  sample(): AirFrame | undefined
  /** At most one 1/60 second interval. False retains the previous endpoint.
   * Only interval 61 of ascent requires the identical accepted frame at 60. */
  step(hold?: AirFrame): boolean
  dispose(): void
}

// Preparation is synchronous and inert. Only the live release owner can
// grant permission after a final check. It never hands over the contact rig.
export type PrepareAir = (
  exit: EarthFrame,
  policy: AirPolicy,
  anchor: Pick<EarthFrame, 'bodyFixedUp' | 'time'>,
  terrain: Uint8Array,
  signal: AbortSignal,
  committed: () => boolean,
) => AirFlight | undefined

export interface ReleaseSequence extends EarthSequence {
  /** A successful transfer retires contact at zero elapsed time, exactly once. */
  transfer(shown: EarthFrame, policy: AirPolicy): AirFlight | undefined
}

export type OpenRelease = (...args: Parameters<OpenEarthSequence>) => Promise<ReleaseSequence>
