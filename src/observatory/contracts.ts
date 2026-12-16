import type { WebGPURenderer } from 'three/webgpu'
import type { Settings, Voyage } from '../core/contracts'
import type { Observation } from '../universe/observationIndex'

/** These are lookup addresses. A valid selection still requires fresh evidence. */
export const targets = [
  { key: 'hole', name: 'Black hole', seed: 0, id: 'gen/1/-11,-10,-11/2' },
  { key: 'nebula', name: 'Nebula', seed: 0, id: 'nebula/1/0/gen/1/-4,29,-4/2' },
  { key: 'pulsar', name: 'Pulsar', seed: 0, id: 'gen/1/13,-21,23/0' },
  { key: 'ocean', name: 'Eyeball world', seed: 0, id: 'gen/1/14,0,1/0/disk/p1' },
  { key: 'ring', name: 'Ringed world', seed: 1, id: 'anomaly/1/ring/1/gen/1/44,-2,1/1/disk/p2' },
  { key: 'rogue', name: 'Rogue planet', seed: 0, id: 'anomaly/1/rogue/0/gen/1/25,-2,1/2/disk/p1' },
  { key: 'jupiter', name: 'Jupiter', seed: 0, id: 'jupiter' },
  { key: 'sun', name: 'Sun', seed: 0, id: 'sun' },
] as const

export type Target = (typeof targets)[number]
export type Key = Target['key']
export type Preferences = Readonly<Pick<Settings, 'preset' | 'reducedMotion' | 'palette'>>

export interface ObservationContext {
  readonly target: Target
  readonly renderer: WebGPURenderer
  readonly voyage: Voyage
  /** Null only for Sun and Jupiter. Resolve both directly from the Sol system. */
  readonly proof: Observation | null
  readonly settings: Preferences
  readonly signal: AbortSignal
  /** Throws if retired, aborted, or the selection is no longer current. */
  check(): void
}

export interface Aim {
  /** Offset in [-1,1]. Positive right and up. Centred initially. */
  x: number
  y: number
  /** Magnification in [1,4]. */
  zoom: number
  alternate: boolean
}

export interface View extends Aim {
  /** Seconds of model playback since selection, frozen when motion is off. */
  seconds: number
}

export interface Legend {
  caption: string
  /** Provide both fields for a second optical mode. */
  alternateLabel?: string
  alternateCaption?: string
  moving?: boolean
}

export interface Instrument extends Legend {
  /** Borrow the view for this draw only. The owner has already sized the canvas. */
  draw(view: Readonly<View>): void
  dispose(): void
}

export type OpenInstrument = (context: ObservationContext) => Promise<Instrument>

export type Command =
  | { type: 'select'; key: Key }
  | { type: 'aim'; aim: Aim }
  | { type: 'motion'; playing: boolean }
  | { type: 'close' }

export type Reading =
  | { phase: 'loading'; key: Key }
  | { phase: 'ready'; key: Key; legend: Legend; playing: boolean }
  | { phase: 'error'; key: Key; message: string }

export type CreateDeck = (
  host: HTMLElement,
  canvas: HTMLCanvasElement,
  send: (command: Command) => void,
  settings: Preferences,
) => { update(reading: Reading): void; dispose(): void }
