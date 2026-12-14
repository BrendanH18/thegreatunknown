import type { Dispatch, JobPool, Mode, Save } from './runtime'
import type { Body, Random, Star, Subsystem, Universe, Vec3 } from './world'

export interface StellarEstimate {
  readonly origin: 'HYG' | 'generated'
  readonly luminosityWatts: number
  readonly lifetimeSeconds: number
  readonly habitableInner: number
  readonly habitableOuter: number
  readonly frostLine: number
}

export interface Destination {
  readonly star: Star
  readonly label: string
  readonly available: boolean
  readonly estimates: StellarEstimate | undefined
  readonly startId: string | null
}

export interface Neighbourhood extends Universe {
  readonly home: Star
  catalogue(signal?: AbortSignal): Promise<readonly Star[]>
  resolve(id: string, signal?: AbortSignal): Promise<Destination | undefined>
  sample(
    observer: Readonly<Vec3>,
    primaryId: string,
    signal?: AbortSignal,
  ): Promise<readonly Star[]>
}

export interface BodyIdentity {
  readonly id: string
  readonly systemId: string
  readonly landable: boolean
}

/** Trusted by the loader. All results are canonical for this seed, generator and home. */
export interface Authority {
  readonly mode: Mode
  readonly seed: number
  readonly generatorVersion: number
  readonly homeId: string
  star(id: string, signal: AbortSignal): Promise<Star | null>
  bodies(ids: readonly string[], signal: AbortSignal): Promise<readonly (BodyIdentity | null)[]>
}

export interface Voyage extends Neighbourhood {
  readonly authority: Authority
  body(id: string, signal: AbortSignal): Promise<Body | null>
}

/** Supply createRandom(seed) once at the root. The jobs remain owned by the root. */
export type CreateVoyage = (
  mode: Mode,
  seed: number,
  random: Random,
  jobs: JobPool,
  signal: AbortSignal,
) => Promise<Voyage>

export interface JumpQuote {
  readonly fuelKg: number
  readonly availableKg: number
  readonly cooldownSeconds: number
  readonly afterJumpSeconds: number
  readonly blocked: string | null
}

export interface AtlasSample {
  readonly revision: number
  readonly current: Star
  readonly stars: readonly Star[] | null
  readonly visited: ReadonlySet<string>
  readonly description: string
  quote(id: string): JumpQuote | null
}

export interface Atlas extends Subsystem {
  update(sample: AtlasSample): void
  refresh(): void
}
export type CreateAtlas<Root> = (root: Root, dispatch: Dispatch) => Atlas

export interface HistoryEvent {
  readonly sequence: number
  readonly time: number
  readonly kind: 'arrival' | 'primary' | 'landing' | 'discovery' | 'complete'
  readonly systemId: string
  readonly bodyId: string
}

export interface VoyageRecord {
  readonly version: 2
  readonly snapshot: Save
  readonly prefix: {
    readonly source: 'v1' | 'new'
    readonly time: number
    readonly systemId: string
    readonly landedOn: string | null
    readonly visits: number
    readonly discoveries: number
    readonly completed: boolean
  }
  readonly events: readonly HistoryEvent[]
}
