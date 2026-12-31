import type { Settings, WorldVisual } from './runtime'
import type { Body, Borrowed, Subsystem } from './world'

export type EarthLayer = 'day-4096' | 'day-8192' | 'lights-4096' | 'lights-8192' | 'cloud'

/** Packed rows from the south pole upwards. Level zero first, through 1 × 1. */
export interface PackedImage {
  readonly format: 'r8' | 'rgba8' | 'srgb'
  readonly width: number
  readonly height: number
  readonly levels: readonly Uint8Array<ArrayBuffer>[]
}

export interface MapDecoder extends Subsystem {
  /** Compact sources can return only their 1024-wide (cloud 512) mip tail.
   * `progress` runs when a queued layer starts and while its bytes arrive. */
  decode(
    layer: EarthLayer,
    signal: AbortSignal,
    resolution?: 'mip-tail',
    progress?: () => void,
  ): Promise<PackedImage>
}

export interface EarthMaps<T> {
  readonly day: T
  readonly lights: T
  readonly cloud: T
}

/** W2 retains ownership. W5 may only sample the maps during this visual's lifetime.
 * A mip tail explicitly requests the 1024/1024/512 chains of a compact set. */
export type MappedWorldFactory<Node, T> = (
  body: Body,
  settings: Borrowed<Settings>,
  maps?: Promise<EarthMaps<T>>,
  resolution?: 'mip-tail',
) => WorldVisual<Node>
