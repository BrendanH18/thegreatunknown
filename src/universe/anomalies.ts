import { createRandom } from '../core'
import type { Body, Random, Star, Vec3, Voyage } from '../core/contracts'
import { formSystem } from './formation'
import { G, turn } from './planetary'
import { address, sideMetres } from './starSchema'

const square = (x: number) => x * x
const cube = (x: number) => x * x * x
const earth = 5.9722e24
const sigma = 5.670374419e-8
const gigayear = 31557600e9
const radiatingK = (wattsPerM2: number) => Math.sqrt(Math.sqrt(wattsPerM2 / sigma))
const density = (b: Body) => (3 * b.mass) / (4 * Math.PI * cube(b.radius))

// Internal screens on resolved, moonless C503 planets. All radii are from
// centre. Round diagnostic cube roots to metres, well inside the margins.
export function boundAnomaly(star: Body, b: Body, watts: number) {
  if (star.kind !== 'star' || b.parentId !== star.id || !b.orbit || b.rings) return
  const { periapsis: q, eccentricity: e, inclination: i } = b.orbit
  if (!(q > star.radius + b.radius && e >= 0 && e <= 0.04 && watts > 0)) return
  const a = q / (1 - e)
  const ratio = b.mass / star.mass
  const hill = Math.floor(q * Math.cbrt(ratio / 3))
  const limit = Math.min(0.3 * hill, Math.floor(a * ratio ** 0.4))
  const nearFlux = watts / (4 * Math.PI * square(q))
  const farFlux = watts / (4 * Math.PI * square(a * (1 + e)))
  const { radius: r, mass } = b
  const rho = density(b)
  const n = Math.sqrt((star.mu + b.mu) / cube(a))
  // Constant-Q spin-down from a 24 h day. Circular, zero tilt torque.
  const torque = 1.5 * (0.3 / 100) * G * square(star.mass / cube(a)) * cube(r) * square(r)
  const lockSeconds = (0.33 * mass * square(r) * Math.abs(turn / 86400 - n)) / torque
  const orbit = { a, e, hill, limit, nearFlux, farFlux, lockSeconds }

  if (b.kind === 'rocky') {
    // Transient equatorial silicate debris. Even a directly illuminated
    // black surface at pericentre must stay cool. Avoid rapid spin evolution.
    const roche = Math.floor(2.44 * r * Math.cbrt(rho / 3000))
    const inner = 1.35 * r
    const outer = 0.9 * roche
    const hotK = radiatingK(nearFlux)
    if (
      mass >= 2 * earth &&
      mass <= 5 * earth &&
      rho >= 4800 &&
      rho <= 6200 &&
      q >= 0.1 * 149597870700 &&
      hotK < 500 &&
      lockSeconds > gigayear &&
      inner > r + (b.atmosphere?.top ?? 0) &&
      inner < outer &&
      outer < limit
    )
      return { kind: 'ring', origin: 'proposal', ...orbit, inner, outer, roche, hotK } as const
    return
  }

  // C503 locked poles are +Z. Orbital inclination then equals obliquity.
  if (!(
    b.kind === 'ocean' &&
    b.atmosphere?.pressure === 100000 &&
    rho >= 5300 &&
    rho <= 5500 &&
    r + b.atmosphere.top < limit &&
    b.pole.z === 1 &&
    i >= 0 &&
    i <= 0.04 &&
    e <= 0.006 &&
    Math.abs(b.spinRate / n - 1) < 1e-12 &&
    lockSeconds < gigayear &&
    turn / n < 30 * 86400
  ))
    return

  // Leading synchronous heat, sin²(i) ≈ i². Spread dissipation uniformly.
  const tidal = (torque * n * (7 * square(e) + square(i))) / (4 * Math.PI * square(r))
  // Grey energy balance. Bond albedo 0.30, outgoing flux 0.61 σT⁴.
  // Average of max(0,cos zenith) over a sphere is 1/4.
  function climate(flux: number) {
    const direct = 0.7 * flux * 0.25
    const uniform = (0.7 * flux * 0.75) / 4 + tidal
    const meltCos = (0.61 * sigma * square(square(273.15)) - uniform) / direct
    const nightK = radiatingK(uniform / 0.61)
    const noonK = radiatingK((uniform + direct) / 0.61)
    return Object.freeze({ nightK, noonK, meltCos })
  }
  const cold = climate(farFlux)
  const hot = climate(nearFlux)
  if (tidal < 1 && cold.noonK > 278 && hot.noonK < 340 && hot.nightK < 273.15)
    return { kind: 'ocean', origin: 'generated', ...orbit, tidal, cold, hot } as const
}

