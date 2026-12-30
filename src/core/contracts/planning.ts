import type { Controls, Ship } from './runtime'
import type {
  Borrowed,
  Burn,
  Dynamics,
  Propulsion,
  Random,
  Star,
  StarSystem,
  State,
  Stats,
  Surface,
  Trajectory,
  Vec3,
} from './world'

/** One owned request. A successful result can be taken once. */
export interface PredictionRequest {
  step(maxProbes: number): Trajectory | null
  cancel(): void
}

export interface Forecast {
  readonly dynamics: Dynamics
  /** Snapshot positions and nodes now. Replaces any older request. */
  beginPrediction(...input: Parameters<Dynamics['predict']>): PredictionRequest
}

export type CreateForecast = (system: StarSystem, surface: Surface) => Forecast

export type BurnPhase =
  | 'aligning'
  | 'waiting'
  | 'burning'
  | 'complete'
  | 'cancelled'
  | 'fuel'
  | 'late'
  | 'drift'
  | 'residual'

/** Borrowed until acceptance or cancellation. Target is a unit inertial vector. */
export interface BurnTrial {
  readonly controls: Readonly<Controls>
  readonly target: Readonly<Vec3>
  readonly seconds: number
}

export interface BurnStatus extends Stats {
  readonly phase: BurnPhase
  readonly requested: number
  readonly ignition: number
  readonly duration: number
  readonly mainKg: number
  readonly error: number
  readonly axial: number
  readonly pointing: number
  readonly spin: number
}

export interface BurnGuidance {
  /** Absolute TDB time and one positive simulation interval no longer than 1/60 s. */
  plan(time: number, seconds: number, engineLevel: number): BurnTrial | null
  /** Resolve against the frozen propulsion profile before committing the pilot. */
  accept(profile: Propulsion, seconds: number): void
  cancel(): void
  stats(): BurnStatus
}

export type CreateBurnGuidance = (
  ship: Borrowed<Ship>,
  node: Readonly<Burn>,
  before: Borrowed<State>,
  level: number,
  limit?: number,
) => BurnGuidance

/** Replace the immutable batch atomically. Reuse an array until its contents change. */
export interface SkyFeed {
  readonly random: Random
  sample(): readonly Star[]
  /** Verified optical points outside the Sol catalogue, by increasing
   * apparent V. Each row holds ecliptic x, y, z in metres, absolute V,
   * and colour temperature in K. No identities or navigation authority. */
  distant?(): Float32Array | undefined
}

/** Borrowed until the next frame. Guidance is present only while active. */
export interface PlanningDisplay {
  readonly state: 'idle' | 'computing' | 'ready' | 'truncated' | 'error'
  readonly reason: string
  readonly impulses: number
  readonly guidance: BurnStatus | null
  /** Initial warp offered by Execute. The pilot can change it in flight. */
  readonly coastRate?: number
  /** Armed, with steering deferred until the real-time alignment window. */
  readonly coasting?: boolean
  /** The pilot's own plan while the autopilot flies a burn in front of it. */
  readonly own?: readonly Burn[] | null
}
