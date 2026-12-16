import type { State, Vec3 } from '../core/contracts'
import { createBinarySampler, type proposeBinary } from '../universe/companions'
import { propagate } from './conics'
import { empty, length } from './integration'

type Pair = ReturnType<typeof proposeBinary>

function shift(out: Vec3, origin: Vec3, rate: Vec3, h: number) {
  out.x = origin.x + h * rate.x
  out.y = origin.y + h * rate.y
  out.z = origin.z + h * rate.z
}

function stage(out: State, origin: State, rate: State, h: number) {
  shift(out.position, origin.position, rate.position, h)
  shift(out.velocity, origin.velocity, rate.velocity, h)
}

function integrate(out: Vec3, a: Vec3, b: Vec3, c: Vec3, d: Vec3, h: number) {
  out.x = h * (a.x + 2 * (b.x + c.x) + d.x)
  out.y = h * (a.y + 2 * (b.y + c.y) + d.y)
  out.z = h * (a.z + 2 * (b.z + c.z) + d.z)
}

// Estimate error on increments, before adding the potentially large
// barycentric position of a ship close to one component.
function correct(out: Vec3, start: Vec3, full: Vec3, first: Vec3, last: Vec3) {
  const x = first.x + last.x
  const y = first.y + last.y
  const z = first.z + last.z
  const dx = (x - full.x) / 15
  const dy = (y - full.y) / 15
  const dz = (z - full.z) / 15
  out.x = start.x + (x + dx)
  out.y = start.y + (y + dy)
  out.z = start.z + (z + dz)
  return Math.sqrt(dx * dx + dy * dy + dz * dz)
}

// In the inertial barycentric frame there are just two direct terms.
// Return ∂Φ/∂t at fixed ship position for the specific work integral.
function add(p: Vec3, star: State, mu: number, force: Vec3) {
  const x = star.position.x - p.x
  const y = star.position.y - p.y
  const z = star.position.z - p.z
  const r = Math.sqrt(x * x + y * y + z * z)
  const k = mu / (r * r * r)
  force.x += k * x
  force.y += k * y
  force.z += k * z
  const v = star.velocity
  return k * (x * v.x + y * v.y + z * v.z)
}

export function createBinaryIntegrator(pair: Pair) {
  const stars = createBinarySampler(pair, propagate)
  const a = empty(),
    b = empty(),
    c = empty(),
    d = empty()
  const scratch = empty(),
    middle = empty()
  const full = empty(),
    first = empty(),
    last = empty()
  const trial = { state: empty(), work: 0, error: 0 }

  function derivative(state: State, t: number, out: State) {
    stars.sample(t)
    const v = state.velocity
    out.position.x = v.x
    out.position.y = v.y
    out.position.z = v.z
    const force = out.velocity
    force.x = force.y = force.z = 0
    return (
      add(state.position, stars.primary, pair.primary.mu, force) +
      add(state.position, stars.secondary, pair.secondary.mu, force)
    )
  }

  function step(state: State, time: number, h: number, delta: State) {
    const wa = derivative(state, time, a)
    stage(scratch, state, a, h / 2)
    const wb = derivative(scratch, time + h / 2, b)
    stage(scratch, state, b, h / 2)
    const wc = derivative(scratch, time + h / 2, c)
    stage(scratch, state, c, h)
    const wd = derivative(scratch, time + h, d)
    integrate(delta.position, a.position, b.position, c.position, d.position, h / 6)
    integrate(delta.velocity, a.velocity, b.velocity, c.velocity, d.velocity, h / 6)
    return (h / 6) * (wa + 2 * (wb + wc) + wd)
  }

  // Each attempt is independent. Rejected and swept intervals publish nothing.
  return function attempt(start: State, time: number, h: number, distance: number, speed: number) {
    const coarse = step(start, time, h, full)
    const left = step(start, time, h / 2, first)
    stage(middle, start, first, 1)
    const fine = left + step(middle, time + h / 2, h / 2, last)
    trial.work = fine + (fine - coarse) / 15
    const p = correct(
      trial.state.position,
      start.position,
      full.position,
      first.position,
      last.position,
    )
    const v = correct(
      trial.state.velocity,
      start.velocity,
      full.velocity,
      first.velocity,
      last.velocity,
    )
    trial.error = Math.max(p / (1e-5 + distance * 1e-13), v / (1e-10 + speed * 1e-13))
    if (
      !Number.isFinite(
        trial.error +
          Math.abs(trial.work) +
          length(trial.state.position) +
          length(trial.state.velocity),
      )
    )
      throw new RangeError('Nonfinite binary trial')
    return trial
  }
}