// Runtime direction for a screened ocean. W4's planet relative to
// its star in J2000 metres. Rotate the opposite ray into W1 body axes.
export function substellar(b: Body, time: number, position: Readonly<Vec3>, out: Vec3) {
  const { x, y, z } = position
  const distance = Math.hypot(x, y, z)
  if (!(b.pole.z === 1 && distance > 0 && Number.isFinite(distance + Math.abs(time))))
    throw new RangeError('Expected a finite stellar ray and +Z pole')
  const angle = b.primeMeridian + time * b.spinRate
  const c = Math.cos(angle),
    s = Math.sin(angle)
  out.x = -(c * x + s * y) / distance
  out.y = (s * x - c * y) / distance
  out.z = -z / distance
}

// Detached analogue, never an extra child or a move of the template.
// Static v1 stars. At epoch, exclude neighbours and bound orbits even
// against the summed potential of this cell. No stellar term in heat.
export function isolatedAnalogue(b: Body, stars: readonly Star[], stream: Random) {
  if (!(
    b.kind === 'rocky' &&
    b.parentId &&
    !b.atmosphere &&
    !b.rings &&
    b.mass >= 0.5 * earth &&
    b.mass <= 1.5 * earth &&
    density(b) >= 4500 &&
    density(b) <= 6100
  ))
    return
  const axis = (base: number) => (base + 0.2 + stream.next() * 0.6) * sideMetres
  const [x, y, z] = address(b.parentId)
  const position = Object.freeze({ x: axis(x), y: axis(y), z: axis(z) })
  if (square(position.x) + square(position.y) + square(position.z) <= square(10 * sideMetres))
    return
  const velocity = Object.freeze({ x: 6000, y: -8000, z: 0 })
  let escape2 = 0
  let nearest = Infinity
  for (const star of stars) {
    if (!/^[FGKM] V$/.test(star.spectralClass)) return
    const p = star.position
    const d = Math.sqrt(
      square(position.x - p.x) + square(position.y - p.y) + square(position.z - p.z),
    )
    nearest = Math.min(nearest, d)
    escape2 += (2 * G * star.mass) / d
  }
  if (!(
    nearest >= 0.1 * sideMetres &&
    Number.isFinite(nearest) &&
    escape2 < square(velocity.x) + square(velocity.y)
  ))
    return
  // Assume Earth-like specific internal power, no sunlight or atmosphere.
  const geothermal = 0.087 * (b.mass / earth) * square(6371000 / b.radius)
  const surfaceK = radiatingK(geothermal + sigma * 81)
  return {
    kind: 'rogue',
    origin: 'proposal',
    parentId: null,
    orbit: null,
    position,
    velocity,
    nearestInCell: nearest,
    escape: Math.sqrt(escape2),
    geothermal,
    surfaceK,
    stellarFlux: 0,
  } as const
}

/** One signed cell per call. Sandbox only, so no assisted home substitutions. */
export async function surveyCell(voyage: Voyage, x: number, y: number, z: number) {
  const { mode, seed, generatorVersion } = voyage.authority
  if (mode !== 'sandbox' || generatorVersion !== 1) throw new RangeError('Expected Sandbox v1')
  const root = createRandom(seed)
  const stars = await voyage.cell(x, y, z)
  const finds = []
  let systems = 0,
    planets = 0
  for (const star of stars) {
    if (!star.id.startsWith('gen/') || !/^[FGKM] V$/.test(star.spectralClass)) continue
    const { system, estimates, stats } = formSystem(star, root)
    systems++
    planets += stats.planets
    for (const b of system.bodies) {
      if (b.parentId !== star.id || system.bodies.some((child) => child.parentId === b.id)) continue
      const source = {
        seed,
        starId: star.id,
        bodyId: b.id,
        mass: b.mass,
        radius: b.radius,
        density: density(b),
      }
      const bound = boundAnomaly(system.bodies[0]!, b, estimates.luminosityWatts)
      if (bound?.kind === 'ocean') finds.push(Object.freeze({ ...source, id: b.id, ...bound }))
      if (bound?.kind === 'ring') {
        const id = 'anomaly/1/ring/' + seed + '/' + b.id
        if (root.fork(id).next() < 1 / 16) finds.push(Object.freeze({ ...source, id, ...bound }))
      }
      if (b.kind !== 'rocky') continue
      const id = 'anomaly/1/rogue/' + seed + '/' + b.id
      const stream = root.fork(id)
      if (stream.next() >= 1 / 64) continue
      const rogue = isolatedAnalogue(b, stars, stream)
      if (rogue) finds.push(Object.freeze({ ...source, id, ...rogue }))
    }
  }
  return Object.freeze({ stars: stars.length, systems, planets, finds: Object.freeze(finds) })
}
