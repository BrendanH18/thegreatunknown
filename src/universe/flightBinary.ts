import type { Body, Random, Star, StarSystem } from '../core/contracts'
import { proposeBinary, stabilityLimits } from './companions'
import type { formSystem } from './formation'

const au = 149597870700
type Disk = ReturnType<typeof formSystem>

// Same dwarf temperature and absolute V anchors as stars.worker.ts.
// The secondary is a modelled light source, never a new catalogue row.
function photometry(t: number) {
  const interpolate = (lo: number, hi: number, faint: number, bright: number) =>
    faint + ((t - lo) / (hi - lo)) * (bright - faint)
  const absoluteMagnitude =
    t < 3200
      ? interpolate(2400, 3200, 19, 13)
      : t < 3900
        ? interpolate(3200, 3900, 13, 8.6)
        : t < 5300
          ? interpolate(3900, 5300, 8.6, 5.8)
          : t < 5772
            ? interpolate(5300, 5772, 5.8, 4.83)
            : t < 6050
              ? interpolate(5772, 6050, 4.83, 4.3)
              : interpolate(6050, 7400, 4.3, 2.5)
  const spectralClass = t < 3900 ? 'M V' : t < 5300 ? 'K V' : t < 6050 ? 'G V' : 'F V'
  const color = t < 3900 ? 0xffb380 : t < 5300 ? 0xffd3a6 : t < 6050 ? 0xfff3dd : 0xf4f5ff
  return { absoluteMagnitude, spectralClass, color }
}

// Bound even aligned apoapses of the parent and all its satellites.
function extent({ bodies, belt }: StarSystem) {
  const reach = new Map<string, number>()
  let outer = 0
  for (const body of bodies) {
    const o = body.orbit
    const distance = o
      ? reach.get(body.parentId!)! + (o.periapsis * (1 + o.eccentricity)) / (1 - o.eccentricity)
      : 0
    reach.set(body.id, distance)
    const radius = Math.max(body.radius + (body.atmosphere?.top ?? 0), body.rings?.[1] ?? 0)
    outer = Math.max(outer, distance + radius)
  }
  return belt ? Math.max(outer, reach.get(belt.parentId)! + belt.outer) : outer
}

/** Compose only after authenticated generation. The observation-only
 * proposal supplies the stars, phase and a lower bound on separation. */
export function flightBinary(disk: Disk, random: Random): Disk {
  const { system, estimates, startId } = disk
  const { star, bodies } = system
  if (estimates.origin !== 'generated' || startId !== null || !disk.stats.planets) return disk
  const stream = random.fork('wide/1/' + star.id)
  if (stream.next() >= 0.2) return disk

  const pair = proposeBinary(disk, random)
  const { primary, secondary, orbit, lobeMinima } = pair
  const outer = extent(system)
  // At 20 disk radii even an equal companion contributes at most 1/19²
  // of the primary acceleration at the rim. Retain the seeded longitude
  // and epoch phase, with prograde motion in the disk reference plane.
  const q = Math.max(orbit.periapsis, 64 * au, 20 * outer) * (1 + stream.next())
  const e = orbit.eccentricity / 4
  const a = q / (1 - e)
  const limit = stabilityLimits(pair.stats.massFraction, e)
  const scale = q / orbit.periapsis
  // Compare cubed distances to the pericentre Hill estimates. The lobe
  // minima scale linearly with separation for the same stellar masses.
  const insideHill = (r: number, mass: number, other: number) => (r / q) ** 3 < mass / (3 * other)
  const detached =
    Number.isFinite(q) &&
    outer < 0.5 * limit.primary * a &&
    insideHill(outer, primary.mass, secondary.mass) &&
    insideHill(secondary.radius, secondary.mass, primary.mass) &&
    q > primary.roche + secondary.roche &&
    1.5 * outer < scale * lobeMinima.primary &&
    1.5 * secondary.radius < scale * lobeMinima.secondary
  if (!detached) return disk

  const { id, mass, temperature, radius, mu } = secondary
  const name = star.name + ' B'
  const { color, ...light } = photometry(temperature)
  const companion: Star = Object.freeze({
    id,
    name,
    position: star.position,
    mass,
    temperature,
    ...light,
  })
  const body: Body = Object.freeze({
    ...bodies[0]!,
    id,
    name,
    mass,
    temperature,
    radius,
    mu,
    color,
    parentId: star.id,
    orbit: Object.freeze({ ...orbit, inclination: 0, periapsis: q, eccentricity: e }),
    features: Object.freeze(['Generated wide companion', 'Estimated stellar properties']),
  })
  return Object.freeze({
    ...disk,
    system: Object.freeze({
      ...system,
      companions: Object.freeze([companion]),
      bodies: Object.freeze([...bodies, body]),
    }),
  })
}
