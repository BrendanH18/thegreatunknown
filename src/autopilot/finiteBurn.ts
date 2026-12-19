import type { Borrowed, State, Vec3 } from '../core/contracts'
import { kepler } from '../physics/kepler'
import { add, inner, norm, times, vec } from '../physics/vectors'
import type { Engine } from './legs'

export interface BurnEnd {
  readonly state: State
  /** Absolute time of cutoff. */
  readonly time: number
  readonly mass: number
  /** Least distance from the centre between ignition and cutoff. */
  readonly lowest: number
}

/** Fly a fixed-direction, full-thrust burn centred on `time` around a point
 * mass, from a coasting state at `epoch`. Matches the flight's burn guidance. */
export function flyBurn(
  start: Borrowed<State>,
  epoch: number,
  mu: number,
  time: number,
  deltaV: Readonly<Vec3>,
  engine: Engine,
): BurnEnd {
  const size = norm(deltaV)
  if (!(size > 0)) {
    const state = kepler(start, mu, time - epoch)
    return { state, time, mass: engine.mass, lowest: norm(state.position) }
  }
  const { mass, exhaust, thrust } = engine
  const x = size / exhaust
  const fraction = -Math.expm1(-x)
  const scale = (mass * exhaust) / thrust
  const centroid = x < 1e-3 ? x / 2 - (x * x) / 6 : 1 - fraction / x
  const ignition = time - scale * centroid
  const duration = scale * fraction
  const axis = times(deltaV, 1 / size)
  const flow = thrust / exhaust
  const state = kepler(start, mu, ignition - epoch)
  let { x: px, y: py, z: pz } = state.position
  let { x: vx, y: vy, z: vz } = state.velocity
  let radius = norm(state.position)
  const turn = duration * Math.sqrt(mu / radius ** 3)
  const steps = Math.min(512, Math.max(8, Math.ceil(turn / 0.02)))
  const h = duration / steps
  const half = h / 2
  const sixth = h / 6
  const gravity = (x: number, y: number, z: number) => -mu / Math.sqrt(x * x + y * y + z * z) ** 3
  let lowest = radius
  let climb = inner(state.position, state.velocity) / radius
  // A departure search flies thousands of trial burns. Keep RK4's stages
  // scalar and preserve the order of the vector sums, including the two
  // different positions at the midpoint and the shared thrust there.
  for (let i = 0; i < steps; i++) {
    const t = i * h
    const startPush = thrust / (mass - flow * t)
    const g1 = -mu / radius ** 3
    const ax = axis.x * startPush + g1 * px
    const ay = axis.y * startPush + g1 * py
    const az = axis.z * startPush + g1 * pz

    const midPush = thrust / (mass - flow * (t + half))
    const x2 = px + half * vx
    const y2 = py + half * vy
    const z2 = pz + half * vz
    const g2 = gravity(x2, y2, z2)
    const bx = axis.x * midPush + g2 * x2
    const by = axis.y * midPush + g2 * y2
    const bz = axis.z * midPush + g2 * z2

    const vx2 = vx + half * ax
    const vy2 = vy + half * ay
    const vz2 = vz + half * az
    const x3 = px + half * vx2
    const y3 = py + half * vy2
    const z3 = pz + half * vz2
    const g3 = gravity(x3, y3, z3)
    const cx = axis.x * midPush + g3 * x3
    const cy = axis.y * midPush + g3 * y3
    const cz = axis.z * midPush + g3 * z3

    const endPush = thrust / (mass - flow * (t + h))
    const vx3 = vx + half * bx
    const vy3 = vy + half * by
    const vz3 = vz + half * bz
    const x4 = px + h * vx3
    const y4 = py + h * vy3
    const z4 = pz + h * vz3
    const g4 = gravity(x4, y4, z4)
    const dx = axis.x * endPush + g4 * x4
    const dy = axis.y * endPush + g4 * y4
    const dz = axis.z * endPush + g4 * z4

    px += sixth * (vx + (vx + h * cx) + 2 * (vx2 + vx3))
    py += sixth * (vy + (vy + h * cy) + 2 * (vy2 + vy3))
    pz += sixth * (vz + (vz + h * cz) + 2 * (vz2 + vz3))
    vx += sixth * (ax + dx + 2 * (bx + cx))
    vy += sixth * (ay + dy + 2 * (by + cy))
    vz += sixth * (az + dz + 2 * (bz + cz))
    radius = Math.sqrt(px * px + py * py + pz * pz)
    const after = (px * vx + py * vy + pz * vz) / radius
    // It may turn within a step. The climb rate is close to linear over one.
    if (climb < 0 && after > 0)
      lowest = Math.min(lowest, radius - (0.5 * h * after * after) / (after - climb))
    lowest = Math.min(lowest, radius)
    climb = after
  }
  return {
    state: { position: vec(px, py, pz), velocity: vec(vx, vy, vz) },
    time: ignition + duration,
    mass: mass * (1 - fraction),
    lowest,
  }
}

type Residual = (deltaV: Vec3) => readonly [number, number, number]

/** Newton solve for the delta-v whose burn makes three residuals vanish. Give
 * residuals in m/s or any similar scale. Null when it does not converge. */
export function shapeBurn(guess: Readonly<Vec3>, residual: Residual, tolerance = 1e-3) {
  const run = shaping(guess, residual, tolerance)
  let step = run.next()
  while (!step.done) step = run.next()
  return step.value
}

/** The same solve for a program, yielding between rounds of seven burns. */
export function* shaping(
  guess: Readonly<Vec3>,
  residual: Residual,
  tolerance = 1e-3,
): Generator<void, Vec3 | null, void> {
  let x = vec(guess.x, guess.y, guess.z)
  let best = Infinity
  for (let round = 0; round < 12; round++) {
    const f = residual(x)
    const error = Math.hypot(...f)
    if (!Number.isFinite(error)) return null
    if (error <= tolerance) return x
    if (error > 4 * best) return null
    best = Math.min(best, error)
    const step = Math.max(1e-3, 1e-6 * norm(x))
    const columns = [vec(step), vec(0, step), vec(0, 0, step)].map((d) => {
      const up = residual(add(x, d))
      const down = residual(add(x, d, -1))
      return vec(
        (up[0] - down[0]) / (2 * step),
        (up[1] - down[1]) / (2 * step),
        (up[2] - down[2]) / (2 * step),
      )
    })
    const [a, b, c] = columns as [Vec3, Vec3, Vec3]
    const bc = vec(b.y * c.z - b.z * c.y, b.z * c.x - b.x * c.z, b.x * c.y - b.y * c.x)
    const ca = vec(c.y * a.z - c.z * a.y, c.z * a.x - c.x * a.z, c.x * a.y - c.y * a.x)
    const ab = vec(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x)
    const volume = inner(a, bc)
    if (!(Math.abs(volume) > 0)) return null
    const goal = vec(f[0], f[1], f[2])
    const move = vec(
      -inner(goal, bc) / volume,
      -inner(goal, ca) / volume,
      -inner(goal, ab) / volume,
    )
    // Trust region. A poor first guess must not leave the useful branch.
    const limit = 0.3 * Math.max(norm(x), 50)
    const length = norm(move)
    x = add(x, move, length > limit ? limit / length : 1)
    yield
  }
  return null
}
