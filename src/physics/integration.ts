import { positionReader } from '../core/frames'
import type {
  AirReading,
  Ephemeris,
  GravitySource,
  Propulsion,
  State,
  Vec3,
} from '../core/contracts'
import { airSample, evaluateAir, publishAir } from './air'
import { switchFrame } from './ephemeris'
import { inner as dot, norm as length } from './vectors'

export { dot, length }

export function empty(): State {
  return { position: { x: 0, y: 0, z: 0 }, velocity: { x: 0, y: 0, z: 0 } }
}

export function distance(a: Vec3, b: Vec3) {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
}

function combine(out: Vec3, a: Vec3, f: number, b: Vec3, g: number) {
  out.x = f * a.x + g * b.x
  out.y = f * a.y + g * b.y
  out.z = f * a.z + g * b.z
}

// Universal anomaly in units of sqrt(r0). Time is in units of sqrt(r0³/GM).
// The encounter sweep limits both time and distance travelled to < 0.4
// in these units. Small Stumpff arguments include escape without a branch
// or subtraction of nearly equal cosines. Works for radial coasts too.
// The chart already computes this radius and circular speed for its
// step limit. Reuse those exact values when it supplies them.
export function coast(
  start: State,
  mu: number,
  h: number,
  out: State,
  r = length(start.position),
  speed = Math.sqrt(mu / r),
) {
  const { position: p, velocity: v } = start
  const dt = (h * speed) / r
  const alpha = 2 - dot(v, v) / (speed * speed)
  const radial = dot(p, v) / (r * speed)
  let x = dt
  for (let i = 0; i < 12; i++) {
    const z = -alpha * x * x
    let c = 1 / 2,
      s = 1 / 6
    let tc = c,
      ts = s
    // On short chart arcs the n=10 terms are below 2.24e-17 and
    // 2.04e-18, respectively. Each rounds away at these sums, as
    // do all the smaller terms that follow.
    const order = Math.abs(z) < 0.003 ? 8 : 18
    for (let n = 4; n <= order; n += 2) {
      tc *= z / (n * (n - 1))
      ts *= z / (n * (n + 1))
      c += tc
      s += ts
    }
    const u2 = x * x * c
    const u3 = x * x * x * s
    const u1 = x - alpha * u3
    const ratio = 1 + radial * u1 + (1 - alpha) * u2
    const delta = (x - dt + radial * u2 + (1 - alpha) * u3) / ratio
    if (Math.abs(delta) <= 8 * Number.EPSILON * x) {
      combine(out.position, p, 1 - u2, v, h - (r / speed) * u3)
      combine(out.velocity, p, (-speed * u1) / (r * ratio), v, 1 - u2 / ratio)
      // u1 and u2 increase on these short arcs. Bound radial travel by
      // summing the magnitudes of the two terms in the radius change.
      return r * (Math.abs(radial * u1) + Math.abs((1 - alpha) * u2))
    }
    x -= delta
  }
  throw new RangeError('Universal anomaly did not converge')
}

// Classical RK4 with step doubling. Two half steps have 1/16 the leading
// local error of the full step. Extrapolate the accepted solution and use
// the correction before extrapolation for conservative local error control.
function correct(out: Vec3, full: Vec3, absolute: number): number {
  const dx = (out.x - full.x) / 15
  const dy = (out.y - full.y) / 15
  const dz = (out.z - full.z) / 15
  out.x += dx
  out.y += dy
  out.z += dz
  return Math.sqrt(dx * dx + dy * dy + dz * dz) / (absolute + 1e-11 * length(out))
}

function weighted(out: Vec3, a: Vec3, b: Vec3, c: Vec3, d: Vec3, e: Vec3, h: number) {
  out.x = a.x + h * (b.x + 2 * (c.x + d.x) + e.x)
  out.y = a.y + h * (b.y + 2 * (c.y + d.y) + e.y)
  out.z = a.z + h * (b.z + 2 * (c.z + d.z) + e.z)
}

