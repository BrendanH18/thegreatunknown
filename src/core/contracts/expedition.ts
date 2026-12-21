import type { Coordinates, LandingSite, LandingMap } from './landing'
import type { Body, Subsystem, Surface } from './world'

/** Body-fixed degrees. Altitude is the ground under the boots in metres. */
export interface WalkPose extends LandingSite {
  /** Degrees clockwise from local north in [0, 360). */
  readonly heading: number
  /** Metres actually walked on this outing. */
  readonly distance: number
}

export type SampleKind = 'vein' | 'fragment' | 'core' | 'ridge'

export interface FieldSample extends LandingSite {
  readonly kind: SampleKind
  /** Simulation time of collection. */
  readonly time: number
}

export interface Expedition {
  readonly walker: WalkPose | null
  readonly samples: readonly FieldSample[]
}

/** Normalized axes. Forward, clockwise and right are positive. */
export interface WalkInput {
  readonly forward: number
  readonly turn: number
  readonly strafe: number
  readonly brisk: boolean
}

export interface Traverse extends Subsystem {
  readonly pose: WalkPose
  readonly speed: number
  readonly shipDistance: number
  readonly shipBearing: number
  readonly canBoard: boolean
  readonly blocked: string
  step(dt: number, input: WalkInput): void
  face(bearing: number): void
}

/** Begin on a safe patch outside the feet or validate and restore a saved pose. */
export type CreateTraverse = (
  body: Body,
  surface: Surface,
  map: LandingMap,
  ship: LandingSite,
  saved?: WalkPose,
) => Traverse

export interface FieldSite extends Coordinates {
  readonly kind: SampleKind
  readonly altitude: number
  readonly name: string
  readonly finding: string
  readonly sampled: boolean
}

export type CreateFieldSites = (
  seed: number,
  body: Body,
  surface: Surface,
  map: LandingMap,
  ship: LandingSite,
  samples: readonly FieldSample[],
) => readonly FieldSite[]

/** Live, borrowed data. All bearings are degrees clockwise from north. */
export interface ExcursionDisplay {
  readonly walker: WalkPose
  readonly speed: number
  readonly shipDistance: number
  readonly shipBearing: number
  readonly canBoard: boolean
  readonly sites: readonly FieldSite[]
  /** Nearby logged outcrops outside the current route. Display only. */
  readonly stakes: readonly FieldSample[]
  /** -1 for the spacecraft, otherwise an index into sites. */
  readonly selected: number
  readonly distance: number
  readonly bearing: number
  readonly canSample: boolean
  readonly message: string
}

export type ExcursionCommand =
  | { type: 'disembark' | 'board' | 'sample' | 'face' }
  | { type: 'guide'; index: number }
  | ({ type: 'walk' } & WalkInput)
