import type { Vec3 } from '../core/contracts'
import { add, cross, inner, norm, sub, times, unit } from './vectors'

/** 2F1(3, 1; 5/2; z) on the short range needed next to the parabola. */
function series(z: number) {
  let term = 1,
    sum = 1
  for (let i = 0; i < 200; i++) {
    term *= ((3 + i) * z) / (2.5 + i)
    sum += term
    if (Math.abs(term) <= 1e-15) break
  }
  return sum
}

function flightTime(x: number, lambda: number) {
  const distance = Math.abs(x - 1)
  const k = lambda * lambda
  const energy = x * x - 1
  const z = Math.sqrt(1 + k * energy)
  if (distance < 0.05) {
    const eta = z - lambda * x
    const s = 0.5 * (1 - lambda - x * eta)
    return (eta ** 3 * (4 / 3) * series(s) + 4 * lambda * eta) / 2
  }
  const y = Math.sqrt(Math.abs(energy))
  const g = x * z - lambda * energy
  const d =
    energy < 0 ? Math.acos(Math.max(-1, Math.min(1, g))) : Math.log(y * (z - lambda * x) + g)
  return (x - lambda * z - d / y) / energy
}

export interface Transfer {
  readonly departure: Vec3
  readonly arrival: Vec3
}

/** Single-revolution Lambert arc in Izzo's variables. The transfer turns in
 * the sense of the reference normal. Null when the plane is undefined, as at
 * exactly half a turn, or when the requested time has no regular solution. */
export function lambert(
  mu: number,
  from: Readonly<Vec3>,
  to: Readonly<Vec3>,
  seconds: number,
  reference: Readonly<Vec3>,
): Transfer | null {
  const a = norm(from)
  const b = norm(to)
  const chord = norm(sub(to, from))
  const plane = cross(from, to)
  const area = norm(plane)
  if (!(seconds > 0 && mu > 0 && a > 0 && b > 0 && chord > 0 && area > 1e-9 * a * b)) return null
  const s = (a + b + chord) / 2
  const long = inner(plane, reference) < 0
  const lambda = (long ? -1 : 1) * Math.sqrt(Math.max(0, 1 - chord / s))
  const normal = times(plane, (long ? -1 : 1) / area)
  const goal = Math.sqrt((2 * mu) / s ** 3) * seconds
  const circular = Math.acos(lambda) + lambda * Math.sqrt(1 - lambda * lambda)
  const parabolic = (2 / 3) * (1 - lambda ** 3)
  let x: number
  if (goal >= circular) x = (circular / goal) ** (2 / 3) - 1
  else if (goal < parabolic)
    x = (2.5 * (parabolic * (parabolic - goal))) / (goal * (1 - lambda ** 5)) + 1
  else x = (circular / goal) ** (1 / Math.log2(circular / parabolic)) - 1
  let settled = false
  for (let i = 0; i < 24; i++) {
    const t = flightTime(x, lambda)
    const u = 1 - x * x
    const y = Math.sqrt(1 - lambda * lambda * u)
    const first = (3 * t * x - 2 + (2 * lambda ** 3 * x) / y) / u
    const second = (3 * t + 5 * x * first + (2 * (1 - lambda * lambda) * lambda ** 3) / y ** 3) / u
    const third =
      (7 * x * second + 8 * first - (6 * (1 - lambda * lambda) * lambda ** 5 * x) / y ** 5) / u
    const error = t - goal
    const step =
      (error * (first * first - (error * second) / 2)) /
      (first * (first * first - error * second) + (third * error * error) / 6)
    // The derivatives are singular on the parabola itself. Step off it.
    if (!Number.isFinite(step)) {
      x += 1e-7
      continue
    }
    x = Math.max(-1 + 1e-12, x - step)
    if (Math.abs(step) < 1e-12 * Math.max(1, Math.abs(x))) {
      settled = true
      break
    }
  }
  if (!settled && !(Math.abs(flightTime(x, lambda) / goal - 1) < 1e-9)) return null
  const gamma = Math.sqrt((mu * s) / 2)
  const rho = (a - b) / chord
  const sigma = Math.sqrt(Math.max(0, 1 - rho * rho))
  const y = Math.sqrt(1 - lambda * lambda * (1 - x * x))
  const minus = lambda * y - x
  const plus = lambda * y + x
  const tangential = gamma * sigma * (y + lambda * x)
  const i = unit(from)
  const j = unit(to)
  return {
    departure: add(times(i, (gamma * (minus - rho * plus)) / a), cross(normal, i), tangential / a),
    arrival: add(times(j, (-gamma * (minus + rho * plus)) / b), cross(normal, j), tangential / b),
  }
}
