import type { AutopilotDisplay, AutopilotRequest } from './autopilot'
import type { Outfit, StationView } from './ports'
import type { PracticeApproach } from './landing'
import type { OrbitReading } from './missions'
import type { ExcursionDisplay } from './expedition'
import type { PlanningDisplay } from './planning'
import type {
  Body,
  Borrowed,
  Burn,
  Frame,
  GravitySource,
  Orbit,
  Propulsion,
  Quaternion,
  Random,
  Star,
  State,
  Stats,
  Subsystem,
  Trajectory,
  Vec3,
} from './world'

export interface Loop extends Subsystem {
  start(): void
  stop(): void
  /** Inject absolute monotonic milliseconds. */
  tick(nowMs: number): void
}

export interface LoopCallbacks {
  step(fixedSeconds: number): void
  render(alpha: number, realSeconds: number): void
  /** Optional instrument update if the display stalls. Shares render's elapsed time. */
  betweenFrames?(alpha: number, realSeconds: number): void
}

export type Mode = 'sol' | 'unknown' | 'sandbox'
/** Optional starting orbits for a new Sandbox flight. Omit for the original Earth dawn. */
export type SandboxOrbit = 'moon' | 'mars' | 'jupiter' | 'saturn'
export type Hold = 'manual' | 'damp' | 'prograde' | 'retrograde' | 'target' | 'pilot'
export type View = 'chase' | 'cockpit' | 'photo'
export type Panel =
  | 'flight'
  | 'orbit'
  | 'system'
  | 'galaxy'
  | 'codex'
  | 'upgrades'
  | 'settings'
  | 'account'
  | 'menu'
  | 'missions'
  | 'autopilot'
export type Upgrade = 'engine' | 'scanner' | 'shield' | 'jump'

export type Binding =
  | 'pitchUp'
  | 'pitchDown'
  | 'yawLeft'
  | 'yawRight'
  | 'rollLeft'
  | 'rollRight'
  | 'strafeLeft'
  | 'strafeRight'
  | 'liftUp'
  | 'liftDown'
  | 'forward'
  | 'backward'
  | 'thrust'
  | 'cut'
  | 'holdManual'
  | 'holdDamp'
  | 'holdPrograde'
  | 'holdRetrograde'
  | 'holdTarget'
  | 'scan'
  | 'orbit'
  | 'system'
  | 'galaxy'
  | 'view'
  | 'recenter'
  | 'settings'
  | 'pause'
  | 'debug'
  | 'slower'
  | 'faster'
  | 'execute'
  | 'collect'
  | 'capture'
  | 'autopilot'

/** Absent keys use the default layout. */
export type Bindings = Partial<Record<Binding, string>>

export interface Settings {
  preset: 'low' | 'medium' | 'high' | 'ultra'
  scale: number
  fov: number
  reducedMotion: boolean
  palette: 'standard' | 'colorblind'
  subtitles: boolean
  volume: number
  bindings: Bindings
}

/** Values normalized to [-1,1] except throttle in [0,1]. */
export interface Controls {
  throttle: number
  pitch: number
  yaw: number
  roll: number
  strafe: number
  lift: number
  surge: number
}

export interface Ship extends State {
  frameId: string
  attitude: Quaternion
  angularVelocity: Vec3
  hold: Hold
  dryMass: number
  fuel: number
  heat: number
  integrity: number
  deltaV: number
  landed: boolean
}

export interface Pilot extends Subsystem {
  /** Update only deltaV after a jump, upgrade, refuel or load. */
  refresh(ship: Ship, engineLevel: number): void
  /** Freeze demand and time to shared-pool exhaustion until commit or the next plan. */
  plan(
    ship: Borrowed<Ship>,
    controls: Readonly<Controls>,
    targetDirection: Readonly<Vec3>,
    engineLevel: number,
    node: Readonly<Burn> | null,
  ): Propulsion
  /** Change only attitude, angular velocity, fuel and delta-v after integration. */
  commit(ship: Ship, acceptedSeconds: number): void
}

export interface Discovery {
  readonly bodyId: string
  readonly time: number
  readonly name: string
  readonly first: boolean
}

