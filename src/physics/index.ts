import type { Elements, Orbit, State } from '../core/contracts'

const turn = 2 * Math.PI

function positive(value: number): boolean {
  return value > 0 && Number.isFinite(value)
}

// Keep the small signed distance from periapsis. Adding half a turn before
// taking the remainder would erase an entire near-parabolic passage.
function centered(value: number, period: number): number {
  const r = value % period
  if (r > period / 2) return r - period
  if (r < -period / 2) return r + period
  return r
}

// E - sin E or sinh H - H. Start at the cubic term to avoid subtracting
// nearly equal numbers. For |x| < 1 the first omitted term is <= x^21/21!.
function excess(x: number, open: boolean): number {
  if (x >= 1) return open ? Math.sinh(x) - x : x - Math.sin(x)
  const square = open ? x * x : -x * x
  let term = (x * x * x) / 6
  let sum = term
  for (let i = 5; i <= 19; i += 2) {
    term *= square / (i * (i - 1))
    sum += term
  }
  return sum
}

// On the positive half orbit M = |1-e| x + e excess(x) is increasing
// and convex. The linear and cubic limits give a close seed even when
// |1-e| is one ulp. Switch to logarithmic growth for distant hyperbolas.
function anomaly(mean: number, e: number, gap: number): number {
  if (mean === 0 || e === 0) return mean
  const m = Math.abs(mean)
  const open = e > 1
  if (!open && m === Math.PI) return mean
  let x = Math.min(m / gap, Math.PI)
  if (open && m >= e) x = Math.asinh(m / e)
  else if (e > 0.5) x = Math.min(x, Math.cbrt((6 * m) / e))

  for (let i = 0; i < 32; i++) {
    const residual = gap * x + e * excess(x, open) - m
    const half = open ? Math.sinh(x / 2) : Math.sin(x / 2)
    const step = residual / (gap + e * (2 * half * half))
    if (Math.abs(step) <= 4 * Number.EPSILON * x) return mean < 0 ? -x : x
    // A tangent taken below the root can overshoot the elliptic domain.
    x = open ? x - step : Math.min(Math.PI, x - step)
  }
  throw new RangeError('Kepler solve exceeded double precision domain')
}

/**
 * Sample a nondegenerate two-body orbit in parent-relative J2000 ecliptic
 * axes. Supply combined GM in SI, absolute seconds and finite radians.
 * At e=1 meanAnomaly is D + D³/3. Only bound orbits repeat. Requires
 * representable elapsed time, mean motion, anomaly and Cartesian state.
 */
