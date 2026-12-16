/** SI units, radians, seconds since J2000 TDB. Coordinates are right handed. */
export interface Vec3 {
  x: number
  y: number
  z: number
  w?: never
}

export interface Quaternion {
  x: number
  y: number
  z: number
  w: number
}

export type Borrowed<T> = { readonly [K in keyof T]: Borrowed<T[K]> }
export type Stats = Readonly<Record<string, number | string | boolean>>

export interface Subsystem {
  stats(): Stats
  dispose(): void
}

export interface State {
  position: Vec3
  velocity: Vec3
}

/** Parent-relative translation in parallel inertial axes. Root has parent = null. */
export interface Frame extends State {
  readonly id: string
  readonly parent: Frame | null
}

export interface Elements {
  /** Closest radius q > 0. Well defined even when e = 1. */
  readonly periapsis: number
  readonly eccentricity: number
  readonly inclination: number
  readonly ascendingNode: number
  readonly argumentOfPeriapsis: number
  /** Mean anomaly at epoch, or Barker's D + D³/3 for e = 1. */
  readonly meanAnomaly: number
  readonly epoch: number
}

export type BodyKind =
  | 'star'
  | 'rocky'
  | 'ice'
  | 'ocean'
  | 'desert'
  | 'volcanic'
  | 'lava'
  | 'gas'
  | 'white-dwarf'
  | 'neutron-star'
  | 'black-hole'

export interface Atmosphere {
  readonly density: number
  readonly scaleHeight: number
  readonly top: number
  readonly pressure: number
  readonly composition: string
}

export interface Body {
  readonly id: string
  readonly name: string
  readonly parentId: string | null
  readonly kind: BodyKind
  readonly radius: number
  readonly mass: number
  readonly mu: number
  readonly orbit: Elements | null
  /** Unit pole in the northern ecliptic hemisphere. Signed radians per second. */
  readonly pole: Readonly<Vec3>
  readonly spinRate: number
  readonly primeMeridian: number
  readonly temperature: number
  readonly composition: string
  readonly color: number
  readonly atmosphere?: Atmosphere
  readonly rings?: readonly [innerRadius: number, outerRadius: number]
  readonly features?: readonly string[]
}

export interface Star {
  readonly id: string
  readonly name: string
  readonly position: Readonly<Vec3>
  readonly spectralClass: string
  readonly absoluteMagnitude: number
  readonly temperature: number
  readonly mass: number
}

/** Annulus limits in metres. Individual particles are massless visual tracers. */
export interface Belt {
  readonly parentId: string
  readonly inner: number
  readonly outer: number
  /** Radians relative to the parent system's ecliptic plane. */
  readonly inclinationRms: number
}

export interface StarSystem {
  readonly star: Star
  readonly companions: readonly Star[]
  readonly bodies: readonly Body[]
  readonly belt?: Belt
}

export interface Random {
  uint32(): number
  /** Uniform in [0, 1). */
  next(): number
  /** Derived from original seed and key, independent of consumption order. */
  fork(key: string): Random
}

export interface Universe extends Subsystem {
  readonly sol: StarSystem
  cell(x: number, y: number, z: number): Promise<readonly Star[]>
  system(star: Star): StarSystem
}

export interface Surface {
  /** Height above mean radius at a body-fixed unit direction. */
  height(body: Body, direction: Readonly<Vec3>): number
}

export interface Orbit {
  /** Radii from centre. Null for unbound apoapsis and period. */
  periapsis: number
  apoapsis: number | null
  period: number | null
  eccentricity: number
  energy: number
}

export interface Burn {
  time: number
  prograde: number
  normal: number
  radial: number
}

export interface PathPoint extends State {
  time: number
  frameId: string
}

export interface Trajectory {
  readonly points: readonly PathPoint[]
  readonly closest: { time: number; distance: number } | null
}

/** A numerical step without the map's patched-conic approximation. */
export interface OrbitStepper extends Ephemeris, Subsystem {
  /** The integrator never stamps this independent presentation tree. */
  readonly presentation: Ephemeris
  /** Mutates position and velocity only. Accepted time and frame are in result. */
  advance(
    state: State,
    frameId: string,
    propulsion: Propulsion,
    time: number,
    requestedSeconds: number,
    allowRails: boolean,
    result: StepResult,
    /** Opt in to drag. Write the midpoint sample of the accepted interval only. */
    air?: AirReading,
  ): void
}

export interface AirReading {
  /** ID of the body supplying gas, or null in vacuum. */
  bodyId: string | null
  density: number
  speed: number
  pressurePa: number
  dynamicPa: number
  dissipationW: number
}

export interface GravitySource {
  readonly body: Body
  readonly frame: Frame
  readonly soi: number
}

export interface Ephemeris {
  readonly sources: readonly GravitySource[]
  /** Resolve stable identity in this tree. Throws RangeError for unknown IDs. */
  frame(id: string): Frame
  /** Stamp ephemerides in-place at absolute simulated time. */
  sample(time: number): void
}

/** Read-only trial force evaluator. May be sampled repeatedly or out of order. */
export interface Propulsion {
  readonly active: boolean
  /** Seconds to depletion. Zero only when inactive. Omit or use +Infinity for no cutoff. */
  readonly cutoffSeconds?: number
  /** Total trial mass in kg. Remains valid after a cutoff until commit. */
  massAt?(elapsed: number): number
  /** Write zero at or after depletion. The caller may sample either side. */
  accelerationAt(elapsed: number, out: Vec3): void
}

export interface Dynamics extends OrbitStepper {
  predict(
    state: State,
    frameId: string,
    time: number,
    targetId: string | null,
    nodes: readonly Burn[],
  ): Trajectory
}

export interface StepResult {
  seconds: number
  frameId: string
  /** True if this positive interval used analytic motion, even when an encounter ended it. */
  rails: boolean
  reason: 'normal' | 'approach' | 'thrust' | 'atmosphere' | 'surface'
}
