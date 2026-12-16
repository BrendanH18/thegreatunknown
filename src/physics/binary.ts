import type { Borrowed, State, Vec3 } from '../core/contracts'
import { createBinarySampler, type proposeBinary } from '../universe/companions'
import { G } from '../universe/planetary'
import { createBinaryIntegrator } from './binaryIntegration'
import { propagate } from './conics'
import { dot, empty, length } from './integration'

type Pair = ReturnType<typeof proposeBinary>
type Host = keyof Pair['zones']
const budget = 4096

function validate(pair: Pair) {
  const { primary, secondary, orbit, combinedMu } = pair
  const q = orbit.periapsis,
    e = orbit.eccentricity
  const axis = q / (1 - e)
  const period = 2 * Math.PI * Math.sqrt(axis ** 3 / combinedMu)
  if (
    pair.origin !== 'synthetic' ||
    pair.id !== primary.id + '/binary' ||
    secondary.id !== pair.id + '/b' ||
    !(primary.mass >= secondary.mass && secondary.mass > 0) ||
    !(primary.radius > 0 && secondary.radius > 0 && q > primary.radius + secondary.radius) ||
    !(e >= 0 && e <= 0.7) ||
    primary.mu !== G * primary.mass ||
    secondary.mu !== G * secondary.mass ||
    primary.mu + secondary.mu !== combinedMu ||
    !(period > 0 && Math.abs(pair.period - period) <= 4 * Number.EPSILON * period) ||
    !Number.isFinite(period + length(pair.anchor) + combinedMu)
  )
    throw new RangeError('Invalid C703 binary')
  return axis
}

function relative(out: Vec3, a: Borrowed<Vec3>, b: Vec3) {
  out.x = a.x - b.x
  out.y = a.y - b.y
  out.z = a.z - b.z
}

function copy(out: State, input: Borrowed<State>) {
  out.position.x = input.position.x
  out.position.y = input.position.y
  out.position.z = input.position.z
  out.velocity.x = input.velocity.x
  out.velocity.y = input.velocity.y
  out.velocity.z = input.velocity.z
}

/** Circular, coplanar, prograde osculating start inside a C703 open zone.
 * Phase is measured from the binary periapsis axis, in radians. */
export function binaryStart(pair: Pair, host: Host, radius: number, phase: number, time: number) {
  validate(pair)
  const zone = pair.zones[host]
  if (!zone || !(radius > zone.inner && radius < zone.outer) || !Number.isFinite(time + phase))
    throw new RangeError('Outside binary starting aperture')
  const state = empty()
  const mu = host === 'both' ? pair.combinedMu : pair[host].mu
  propagate(
    { ...pair.orbit, periapsis: radius, eccentricity: 0, meanAnomaly: phase, epoch: time },
    mu,
    time,
    state,
  )
  if (host !== 'both') {
    const stars = createBinarySampler(pair, propagate)
    stars.sample(time)
    for (const key of ['position', 'velocity'] as const) {
      const v = stars[host][key]
      state[key].x += v.x
      state[key].y += v.y
      state[key].z += v.z
    }
  }
  return state
}

function sphere(star: Pair['primary']) {
  return { star, start: empty(), chord: empty().position, distance: 0, speed: 0 }
}
type Sphere = ReturnType<typeof sphere>

function measure(g: Sphere, ship: State, centre: State) {
  relative(g.start.position, ship.position, centre.position)
  relative(g.start.velocity, ship.velocity, centre.velocity)
  g.distance = length(g.start.position)
  g.speed = length(g.start.velocity)
}

// While all distances stay above half their initial values, the ship's
// acceleration is bounded by 4 times the sum of the starting magnitudes.
// With the stellar acceleration included, relative displacement is at
// most d/4 + d/32, closing the bound by continuity.
function limit(g: Sphere, acceleration: number) {
  return (0.25 * g.distance) / Math.max(g.speed, Math.sqrt(acceleration * g.distance))
}

// Test the entire chord of relative motion. Its maximum deviation from
// the exact arc is A h²/8 for a bound A on relative acceleration. Include
// a numerical margin and subdivide ambiguous chords in chronological order.
function possible(g: Sphere, end: State, centre: State, margin: number) {
  const p = g.start.position,
    v = g.chord
  relative(v, end.position, centre.position)
  relative(v, v, p)
  const square = dot(v, v)
  const u = square === 0 ? 0 : Math.max(0, Math.min(1, -dot(p, v) / square))
  return Math.hypot(p.x + u * v.x, p.y + u * v.y, p.z + u * v.z) <= g.star.radius + margin
}

/** Private C1404. One massless ship, SI J2000, parallel inertial axes.
 * Only the two moving stars gravitate. The anchor never enters arithmetic.
 * Returned views are borrowed until the next successful advance or disposal. */
