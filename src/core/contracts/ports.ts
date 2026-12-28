import type { Borrowed, Quaternion, StarSystem, State, Subsystem, Vec3 } from './world'
import type { Controls, Ship } from './runtime'

/** Sol's five established port orbits. The body ID also identifies its port. */
export type PortId = 'earth' | 'moon' | 'mars' | 'jupiter' | 'saturn'
export type Finish = 'ivory' | 'cobalt' | 'vermilion' | 'graphite'
export type Payload = 'standard' | 'spectrometer' | 'relay'
export interface Outfit {
  readonly finish: Finish
  readonly payload: Payload
}
export interface PortCall {
  readonly bodyId: PortId
  readonly first: number
  readonly last: number
  readonly count: number
}
export interface ShipLog {
  readonly outfit: Outfit
  /** Epoch and port of the current capture, or null in free flight. */
  readonly berth: { readonly bodyId: PortId; readonly time: number } | null
  /** At most one row per station, in order of first visit. */
  readonly calls: readonly PortCall[]
}

/** Port axes in the primary's inertial frame. Origin is the collar lip.
 * Right cross up points out along the approach corridor. */
export interface PortPose extends State {
  right: Vec3
  up: Vec3
  out: Vec3
  /** Local to inertial orientation, ship nose -Z into the collar. */
  attitude: Quaternion
  /** Angular velocity in primary inertial axes, rad/s. */
  spin: Vec3
}
export interface Port {
  readonly bodyId: PortId
  readonly name: string
  readonly world: string
  readonly radius: number
  readonly period: number
  readonly mu: number
  /** Fill a caller-owned pose. Never read ship state or mutate the epoch. */
  sample(time: number, pose: PortPose): void
}
export type MakePort = (system: StarSystem, bodyId: string) => Port | null

/** Positive gap is clear of the lip. Right, up are ship offsets from the
 * centre line. */
export interface DockReading {
  range: number
  /** Inertial range derivative in m/s, positive when moving apart. */
  rangeRate: number
  gap: number
  right: number
  up: number
  /** Rate of decrease of the axial gap in the rotating port frame, m/s. */
  closing: number
  across: number
  vertical: number
  drift: number
  offset: number
  /** Degrees between the ship's forward and the approach direction. */
  angle: number
  /** Degrees per second relative to the port frame. */
  spin: number
  aligned: boolean
  ready: boolean
  warning: string
}
export type DockMode = 'manual' | 'brake' | 'approach' | 'retreat' | 'clear'
export interface DockInput {
  /** [-1,1] port-relative translation demand. Positive inwards, right, up. */
  readonly forward: number
  readonly right: number
  readonly up: number
}
export interface DockPilot extends Subsystem {
  /** Borrow the next controls and an optional target for the normal pilot.
   * Fuel, torque and acceleration remain owned by the standard propulsion model. */
  plan(
    ship: Borrowed<Ship>,
    port: Borrowed<PortPose>,
    reading: Readonly<DockReading>,
    mode: DockMode,
    input: DockInput,
    align: boolean,
  ): {
    controls: Readonly<Controls>
    aim: Readonly<Vec3> | null
    /** Stopped outside the departure lane under Move clear guidance. */
    clear: boolean
    message: string
  }
  reset(): void
}

export interface Meeting extends State {
  /** Absolute TDB second of departure and arrival. */
  departure: number
  arrival: number
  /** Kilograms charged to the ship. A station tug powers both burns on a tow. */
  fuel: number
  /** Unassisted budget in m/s, including the approach, and kg supplied at staging. */
  tow?: { required: number; available: number; supply: number }
  /** Outbound tug from Stormwatch. Fuel is the explicit service charge. */
  highOrbit?: true
  deltaV: number
  periapsis: number
}
export type PlanMeeting = (
  system: StarSystem,
  port: Port,
  ship: Borrowed<Ship>,
  time: number,
  level: number,
  departure?: 'highOrbit',
) => { ok: true; trip: Meeting } | { ok: false; message: string }

/** Borrowed by the camera and renderer only while this station is in range. */
export interface StationView {
  readonly id: PortId
  readonly pose: Borrowed<PortPose>
  readonly range: number
  readonly selected: boolean
  readonly docked: boolean
  readonly ready: boolean
}
export interface PortDisplay {
  readonly port: Port | null
  readonly reading: Readonly<DockReading> | null
  readonly mode: DockMode
  readonly align: boolean
  readonly canPilot: boolean
  /** Local emergency jet fuel is available only with an empty tank. */
  readonly canSupply: boolean
  readonly canTransfer: boolean
  readonly canService: boolean
  /** A refusal or in-progress transition prevents leaving the collar. */
  readonly canDepart: boolean
  readonly berth: boolean
  readonly outfit: Outfit
  readonly calls: readonly PortCall[]
  readonly pace: number
  readonly fuel: number
  readonly quote: Readonly<Meeting> | null
  /** Fender contacts so far. Each one releases every held jet. */
  readonly rebounds?: number
  readonly message: string
}
export type PortCommand =
  | { type: 'pause' | 'flights' | 'missions' | 'close' }
  | { type: 'align' | 'pace' | 'capture' | 'depart' | 'service' }
  | { type: 'quote' | 'confirm' | 'confirmTow' | 'quoteHigh' | 'confirmHigh' | 'cancel' | 'supply' }
  | { type: 'mode'; mode: DockMode }
  | ({ type: 'move' } & DockInput)
  | { type: 'fit'; outfit: Outfit }
export interface PortPanel extends Subsystem {
  update(data: PortDisplay, visible: boolean, reportReady?: boolean): void
}
