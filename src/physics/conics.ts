import type { Elements, Orbit, State } from '../core/contracts'

const turn = 2 * Math.PI

function positive(value: number): boolean {
  return value > 0 && Number.isFinite(value)
}

// Keep the small signed distance from periapsis. Adding half a turn before
// taking the remainder would erase an entire near-parabolic passage.
function centered(value: number, period: number): number {
  if (Math.abs(value) <= period / 2) return value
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
    const next = sum + term
    // Each remaining term is smaller by at least a factor of 42.
    if (next === sum) break
    sum = next
  }
  return sum
}

// On the positive half orbit M = |1-e| x + e excess(x) is increasing
// and convex. The linear and cubic limits give a close seed even when
// |1-e| is one ulp. Switch to logarithmic growth for distant hyperbolas.
function anomaly(mean: number, e: number, gap: number): number {
  if (e === 0) return mean
  const m = Math.abs(mean)
  const open = e > 1
  let x = Math.min(m / gap, Math.PI)
  if (open && m >= e) x = Math.asinh(m / e)
  else if (e > 0.5) x = Math.min(x, Math.cbrt((6 * m) / e))

  for (let i = 0; i < 32; i++) {
    const residual = gap * x + e * excess(x, open) - m
    if (residual === 0) return mean < 0 ? -x : x
    const half = open ? Math.sinh(x / 2) : Math.sin(x / 2)
    const step = residual / (gap + e * (2 * half * half))
    // A tangent taken below the root can overshoot the elliptic domain.
    x = open ? x - step : Math.min(Math.PI, x - step)
    if (Math.abs(step) <= 4 * Number.EPSILON * x) return mean < 0 ? -x : x
  }
  throw new RangeError('Kepler solve exceeded double precision domain')
}

// An ephemeris owns its elements and uses the same GM at every epoch.
// Attach fixed coefficients only to a private, immutable copy. Callers
// passing ordinary elements can still change any input between solves.
const coefficients = Symbol()

function valid(orbit: Elements, mu: number) {
  return (
    positive(mu) &&
    positive(orbit.periapsis) &&
    orbit.eccentricity >= 0 &&
    Number.isFinite(orbit.eccentricity) &&
    Number.isFinite(orbit.inclination) &&
    Number.isFinite(orbit.ascendingNode) &&
    Number.isFinite(orbit.argumentOfPeriapsis) &&
    Number.isFinite(orbit.meanAnomaly)
  )
}

function constants(orbit: Elements, mu: number) {
  const { periapsis: q, eccentricity: e, inclination, ascendingNode, argumentOfPeriapsis } = orbit
  const gap = Math.abs(e - 1)
  const a = q / gap
  const n = Math.sqrt(mu / a) / a
  return {
    orbit,
    mu,
    n,
    period: turn / n,
    rootGap: Math.sqrt(gap),
    halfAngle: Math.sqrt(2 / gap),
    transverse: Math.sqrt(1 + e),
    speed: Math.sqrt(mu / q),
    mean: centered(orbit.meanAnomaly, turn),
    ci: Math.cos(inclination),
    si: Math.sin(inclination),
    cn: Math.cos(ascendingNode),
    sn: Math.sin(ascendingNode),
    ca: Math.cos(argumentOfPeriapsis),
    sa: Math.sin(argumentOfPeriapsis),
  }
}

interface FixedElements extends Elements {
  readonly [coefficients]?: ReturnType<typeof constants>
}

export function fixedOrbit(orbit: Elements, mu: number): Elements {
  const path = { ...orbit }
  if (valid(path, mu)) Object.defineProperty(path, coefficients, { value: constants(path, mu) })
  return Object.freeze(path)
}

