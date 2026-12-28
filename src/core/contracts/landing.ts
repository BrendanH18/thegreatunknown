import type { Body, Borrowed, Stats, Vec3 } from './world'
import type { Controls, Ship } from './runtime'
import type { ExcursionCommand, ExcursionDisplay, FieldSample } from './expedition'

/** Planetocentric degrees in the rotating frame, east positive. */
export interface Coordinates {
  readonly latitude: number
  readonly longitude: number
}

/** A fresh Sandbox flight only, never a change to a running ship. */
export interface PracticeApproach {
  readonly bodyId: string
  /** Null chooses a sunlit site with good terrain. */
  readonly site: Coordinates | null
}

/** The ship carries the actual inertial position, velocity and attitude. */
export interface LandingSite extends Coordinates {
  readonly bodyId: string
  /** Height of the ship centre above the reference sphere, in metres. */
  readonly altitude: number
}

export interface LandingReading extends Coordinates {
  readonly bodyId: string
  readonly name: string
  readonly eligible: boolean
  /** Empty only at an assessed, suitable site. */
  readonly hazard: string
  readonly slope: number
  readonly tilt: number
  /** Vertical gap beneath the nominal 8 m gear, in metres. */
  readonly gap: number
  /** Speeds relative to the rotating ground in m/s. */
  readonly vertical: number
  readonly east: number
  readonly north: number
  readonly gravity: number
  /** Inertial unit vectors. */
  readonly up: Readonly<Vec3>
  readonly eastAxis: Readonly<Vec3>
  readonly northAxis: Readonly<Vec3>
}

export interface LandingInspection {
  height: number
  slope: number
  hazard: string
}

export interface LandingMap {
  /** Reused by the simulation. Call only from the committed tick. */
  read(body: Body, ship: Borrowed<Ship>, time: number): LandingReading
  /** Validate independently of the current reading. Reuse out when supplied. */
  inspect(body: Body, site: Coordinates, out?: LandingInspection): LandingInspection
  /** Load and validate the shared Earth coast data on demand. */
  prepare(body: Body): Promise<void>
  dispose(): void
  stats(): Stats
}

/** Dynamics own the ship exactly while a contact session is active. */
export type GearPhase =
  'free' | 'preparing' | 'offline' | 'contact' | 'supported' | 'lifting' | 'crashed' | 'fault'
export interface LandingGear {
  readonly phase: GearPhase
  readonly message: string
  /** Load the contact code ahead of the final approach, or retry after an outage. */
  warm(): void
  /** Begin local simulation or restore a previously validated support pose. */
  enter(body: Body, time: number): void
  /** False means no time, propellant or pose was committed. */
  step(
    time: number,
    seconds: number,
    level: number,
    controls: Readonly<Controls>,
    aim: Readonly<Vec3>,
    launch: boolean,
  ): boolean
  dispose(): void
  stats(): Stats
}

export type LandingMode = 'manual' | 'level' | 'rate' | 'approach' | 'ascent'
export interface LandingDemand {
  readonly mode: LandingMode
  /** Target local velocities for the optional rate assist, in m/s. */
  readonly vertical: number
  readonly east: number
  readonly north: number
}
export interface LandingPilot {
  /** A borrowed solution. Manual uses the raw ship controls and no target. */
  plan(
    body: Body,
    ship: Borrowed<Ship>,
    ground: LandingReading,
    demand: LandingDemand,
    raw: Readonly<Controls>,
    level: number,
  ): {
    controls: Readonly<Controls>
    aim: Readonly<Vec3> | null
    message: string
    outcome: 'flying' | 'hold' | 'orbit' | 'abort'
    /** A pilot taking over now can start with fixed upright hover throttle. */
    canTrim: boolean
  }
  reset(): void
  stats(): Stats
}

export interface LandingDisplay extends LandingDemand {
  readonly excursion?: ExcursionDisplay | null
  readonly samples?: readonly FieldSample[]
  /** Resolve a row only when the pilot opens the log. Earlier systems can be unloaded. */
  readonly sampleReport?: (sample: FieldSample) => { world: string; finding: string } | undefined
  readonly reading: LandingReading
  /** Low approach advice includes the space needed as the pads settle.
   * Contact and support still use the actual footprint in reading.hazard. */
  readonly siteHazard?: string
  readonly phase: GearPhase
  readonly settling: boolean
  readonly active: boolean
  /** The current message explains a refused request or a failed orbital approach. */
  readonly refused?: boolean
  /** A fuel check is pending or was cancelled before taking control. */
  readonly approachNotice?: boolean
  readonly message: string
  /** Manual trim or held input can request thrust with an empty tank. */
  readonly throttleDemand?: number
  readonly throttle: number
  readonly hover: number
  readonly fuel: number
  /** Fixed ticks per frame requested by the pilot during a long assist. */
  readonly pace: number
  readonly target: Coordinates | null
  readonly bearing: number
  readonly distance: number
  readonly canFly: boolean
  /** The pilot's choice. It draws only while `nightRings` is above zero. */
  readonly night?: boolean
  /** Ring spacing in metres over dark ground below 2 km, otherwise zero. */
  readonly nightRings?: number
}
export type LandingCommand =
  | ExcursionCommand
  | { type: 'mode'; mode: LandingMode }
  | { type: 'rate'; vertical: number; east: number; north: number }
  | { type: 'throttle'; value: number }
  | { type: 'mark'; site: Coordinates | null }
  | { type: 'launch' | 'cut' | 'close' | 'toggle' | 'pace' | 'retry' | 'night' }