export interface Journal {
  readonly mode: Mode
  readonly seed: number
  readonly discoveries: readonly Discovery[]
  readonly visited: readonly string[]
  readonly upgrades: Readonly<Record<Upgrade, number>>
  readonly data: number
  readonly resources: number
  readonly objective: string
  /** Remaining unpaused, real seconds before the next jump. */
  readonly cooldown: number
  /** Body IDs where this flight has already collected a sample. */
  readonly sampled: readonly string[]
}

export type Action =
  | { type: 'cycleView' | 'recenter' | 'slower' | 'faster' }
  | { type: 'frameTarget' }
  | { type: 'look'; yaw: number; pitch: number }
  | { type: 'panel'; panel: Panel }
  | { type: 'view'; view: View }
  | { type: 'hold'; hold: Hold }
  | { type: 'target'; id: string | null }
  | { type: 'warp'; factor: number }
  | { type: 'burn'; nodes: readonly Burn[] }
  | { type: 'abortBurn' }
  /** Estimate a program while its dialog is open. Null clears the draft. */
  | { type: 'quote'; request: AutopilotRequest | null }
  | { type: 'engage'; request: AutopilotRequest; target?: string }
  | { type: 'disengage' }
  | { type: 'settings'; patch: Partial<Settings> }
  | { type: 'control'; axis: keyof Controls; value: number }
  | { type: 'new'; mode: Mode; seed: number; orbit?: SandboxOrbit; approach?: PracticeApproach }
  | { type: 'resumeVoyage'; mode: Mode; checkpoint?: true }
  | { type: 'backupVoyage'; mode: Mode }
  | { type: 'prepareRecovery'; mode: Mode }
  | { type: 'recoverVoyage'; mode: Mode; fingerprint: string }
  | { type: 'listPreserved'; mode: Mode; after: string | null }
  | { type: 'exportPreserved'; mode: Mode; fingerprint: string }
  | { type: 'rename'; id: string; name: string }
  | { type: 'upgrade'; item: Upgrade; tradeIn?: 'engine' | 'shield' }
  | { type: 'jump'; star: Star }
  | { type: 'pause' | 'scan' | 'load' | 'collect' | 'capture' | 'debug' | 'execute' }

export type Dispatch = (action: Action) => void

/** Borrowed, reused snapshots. Consumers never mutate them or retain across ticks. */
export interface Flight {
  /** Earned from verified mission reports in the current flight. */
  readonly merit?: number
  /** Present on a live voyage. The station pose uses this snapshot's clock. */
  readonly station?: StationView | null
  readonly outfit?: Outfit
  /** Set only when the pilot is outside a landed spacecraft. */
  readonly excursion?: ExcursionDisplay | null
  readonly time: number
  readonly warp: number
  readonly paused: boolean
  readonly rails: boolean
  readonly ship: Borrowed<Ship>
  readonly controls: Readonly<Controls>
  readonly primary: Borrowed<GravitySource>
  readonly sources: Borrowed<readonly GravitySource[]>
  readonly target: Borrowed<GravitySource> | null
  readonly orbit: Readonly<Orbit>
  /** Metres above the mean radius, used for atmosphere sampling. */
  readonly altitude: number
  /** Signed body-fixed clearance inside the terrain envelope, in metres. */
  readonly clearance?: number | undefined
  readonly reliefBound?: number
  /** Ring spacing in metres while the night view is on over dark ground, otherwise zero. */
  readonly nightRings?: number
  readonly density: number
  readonly nodes: readonly Readonly<Burn>[]
  readonly trajectory: Borrowed<Trajectory> | null
}

/** Local survey durability, independent of cloud sync and later edits to the ship. */
export type SurveySave =
  | 'ready'
  | 'approach'
  | 'blocked'
  | 'blockedWithRewards'
  | 'landingWithRewards'
  | 'pending'
  | 'stale'
  | 'storage'
  | 'pilot'

/** An ordinary checkpoint delay, shared by the instruments and Saved flights. */
export type SaveWhen =
  | ''
  | 'Saves after this burn'
  | 'Saves after landing'
  | 'Saves in open space'
  | 'Dock or close to save'

