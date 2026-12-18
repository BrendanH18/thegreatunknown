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
  let { position: p, velocity: v } = kepler(start, mu, ignition - epoch)
  const turn = duration * Math.sqrt(mu / norm(p) ** 3)
  const steps = Math.min(512, Math.max(8, Math.ceil(turn / 0.02)))
  const h = duration / steps
  const pull = (at: Vec3, seconds: number) =>
    add(times(axis, thrust / (mass - flow * seconds)), at, -mu / norm(at) ** 3)
  let lowest = norm(p)
  let climb = inner(p, v) / lowest
  for (let i = 0; i < steps; i++) {
    const t = i * h
    const a1 = pull(p, t)
    const v2 = add(v, a1, h / 2)
    const a2 = pull(add(p, v, h / 2), t + h / 2)
    const v3 = add(v, a2, h / 2)
    const a3 = pull(add(p, v2, h / 2), t + h / 2)
    const v4 = add(v, a3, h)
    const a4 = pull(add(p, v3, h), t + h)
    p = add(p, add(add(v, v4), add(v2, v3), 2), h / 6)
    v = add(v, add(add(a1, a4), add(a2, a3), 2), h / 6)
    const radius = norm(p)
    const after = inner(p, v) / radius
    // It may turn within a step. The climb rate is close to linear over one.
    if (climb < 0 && after > 0)
      lowest = Math.min(lowest, radius - (0.5 * h * after * after) / (after - climb))
    lowest = Math.min(lowest, radius)
    climb = after
  }
  return {
    state: { position: p, velocity: v },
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
