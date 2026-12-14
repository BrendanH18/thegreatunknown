import { relativeState } from '../core'
import type { Ephemeris, GravitySource, Propulsion, State, Vec3 } from '../core/contracts'

export function empty(): State {
  return { position: { x: 0, y: 0, z: 0 }, velocity: { x: 0, y: 0, z: 0 } }
}

export function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z
}

export function length(v: Vec3): number {
  return Math.sqrt(dot(v, v))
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
export function coast(start: State, mu: number, h: number, out: State) {
  const { position: p, velocity: v } = start
  const r = length(p)
  const speed = Math.sqrt(mu / r)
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
    for (let n = 4; n <= 18; n += 2) {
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
  const offset = empty(),
    full = empty(),
    half = empty()
  const p = empty().position
  const a = empty(),
    b = empty(),
    c = empty(),
    d = empty()
  const thrust = empty().position
  let primary: GravitySource,
    force: Propulsion,
    epoch = 0,
    cutoff = Infinity
  let evaluations = 0

  function acceleration(position: Vec3, elapsed: number, powered: boolean, out: Vec3) {
    evaluations++
    tree.sample(epoch + elapsed)
    const r = length(position)
    const f = -primary.body.mu / (r * r * r)
    let ax = f * position.x,
      ay = f * position.y,
      az = f * position.z
    for (let i = 0; i < tree.sources.length; i++) {
      const other = tree.sources[i]!
      if (other === primary) continue
      relativeState(other.frame, primary.frame, offset)
      const k = offset.position
      const x = k.x - position.x,
        y = k.y - position.y,
        z = k.z - position.z
      const range = Math.sqrt(x * x + y * y + z * z)
      const centre = length(k)
      const direct = other.body.mu / (range * range * range)
      const indirect = other.body.mu / (centre * centre * centre)
      ax += x * direct - k.x * indirect
      ay += y * direct - k.y * indirect
      az += z * direct - k.z * indirect
    }
    if (powered) {
      // The final stage belongs to the powered side, even at exact depletion.
      force.accelerationAt(elapsed < cutoff ? elapsed : cutoff * (1 - Number.EPSILON), thrust)
      ax += thrust.x
      ay += thrust.y
      az += thrust.z
    }
    out.x = ax
    out.y = ay
    out.z = az
    if (!Number.isFinite(dot(out, out))) throw new RangeError('Invalid acceleration')
  }

  function rk4(start: State, t: number, end: number, powered: boolean, out: State) {
    const { position: r, velocity: v } = start
    const h = end - t
    const mid = t + h / 2
    acceleration(r, t, powered, a.velocity)
    combine(p, r, 1, v, h / 2)
    combine(b.position, v, 1, a.velocity, h / 2)
    acceleration(p, mid, powered, b.velocity)
    combine(p, r, 1, b.position, h / 2)
    combine(c.position, v, 1, b.velocity, h / 2)
    acceleration(p, mid, powered, c.velocity)
    combine(p, r, 1, c.position, h)
    combine(d.position, v, 1, c.velocity, h)
    acceleration(p, end, powered, d.velocity)
    weighted(out.position, r, v, b.position, c.position, d.position, h / 6)
    weighted(out.velocity, v, a.velocity, b.velocity, c.velocity, d.velocity, h / 6)
  }

  return {
    begin(source: GravitySource, profile: Propulsion, time: number, depletion: number) {
      primary = source
      force = profile
      epoch = time
      cutoff = depletion
      evaluations = 0
    },
    evaluations: () => evaluations,
    trial(start: State, t: number, end: number, out: State): number {
      const mid = t + (end - t) / 2
      const powered = force.active && t < cutoff
      rk4(start, t, end, powered, full)
      rk4(start, t, mid, powered, half)
      rk4(half, mid, end, powered, out)
      return Math.max(
        correct(out.position, full.position, 1e-6),
        correct(out.velocity, full.velocity, 1e-9),
      )
    },
  }
}