function cached(orbit: FixedElements, mu: number) {
  const fixed = orbit[coefficients]
  // A derivative object could inherit the symbol but override a field.
  return fixed?.orbit === orbit && fixed.mu === mu ? fixed : undefined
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
  const fixed = cached(orbit, mu)
  if ((!fixed && !valid(orbit, mu)) || !Number.isFinite(dt) || out.position === out.velocity)
    throw new RangeError('Invalid orbital elements, GM, time or output')

  const speed = fixed ? fixed.speed : Math.sqrt(mu / q)
  // w = sqrt(2/|1-e|) sin(E/2) or its sinh counterpart. Both tend to
  // Barker's D at fixed time from periapsis. This avoids cos(E)-e and
  // 1-e cos(E) cancellation in the Cartesian conversion too.
  let u: number // w²
  let s: number // sin(E)/sqrt(1-e) or sinh(H)/sqrt(e-1)
  if (e === 1) {
    const rate = speed / Math.SQRT2 / q
    const b = orbit.meanAnomaly + dt * rate
    if (!positive(rate) || !Number.isFinite(b)) throw new RangeError('Invalid Barker time')
    // For huge times the linear term is below one ulp and 1.5 b can overflow.
    const d =
      Math.abs(b) < 1e-9
        ? b
        : Math.abs(b) > 1e25
          ? Math.cbrt(3) * Math.cbrt(b)
          : 2 * Math.sinh(Math.asinh(1.5 * b) / 3)
    u = d * d
    s = Math.SQRT2 * d
  } else {
    const gap = Math.abs(e - 1)
    const a = q / gap
    const n = fixed ? fixed.n : Math.sqrt(mu / a) / a
    if (!positive(n)) throw new RangeError('Mean motion out of range')
    const mean =
      e < 1
        ? centered(
            (fixed ? fixed.mean : centered(orbit.meanAnomaly, turn)) +
              centered(dt, fixed ? fixed.period : turn / n) * n,
            turn,
          )
        : orbit.meanAnomaly + dt * n
    if (!Number.isFinite(mean)) throw new RangeError('Mean anomaly out of range')
    const m = Math.abs(mean)
    if (m < 1e-40) {
      // Even at the minimum gap (2^-53), the cubic correction relative
      // to the linear root is below 1e-30. Avoid Newton oscillating by
      // one subnormal ulp and avoid halving the smallest anomaly.
      s = mean / gap / Math.sqrt(gap)
      u = 0.5 * s * s
    } else if (e < 1 && m >= Math.PI / 2) {
      // Near apoapsis a small error in E can dominate the very low speed of
      // a long ellipse. Solve directly for d = π - |E|, with derivative >= 1
      // on this quadrant. Respect Math.PI as the exact half-turn convention.
      // The low part of π restores the bits lost in the subtraction.
      const distance = m === Math.PI ? 0 : Math.PI - m + 1.2246467991473532e-16
      let d = distance / (1 + e)
      for (let i = 0; i < 12; i++) {
        const residual = d + e * Math.sin(d) - distance
        if (residual === 0) break
        const step = residual / (1 + e * Math.cos(d))
        d -= step
        if (Math.abs(step) <= 4 * Number.EPSILON * d) break
        if (i === 11) throw new RangeError('Apoapsis solve exceeded double precision domain')
      }
      u = (1 + Math.cos(d)) / gap
      s = (Math.sign(mean) * Math.sin(d)) / (fixed ? fixed.rootGap : Math.sqrt(gap))
    } else {
      const angle = anomaly(mean, e, gap)
      if (e > 1 && m >= e) {
        // Recover sinh H from Kepler's equation. Exponentiating a rounded
        // H amplifies its absolute error at large distances.
        const sinh = mean / e + angle / e
        const abs = Math.abs(sinh)
        // cosh H and |sinh H| agree to a relative 5e-17 beyond 1e8.
        const cosh = abs > 1e8 ? abs : Math.sqrt(1 + sinh * sinh)
        u = (cosh - 1) / gap
        s = sinh / Math.sqrt(gap)
      } else {
        const half = angle / 2
        const w =
          (fixed ? fixed.halfAngle : Math.sqrt(2 / gap)) *
          (e < 1 ? Math.sin(half) : Math.sinh(half))
        u = w * w
        s = Math.SQRT2 * w * (e > 1 ? Math.cosh(half) : Math.cos(half))
      }
    }
  }
  const radialFactor = 1 + e * u
  const scale = speed / radialFactor
  const x = q * (1 - u)
  const transverse = fixed ? fixed.transverse : Math.sqrt(1 + e)
  const y = q * (transverse * s)
  const vx = -scale * s
  const vy = scale * transverse * (1 + (e - 1) * u)

  // First two columns of Rz(node) Rx(i) Rz(argument).
  const ci = fixed ? fixed.ci : Math.cos(inclination)
  const si = fixed ? fixed.si : Math.sin(inclination)
  const cn = fixed ? fixed.cn : Math.cos(ascendingNode)
  const sn = fixed ? fixed.sn : Math.sin(ascendingNode)
  const ca = fixed ? fixed.ca : Math.cos(argumentOfPeriapsis)
  const sa = fixed ? fixed.sa : Math.sin(argumentOfPeriapsis)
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
 * Test period !== null for a bound orbit and use the energy sign for
 * escape type. Eccentricity alone can round to one on either side.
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
