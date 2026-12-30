import type { Dispatch, JobPool, Mode, Save } from './runtime'
import type { Body, Random, Star, StarSystem, Subsystem, Universe, Vec3 } from './world'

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
  /** A stored Sandbox can use the assisted home even when the live one doesn't. */
  bodies(
    ids: readonly string[],
    signal: AbortSignal,
    starter?: boolean,
  ): Promise<readonly (BodyIdentity | null)[]>
}

export interface Voyage extends Neighbourhood {
  readonly authority: Authority
  /** System support for a star issued by this voyage. Travel still requires resolution. */
  canVisit(star: Star): boolean
  body(id: string, signal: AbortSignal): Promise<Body | null>
}

/** Supply createRandom(seed) once at the root. The jobs remain owned by the root. */
export type CreateVoyage = (
  mode: Mode,
  seed: number,
  random: Random,
  jobs: JobPool,
  signal: AbortSignal,
  sandboxStarter?: boolean,
) => Promise<Voyage>

export interface JumpQuote {
  readonly fuelKg: number
  readonly availableKg: number
  readonly cooldownSeconds: number
  readonly afterJumpSeconds: number
  readonly blocked: string | null
  /** Sandbox pilots can refuel at any star, even after spending their last fare. */
  readonly freeService?: boolean
  /** Atlas preview only. Reviewing this fare prepares the clock before confirmation. */
  readonly preparation?: string
}

/** Explicit requests only. Cell axes are ecliptic, 10 ly, signed int16. */
export type AtlasQuery =
  | { readonly kind: 'local' | 'regions' | 'binaries' | 'surveys' }
  | { readonly kind: 'visits' | 'nearby'; readonly page: number }
  | {
      readonly kind: 'cell'
      readonly centre: readonly [number, number, number]
      readonly page: number
    }
  | { readonly kind: 'exact'; readonly id: string }

export interface AtlasBrowse {
  readonly query: AtlasQuery
  readonly pages: number
  readonly busy: boolean
  /** A successful exact lookup selects this ID once, without confirming travel. */
  readonly focusId?: string
  request(query: AtlasQuery): void
}

export interface AtlasInspection {
  readonly destination: Destination
  readonly system?: StarSystem
}

export interface AtlasSample {
  readonly seed?: number
  readonly time?: number
  /** Read-only. Never authorizes travel or changes the frozen departure. */
  inspect?(id: string, signal: AbortSignal): Promise<AtlasInspection>
  readonly revision: number
  readonly current: Star
  readonly stars: readonly Star[] | null
  readonly visited: ReadonlySet<string>
  readonly description: string
  readonly browse?: AtlasBrowse
  canVisit?(star: Star): boolean
  prepareJump?(id: string): void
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