export function createIntegrator(tree: Ephemeris) {
  const full = empty(),
    half = empty()
  const p = empty().position
  const initial = empty().position,
    second = empty().position
  const coarse = { b: empty(), c: empty() },
    fine = { b: empty(), c: empty() }
  const d = empty()
  let origin: GravitySource | undefined
  let tides: ReturnType<typeof tidalSources> = []
  function tidalSources(source: GravitySource) {
    return tree.sources
      .filter((other) => other !== source)
      .map(({ body, frame }) => ({
        read: positionReader(frame, source.frame),
        mu: body.mu,
        x: 0,
        y: 0,
        z: 0,
        ax: 0,
        ay: 0,
        az: 0,
      }))
  }
  const thrust = empty().position
  const stage = empty(),
    relative = empty()
  const air = airSample()
  let primary: GravitySource,
    gas: GravitySource | undefined,
    force: Propulsion,
    epoch = 0,
    cutoff = Infinity
  let evaluations = 0
  let stamped = NaN

  function drag(source: GravitySource, position: Vec3, velocity: Vec3, elapsed: number) {
    stage.position = position
    stage.velocity = velocity
    if (source !== primary) switchFrame(stage, primary.frame, source.frame, relative)
    evaluateAir(
      source.body,
      source === primary ? stage : relative,
      force.massAt!(elapsed),
      air,
      true,
    )
  }

  // Only the source geometry and the acceleration of the translating
  // origin are common to all stages at one time. Preserve source order
  // and the per-source subtraction in the force sum.
  function prepare(elapsed: number) {
    tree.sample(epoch + elapsed)
    if (primary !== origin) {
      tides = tidalSources(primary)
      origin = primary
    }
    for (let i = 0; i < tides.length; i++) {
      const tide = tides[i]!
      tide.read(tide)
      const centre = length(tide)
      const indirect = tide.mu / (centre * centre * centre)
      tide.ax = tide.x * indirect
      tide.ay = tide.y * indirect
      tide.az = tide.z * indirect
    }
    stamped = elapsed
  }

  function acceleration(
    position: Vec3,
    velocity: Vec3,
    elapsed: number,
    powered: boolean,
    out: Vec3,
  ) {
    evaluations++
    if (stamped !== elapsed) prepare(elapsed)
    const r = length(position)
    const f = -primary.body.mu / (r * r * r)
    let ax = f * position.x,
      ay = f * position.y,
      az = f * position.z
    for (let i = 0; i < tides.length; i++) {
      const k = tides[i]!
      const x = k.x - position.x,
        y = k.y - position.y,
        z = k.z - position.z
      const range = Math.sqrt(x * x + y * y + z * z)
      const direct = k.mu / (range * range * range)
      ax += x * direct - k.ax
      ay += y * direct - k.ay
      az += z * direct - k.az
    }
    if (powered) {
      // The final stage belongs to the powered side, even at exact depletion.
      force.accelerationAt(elapsed < cutoff ? elapsed : cutoff * (1 - Number.EPSILON), thrust)
      ax += thrust.x
      ay += thrust.y
      az += thrust.z
    }
    if (gas) {
      drag(gas, position, velocity, elapsed)
      ax += air.acceleration.x
      ay += air.acceleration.y
      az += air.acceleration.z
    }
    out.x = ax
    out.y = ay
    out.z = az
    if (!Number.isFinite(dot(out, out))) throw new RangeError('Invalid acceleration')
  }

  function middle(
    start: State,
    t: number,
    end: number,
    powered: boolean,
    a: Vec3,
    { b, c }: typeof fine,
  ) {
    const { position: r, velocity: v } = start
    const h = end - t
    const mid = t + h / 2
    combine(p, r, 1, v, h / 2)
    combine(b.position, v, 1, a, h / 2)
    acceleration(p, b.position, mid, powered, b.velocity)
    combine(p, r, 1, b.position, h / 2)
    combine(c.position, v, 1, b.velocity, h / 2)
    acceleration(p, c.position, mid, powered, c.velocity)
  }

  function finish(
    start: State,
    t: number,
    end: number,
    powered: boolean,
    a: Vec3,
    { b, c }: typeof fine,
    out: State,
  ) {
    const { position: r, velocity: v } = start
    const h = end - t
    combine(p, r, 1, c.position, h)
    combine(d.position, v, 1, c.velocity, h)
    acceleration(p, d.position, end, powered, d.velocity)
    weighted(out.position, r, v, b.position, c.position, d.position, h / 6)
    weighted(out.velocity, v, a, b.velocity, c.velocity, d.velocity, h / 6)
  }

  return {
    begin(
      source: GravitySource,
      profile: Propulsion,
      time: number,
      depletion: number,
      atmosphere?: GravitySource,
    ) {
      primary = source
      gas = atmosphere
      force = profile
      epoch = time
      cutoff = depletion
      evaluations = 0
      // No reuse across calls, frame switches or compensated restamps.
      stamped = NaN
    },
    evaluations: () => evaluations,
    publish(out: AirReading, state: State, mid: number) {
      if (gas && mid > 0) {
        if (gas !== primary) tree.sample(epoch + mid)
        drag(gas, state.position, state.velocity, mid)
        if (gas !== primary) tree.sample(epoch + 2 * mid)
        publishAir(out, air.density > 0 ? gas.body.id : null, air)
      } else publishAir(out, null, air)
    },
    half,
    trial(start: State, t: number, end: number, out: State): number {
      const mid = t + (end - t) / 2
      const powered = force.active && t < cutoff
      // Interleave the same three RK4 solves in epoch order. Only the
      // first derivative is identical. The last stage stamps the endpoint
      // for encounter reads and the next substep, even on a probe or retry.
      acceleration(start.position, start.velocity, t, powered, initial)
      middle(start, t, mid, powered, initial, fine)
      finish(start, t, mid, powered, initial, fine, half)
      middle(start, t, end, powered, initial, coarse)
      acceleration(half.position, half.velocity, mid, powered, second)
      middle(half, mid, end, powered, second, fine)
      finish(start, t, end, powered, initial, coarse, full)
      finish(half, mid, end, powered, second, fine, out)
      return Math.max(
        correct(out.position, full.position, 1e-6),
        correct(out.velocity, full.velocity, 1e-9),
      )
    },
  }
}