export function createBinaryFlight(input: Pair, initial: Borrowed<State>, epoch: number) {
  const pair = structuredClone(input)
  const axis = validate(pair)
  const q = pair.orbit.periapsis
  const peakSpeed = Math.sqrt((pair.combinedMu * (1 + pair.orbit.eccentricity)) / q)
  const phaseLimit = (0.06 * q) / peakSpeed
  const maxSeconds = pair.period / 4
  const stars = createBinarySampler(pair, propagate)
  const attempt = createBinaryIntegrator(pair)
  const a = sphere(pair.primary),
    b = sphere(pair.secondary)
  const ship = empty()
  const view = {
    time: epoch,
    seconds: 0,
    contact: null as string | null,
    work: 0,
    ship: empty(),
    primary: empty(),
    secondary: empty(),
    fromPrimary: empty(),
    fromSecondary: empty(),
  }
  let disposed = false,
    steps = 0,
    retries = 0,
    splits = 0,
    tolerance = 0
  let carry = 0
  if (
    !Number.isFinite(epoch) ||
    !Number.isFinite(length(initial.position) + length(initial.velocity))
  )
    throw new RangeError('Invalid binary initial state')
  copy(ship, initial)

  function sample(time: number) {
    stars.sample(time)
    measure(a, ship, stars.primary)
    measure(b, ship, stars.secondary)
  }

  function publish(time: number, seconds: number, work: number, contact: string | null) {
    sample(time)
    copy(view.ship, ship)
    copy(view.primary, stars.primary)
    copy(view.secondary, stars.secondary)
    copy(view.fromPrimary, a.start)
    copy(view.fromSecondary, b.start)
    view.time = time
    view.seconds = seconds
    view.work = work
    view.contact = contact
  }
  publish(epoch, 0, 0, null)
  if (!(a.distance > a.star.radius && b.distance > b.star.radius))
    throw new RangeError('Initial state touches a stellar surface')

  function read(): Borrowed<typeof view> {
    if (disposed) throw new RangeError('Disposed binary flight')
    return view
  }

  function advance(seconds: number) {
    const start = view.time
    if (
      disposed ||
      view.contact ||
      !Number.isFinite(seconds) ||
      !(seconds > 0 && seconds <= maxSeconds) ||
      !(start + (seconds - carry) > start)
    )
      throw new RangeError('Invalid binary interval')
    copy(ship, view.ship)
    steps = retries = splits = 0
    let elapsed = 0,
      suggested = phaseLimit,
      work = 0
    let contact: string | null = null
    while (elapsed < seconds) {
      if (steps + retries + splits >= budget) throw new RangeError('Binary trial budget exhausted')
      const time = start + elapsed
      sample(time)
      const acceleration =
        4 * (a.star.mu / a.distance ** 2 + b.star.mu / b.distance ** 2) + pair.combinedMu / q ** 2
      const h = Math.min(
        seconds - elapsed,
        suggested,
        phaseLimit,
        limit(a, acceleration),
        limit(b, acceleration),
      )
      if (!(elapsed + h > elapsed)) throw new RangeError('Unresolved binary step')
      const nearest = a.distance < b.distance ? a : b
      const speed = Math.max(nearest.speed, Math.sqrt(nearest.star.mu / nearest.distance))
      const trial = attempt(ship, time, h, nearest.distance, speed)
      suggested = h * Math.min(3, 0.9 / trial.error ** 0.2)
      if (trial.error > 1) {
        retries++
        continue
      }
      stars.sample(start + (elapsed + h))
      tolerance =
        0.01 +
        32 *
          Number.EPSILON *
          (2 * axis +
            length(ship.position) +
            (Math.abs(time) + h) * (peakSpeed + length(ship.velocity)))
      if (!(tolerance < 1e-6 * Math.min(a.star.radius, b.star.radius)))
        throw new RangeError('Insufficient binary clock or position precision')
      const margin = (acceleration * h * h) / 8 + tolerance
      const nearA = possible(a, trial.state, stars.primary, margin)
      const nearB = possible(b, trial.state, stars.secondary, margin)
      if (nearA || nearB) {
        const near = nearA ? a : b
        // Approach the outside of the margin to within 1/32 of its width.
        // A near-tangency inside this skin is deliberately terminal.
        if (!(nearA && nearB) && near.distance - near.star.radius <= tolerance * (1 + 1 / 32)) {
          contact = near.star.id
          break
        }
        splits++
        suggested = h / 2
        continue
      }
      copy(ship, trial.state)
      work += trial.work
      elapsed = h === seconds - elapsed ? seconds : elapsed + h
      steps++
    }
    const corrected = elapsed - carry
    const time = elapsed === 0 ? start : start + corrected
    publish(time, elapsed, work, contact)
    carry = time - start - corrected
    return read()
  }
  return {
    read,
    advance,
    maxSeconds,
    stats: () => ({ steps, retries, splits, tolerance, disposed, budget }),
    dispose() {
      disposed = true
    },
  }
}
