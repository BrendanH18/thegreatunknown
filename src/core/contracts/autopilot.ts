import type { BurnTrial } from './planning'
import type { Ship } from './runtime'
import type { Body, Borrowed, Burn, Ephemeris, State, Surface } from './world'

export type Apsis = 'periapsis' | 'apoapsis'

/** Altitudes in metres above the mean radius of the current primary. */
export type AutopilotRequest =
  /** One hop to a moon of the primary, to its parent, or to a sibling. Ends in orbit there. */
  | { readonly program: 'transfer'; readonly targetId: string }
  | { readonly program: 'circularize'; readonly at: Apsis }
  | { readonly program: 'altitude'; readonly altitude: number }
  /** Match the target's orbital plane. Null matches the primary's equator. */
  | { readonly program: 'plane'; readonly targetId: string | null }
  | { readonly program: 'coast'; readonly to: Apsis }
  /** Fly the pilot's own planned burns in order. */
  | { readonly program: 'plan' }
  /** Airless ground only. Hold position at a measured clearance in metres. Never touches down. */
  | { readonly program: 'descend'; readonly clearance: number }
  | { readonly program: 'ascend'; readonly altitude: number }

export type AutopilotProgramId = AutopilotRequest['program']

/** All that a program may know. Ship and nodes are owned copies taken at `time`. */
export interface Situation {
  readonly time: number
  readonly ship: Borrowed<Ship>
  /** Engine upgrade, 0 to 3. */
  readonly level: number
  readonly nodes: readonly Readonly<Burn>[]
  /** Private to the autopilot. Sample any time, in any order. Frames are
   * overwritten in place, and may have been restamped across a yield. */
  readonly tree: Ephemeris
  readonly terrain: (Surface & { reliefBound(body: Body): number }) | null
}

/** Closed-loop local flight. The computer selects target hold and owns the clock. */
export interface Steering {
  readonly outcome: 'flying' | 'done' | 'failed'
  /** Short reason once the outcome is settled. */
  readonly message: string
  /** Same borrowed trial as burn guidance. Null exactly when the outcome settles.
   * Never allocate here. `seconds` is positive and no longer than 1/60 s in
   * flight. A rehearsal plans in steps of 0.1 s. */
  plan(ship: Borrowed<Ship>, time: number, seconds: number, engineLevel: number): BurnTrial | null
  status(): SteeringStatus
}

export interface SteeringStatus {
  readonly phase: string
  /** Metres above the ground below, or above the mean radius out of its range. */
  readonly clearance: number
  /** Surface-relative metres per second. Positive up. */
  readonly vertical: number
  readonly lateral: number
}

export type AutopilotLeg =
  /** `before` is the predicted state in ship.frameId at node.time, without the impulse. */
  | {
      readonly kind: 'burn'
      readonly label: string
      readonly node: Readonly<Burn>
      readonly before: State
      /** Throttle limit in (0, 1]. */
      readonly limit: number
    }
  /** Ends at this absolute time, or earlier on any change of primary. */
  | { readonly kind: 'coast'; readonly label: string; readonly until: number }
  | { readonly kind: 'steer'; readonly label: string; readonly steering: Steering }
  | { readonly kind: 'done'; readonly message: string }
  /** An honest failure. The flight is handed back to the pilot. */
  | { readonly kind: 'stop'; readonly reason: string }

export interface QuoteLeg {
  readonly label: string
  readonly deltaV: number
  /** Absolute simulation time. Null for a margin, which has no set time. */
  readonly time: number | null
}

export interface AutopilotQuote {
  /** Total m/s over all legs, with the margins the program will insist on. */
  readonly deltaV: number
  /** Transfers only. Estimated kg remaining after the quoted burns and margins. */
  readonly fuelAfter?: number
  /** The correction allowance could leave too little fuel to enter orbit. */
  readonly captureRisk?: true
  /** Transfers only. True when continuing a flight without a new departure. */
  readonly underway?: boolean
  /** Absolute simulation time at which the program should finish. */
  readonly arrival: number
  readonly legs: readonly QuoteLeg[]
  /** One sentence for the pilot, e.g. the orbit it ends in. */
  readonly summary: string
}

export interface TransferShortfall {
  /** The solver found a route with a departure or capture shortfall. */
  readonly needsFuel?: true
  /** Extra m/s needed for the priced manoeuvre, including required margins. */
  readonly shortfallDeltaV?: number
}

export type QuoteResult =
  | { readonly ok: true; readonly quote: AutopilotQuote }
  | ({ readonly ok: false; readonly reason: string } & TransferShortfall)

/** One instance per request. It may remember its own search between calls.
 * Both generators yield between small steps of work, hold no resources and
 * may be abandoned at any yield. The result must not depend on slicing. */
export interface AutopilotProgram {
  /** Player-facing, e.g. "Fly to Moon". */
  readonly title: string
  quote(situation: Situation): Generator<void, QuoteResult, void>
  /** Called at the start, and after every leg, with the state actually reached. */
  next(situation: Situation): Generator<void, AutopilotLeg, void>
}

export interface AutopilotDraft extends TransferShortfall {
  readonly request: AutopilotRequest
  readonly state: 'computing' | 'ready' | 'refused'
  readonly quote: AutopilotQuote | null
  /** Why the program is not available. Empty unless refused. */
  readonly reason: string
}

/** Borrowed until the next frame. Reused between frames. */
export interface AutopilotDisplay {
  readonly engaged: boolean
  readonly request: AutopilotRequest | null
  readonly title: string
  readonly phase: 'idle' | 'planning' | 'coasting' | 'burning' | 'steering'
  /** Current leg, e.g. "Capture at Moon". */
  readonly label: string
  /** Absolute time of the next event, or null while planning or steering. */
  readonly until: number | null
  readonly steering: SteeringStatus | null
  /** Fastest warp the pilot allows while it coasts. */
  readonly cap: number
  /** An extra press at maximum warp can batch normal ticks on a long
   * transfer. Armed between eligible coasts, cleared on takeover or reload. */
  readonly fastCoast?: 'available' | 'armed' | 'active' | undefined
  /** The program being considered in the dialog. */
  readonly draft: AutopilotDraft | null
}
