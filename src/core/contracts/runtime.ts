import type { Body, Burn, Frame, GravitySource, Orbit, Quaternion, Star, State, Trajectory, Vec3 } from './world'

export interface Disposable { dispose(): void }
export type Stats = Readonly<Record<string, number | string | boolean>>

export interface Loop {
  start(): void
  stop(): void
  /** Inject absolute monotonic milliseconds. */
  tick(nowMs: number): void
}

export interface LoopCallbacks {
  step(fixedSeconds: number): void
  render(alpha: number, realSeconds: number): void
}

export type Mode = 'sol' | 'unknown' | 'sandbox'
export type Hold = 'manual' | 'damp' | 'prograde' | 'retrograde' | 'target' | 'pilot'
export type View = 'chase' | 'cockpit' | 'photo'
export type Panel = 'flight' | 'orbit' | 'system' | 'galaxy' | 'codex' | 'upgrades' | 'settings' | 'menu'
export type Upgrade = 'engine' | 'scanner' | 'shield' | 'jump'

export interface Settings {
  preset: 'low' | 'medium' | 'high' | 'ultra'
  scale: number
  fov: number
  reducedMotion: boolean
  palette: 'standard' | 'colorblind'
  subtitles: boolean
  volume: number
  bindings: Record<string, string>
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

export interface Pilot {
  /** Update attitude, propellant and engine acceleration for one approved step. */
  command(ship: Ship, controls: Readonly<Controls>, targetDirection: Readonly<Vec3>,
    seconds: number, acceleration: Vec3): void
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
  readonly cooldown: number
}

export type Action =
  | { type: 'panel'; panel: Panel }
  | { type: 'view'; view: View }
  | { type: 'hold'; hold: Hold }
  | { type: 'target'; id: string }
  | { type: 'warp'; factor: number }
  | { type: 'burn'; node: Burn | null }
  | { type: 'settings'; patch: Partial<Settings> }
  | { type: 'control'; axis: keyof Controls; value: number }
  | { type: 'new'; mode: Mode; seed: number }
  | { type: 'rename'; id: string; name: string }
  | { type: 'upgrade'; item: Upgrade }
  | { type: 'jump'; star: Star }
  | { type: 'pause' | 'scan' | 'save' | 'load' | 'collect' | 'capture' | 'debug' | 'execute' }

export type Dispatch = (action: Action) => void

/** Borrowed, reused snapshots. Consumers never mutate them or retain across ticks. */
export interface Flight {
  readonly time: number
  readonly warp: number
  readonly paused: boolean
  readonly rails: boolean
  readonly ship: Readonly<Ship>
  readonly controls: Readonly<Controls>
  readonly primary: GravitySource
  readonly sources: readonly GravitySource[]
  readonly target: GravitySource
  readonly orbit: Readonly<Orbit>
  readonly altitude: number
  readonly density: number
  readonly node: Readonly<Burn> | null
  readonly trajectory: Trajectory | null
}

export interface Session {
  readonly flight: Flight
  readonly view: View
  readonly panel: Panel
  readonly settings: Readonly<Settings>
  readonly journal: Journal
  readonly scanProgress: number
  readonly message: string
  readonly debug: Readonly<Record<string, Stats>> | null
}

export interface Hud extends Disposable {
  update(session: Session): void
}

export interface CockpitAudio extends Disposable {
  unlock(): Promise<void>
  update(session: Session, realSeconds: number): void
  cue(event: 'scan' | 'jump' | 'select' | 'alert' | 'discovery'): void
}

export interface CameraPose {
  frame: Frame
  position: Vec3
  attitude: Quaternion
  fov: number
}

/** W2 supplies the concrete graphics node type to the W5 factory. */
export interface WorldVisual<Node> extends Disposable {
  readonly root: Node
  update(cameraLocal: Readonly<Vec3>, sunDirection: Readonly<Vec3>, time: number): void
}

export type WorldFactory<Node> = (body: Body, settings: Readonly<Settings>) => WorldVisual<Node>

export interface Renderer extends Disposable {
  readonly backend: 'webgpu' | 'webgl2'
  resize(width: number, height: number, pixelRatio: number): void
  draw(session: Session, camera: CameraPose, realSeconds: number): void
  stats(): Stats
}

export interface Input extends Disposable {
  read(out: Controls): void
  rebind(bindings: Readonly<Record<string, string>>): void
}

export interface Job {
  readonly id: number
  readonly seed: number
  readonly domain: 'terrain' | 'stars'
  readonly key: string
  readonly params: Float64Array
  readonly shared?: SharedArrayBuffer
}

export interface JobPool extends Disposable {
  submit(job: Job, signal?: AbortSignal): Promise<Float64Array>
  stats(): Stats
}

export interface Save {
  readonly version: 1
  readonly time: number
  readonly system: Star
  readonly ship: Ship
  readonly journal: Journal
  readonly targetId: string
  readonly node: Burn | null
}

export interface Progression {
  readonly journal: Journal
  readonly scanProgress: number
  advance(flight: Flight, realSeconds: number): void
  /** Validated progression actions. Return feedback for the UI. */
  act(action: Action, flight: Flight): string
  save(snapshot: Save): Promise<void>
  load(): Promise<Save | null>
}