export interface Session {
  /** The short phone's steering tray carries the side readings of the cockpit. */
  readonly trayInstruments?: boolean
  /** Installed only after the live flight takes ownership of its slot. */
  readonly surveySave?: (() => SurveySave) | undefined
  readonly saveWhen?: (() => SaveWhen) | undefined
  /** Compact in-flight instruction. Safety, pilot input and tutorial messages take precedence. */
  readonly assignment?: string
  /** Scan takes precedence over collecting dust while this target needs a fresh pass. */
  readonly reading?: boolean
  /** The first reading while Two bearings is waiting for a second one. */
  readonly firstBearing?: OrbitReading | null
  readonly flight: Flight
  readonly planner?: PlanningDisplay
  /** Absent in fixtures without a flight computer. */
  readonly autopilot?: AutopilotDisplay
  readonly view: View
  readonly panel: Panel
  readonly settings: Borrowed<Settings>
  readonly journal: Journal
  readonly scanProgress: number
  readonly message: string
  /** Thermal and landing status, including trim changes, yield to critical flight warnings. */
  readonly messageIsStatus?: boolean
  readonly debug: Readonly<Record<string, Stats>> | null
}

export interface Hud extends Subsystem {
  update(session: Session): void
}

export interface CockpitAudio extends Subsystem {
  unlock(): Promise<void>
  update(session: Session, realSeconds: number): void
  cue(event: 'scan' | 'jump' | 'select' | 'alert' | 'discovery'): void
}

export interface CameraPose {
  frame: Frame
  position: Vec3
  attitude: Quaternion
  fov: number
  /** Temporary photographic compensation in stops. Ordinary flight uses zero. */
  exposureEV?: number
  /** Leave the camera in place for a clear landscape photograph. */
  hideVehicle?: boolean
  /** A one-shot frame request retains its direction if the eye needs lifting. */
  keepDirection?: boolean
}

/** W2 supplies the concrete graphics node type to the W5 factory. */
export interface WorldVisual<Node> extends Subsystem {
  readonly root: Node
  update(cameraLocal: Readonly<Vec3>, sunDirection: Readonly<Vec3>, time: number): void
  /** Optional after update. Inward unit normals of the four camera side planes in body axes. */
  clip?(sides: readonly Readonly<Vec3>[]): void
}

export type WorldFactory<Node> = (body: Body, settings: Borrowed<Settings>) => WorldVisual<Node>
export type CreateWorldFactory<Node> = (jobs: JobPool, random: Random) => WorldFactory<Node>

export interface Renderer extends Subsystem {
  readonly backend: 'webgpu' | 'webgl2'
  readonly lost: Promise<string>
  resize(width: number, height: number, pixelRatio: number): void
  /** All positions and orientations refer to session.flight.time, the render timestamp. */
  draw(session: Session, camera: CameraPose, realSeconds: number): void
  /**
   * Initial hidden Earth only, between the first scene draw and the two
   * presentation draws. True or a promise consumes one capped upload
   * opportunity without presenting. A promise signals when asynchronous
   * validation has settled. False leaves the opportunity for a normal draw.
   * No outcome certifies readiness. Failures propagate to the owner.
   */
  pumpHiddenEarth?(): boolean | Promise<void>
}

export interface Input extends Subsystem {
  read(out: Controls): void
  rebind(bindings: Readonly<Bindings>): void
  /** Let go of a held key and trigger until each is pressed again. */
  cut?(): void
}

export interface Job {
  readonly id: number
  readonly seed: number
  readonly domain: 'terrain' | 'stars'
  readonly key: string
  readonly params: Float64Array
  readonly shared?: SharedArrayBuffer
}

export type JobHandler = (job: Job) => Float64Array
export type WorkerFactory = (domain: Job['domain']) => Worker
export interface JobPool extends Subsystem {
  submit(job: Job, signal?: AbortSignal): Promise<Float64Array>
}

export interface Save {
  readonly version: 1
  readonly generatorVersion: number
  readonly time: number
  readonly system: Star
  readonly ship: Ship
  readonly journal: Journal
  readonly targetId: string | null
  readonly nodes: readonly Burn[]
}

export interface SaveStore extends Subsystem {
  save(snapshot: Save): Promise<void>
  load(): Promise<Save | null>
}

export type Outcome =
  | { accepted: false; message: string }
  | { accepted: true; message: string; jump?: { fuelKg: number; cooldownSeconds: number } }

export interface Progression extends Subsystem {
  readonly journal: Journal
  readonly scanProgress: number
  /** Mission reading result from the latest advance. Cleared on the next advance. */
  readonly readingFeedback?: string | undefined
  advance(flight: Flight, realSeconds: number): void
  act(action: Action, flight: Flight): Outcome
}
