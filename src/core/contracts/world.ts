/** SI units, radians, seconds since J2000 TDB. Coordinates are right handed. */
export interface Vec3 {
  x: number
  y: number
  z: number
}

export interface Quaternion extends Vec3 {
  w: number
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
  | 'star' | 'rocky' | 'ice' | 'ocean' | 'desert' | 'volcanic' | 'lava'
  | 'gas' | 'white-dwarf' | 'neutron-star' | 'black-hole'

export interface Atmosphere {
  readonly density: number
  readonly scaleHeight: number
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
  readonly tilt: number
  readonly spinPeriod: number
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

export interface StarSystem {
  readonly star: Star
  readonly bodies: readonly Body[]
}

export interface Random {
  uint32(): number
  /** Uniform in [0, 1). */
  next(): number
  /** Derived from original seed and key, independent of consumption order. */
  fork(key: string): Random
}

export interface Universe {
  readonly sol: StarSystem
  cell(x: number, y: number, z: number): Promise<readonly Star[]>
  system(star: Star): StarSystem
  dispose(): void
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

export interface GravitySource {
  readonly body: Body
  readonly frame: Frame
  readonly soi: number
}

export interface Dynamics {
  /** Stamp ephemerides in-place at absolute simulated time. */
  readonly sources: readonly GravitySource[]
  sample(time: number): void
  /** Advance ship relative to dominant body, storing actual elapsed time and frame. */
  advance(state: State, frameId: string, thrustAcceleration: Readonly<Vec3>,
    time: number, requestedSeconds: number, allowRails: boolean, result: StepResult): void
  predict(state: State, frameId: string, time: number, targetId: string, node: Burn | null): Trajectory
}

export interface StepResult {
  seconds: number
  frameId: string
  rails: boolean
  reason: 'normal' | 'approach' | 'thrust' | 'atmosphere' | 'surface'
}