export function propagate(orbit: Elements, mu: number, time: number, out: State): void {
  const { periapsis: q, eccentricity: e, inclination, ascendingNode, argumentOfPeriapsis } = orbit
  const dt = time - orbit.epoch
  if (
    !positive(q) ||
    !positive(mu) ||
    !Number.isFinite(e) ||
    e < 0 ||
    !Number.isFinite(inclination) ||
    !Number.isFinite(ascendingNode) ||
    !Number.isFinite(argumentOfPeriapsis) ||
    !Number.isFinite(orbit.meanAnomaly) ||
    !Number.isFinite(dt) ||
    out.position === out.velocity
  )
    throw new RangeError('Invalid orbital elements, GM, time or output')

  const speed = Math.sqrt(mu / q)
  // w = sqrt(2/|1-e|) sin(E/2) or its sinh counterpart. Both tend to
  // Barker's D at fixed time from periapsis. This avoids cos(E)-e and
  // 1-e cos(E) cancellation in the Cartesian conversion too.
  let w: number
  let c: number
  if (e === 1) {
    const rate = speed / Math.SQRT2 / q
    const b = orbit.meanAnomaly + dt * rate
    if (!positive(rate) || !Number.isFinite(b)) throw new RangeError('Invalid Barker time')
    // For huge times the linear term is below one ulp and 1.5 b can overflow.
    w = Math.abs(b) > 1e25 ? Math.cbrt(3) * Math.cbrt(b) : 2 * Math.sinh(Math.asinh(1.5 * b) / 3)
    c = 1
  } else {
    const gap = Math.abs(e - 1)
    const a = q / gap
    const n = Math.sqrt(mu / a) / a
    if (!positive(n)) throw new RangeError('Mean motion out of range')
    const mean =
      e < 1
        ? centered(centered(orbit.meanAnomaly, turn) + centered(dt, turn / n) * n, turn)
        : orbit.meanAnomaly + dt * n
    if (!Number.isFinite(mean)) throw new RangeError('Mean anomaly out of range')
    const half = anomaly(mean, e, gap) / 2
    w = Math.sqrt(2 / gap) * (e < 1 ? Math.sin(half) : Math.sinh(half))
    c = e > 1 ? Math.cosh(half) : Math.abs(half) === Math.PI / 2 ? 0 : Math.cos(half)
  }

  const u = w * w
  const s = Math.SQRT2 * w * c
  const radialFactor = 1 + e * u
  const scale = speed / radialFactor
  const x = q * (1 - u)
  const y = q * (Math.sqrt(1 + e) * s)
  const vx = -scale * s
  const vy = scale * Math.sqrt(1 + e) * (1 + (e - 1) * u)

  // First two columns of Rz(node) Rx(i) Rz(argument).
  const ci = Math.cos(inclination)
  const si = Math.sin(inclination)
  const cn = Math.cos(ascendingNode)
  const sn = Math.sin(ascendingNode)
  const ca = Math.cos(argumentOfPeriapsis)
  const sa = Math.sin(argumentOfPeriapsis)
  const px = cn * ca - sn * ci * sa
  const py = sn * ca + cn * ci * sa
  const pz = si * sa
  const tx = -cn * sa - sn * ci * ca
  const ty = -sn * sa + cn * ci * ca
  const tz = si * ca

  if (
    !positive(q * radialFactor) ||
    !Number.isFinite(y) ||
    !positive(Math.max(Math.abs(vx), Math.abs(vy)))
  ) {
    throw new RangeError('Cartesian state out of range')
  }
  out.position.x = px * x + tx * y
  out.position.y = py * x + ty * y
  out.position.z = pz * x + tz * y
  out.velocity.x = px * vx + tx * vy
  out.velocity.y = py * vx + ty * vy
  out.velocity.z = pz * vx + tz * vy
}

/**
 * Osculating radii (m), period (s) and specific energy (J/kg) for a
 * finite, non-radial relative state and positive combined GM. Roundoff
 * within eight epsilons of escape energy is classified as parabolic.
 */
export function describe(state: State, mu: number, out: Orbit): void {
  const { position: r, velocity: v } = state
  const radius = norm(r.x, r.y, r.z)
  const hx = r.y * v.z - r.z * v.y
  const hy = r.z * v.x - r.x * v.z
  const hz = r.x * v.y - r.y * v.x
  const h = norm(hx, hy, hz)
  if (!positive(mu) || !positive(radius) || !positive(h)) {
    throw new RangeError('Expected positive GM and a finite non-radial state')
  }

  // The eccentricity vector retains small eccentricities near circular
  // orbits where 1 + 2 energy h² / mu² loses nearly all its precision.
  const potential = mu / radius
  const kinetic = (v.x * v.x + v.y * v.y + v.z * v.z) / 2
  const delta = kinetic - potential
  const energy = Math.abs(delta) <= 8 * Number.EPSILON * potential ? 0 : delta
  const e =
    energy === 0
      ? 1
      : norm(
          (v.y * hz - v.z * hy) / mu - r.x / radius,
          (v.z * hx - v.x * hz) / mu - r.y / radius,
          (v.x * hy - v.y * hx) / mu - r.z / radius,
        )
  const q = (h / mu) * (h / (1 + e))

  if (!positive(potential) || !Number.isFinite(energy) || !positive(q))
    throw new RangeError('Orbit out of range')
  if (energy < 0) {
    const a = mu / (-2 * energy)
    const period = turn / (Math.sqrt(mu / a) / a)
    const apoapsis = a * (1 + e)
    if (!positive(period) || !positive(apoapsis)) throw new RangeError('Invalid period')
    out.apoapsis = apoapsis
    out.period = period
  } else {
    out.apoapsis = null
    out.period = null
  }
  out.periapsis = q
  out.eccentricity = e
  out.energy = energy
}

// Keep the ordinary SI case scalar. V8 allocates temporary storage for
// Math.hypot, whose rescaling we only need at extreme magnitudes.
function norm(x: number, y: number, z: number): number {
  const sum = x * x + y * y + z * z
  if (x === 0 && y === 0 && z === 0) return 0
  return sum >= 1e-300 && sum < Infinity ? Math.sqrt(sum) : Math.hypot(x, y, z)
}
