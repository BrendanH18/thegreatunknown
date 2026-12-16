import type { Elements, Random, State, Vec3 } from '../core/contracts'
import type { loadCatalogue } from './catalogue'
import type { formSystem } from './formation'
import { G, turn } from './planetary'

const solarMass = 1.3271244004127942e20 / G
const au = 149597870700
type Catalogue = Awaited<ReturnType<typeof loadCatalogue>>

/** Resolve only the catalogue pointer. Even a match implies no physical association. */
export function catalogueComponent(catalogue: Catalogue, id: string) {
  const row = catalogue.byId(id)
  if (!row) return undefined
  const { hyg, position, mass, temperature, estimateBasis } = row
  const primaryId = hyg.primary === 0 ? 'sun' : 'hyg/' + hyg.primary
  const reference = primaryId === id ? 'self' : catalogue.byId(primaryId) ? 'present' : 'missing'
  return Object.freeze({
    id,
    origin: 'HYG',
    hyg,
    position,
    estimates: estimateBasis ? Object.freeze({ mass, temperature, estimateBasis }) : null,
    primaryId,
    reference,
    orbit: null,
  })
}

// Holman & Wiegert (1999), equations 1 and 3, in units of the binary axis.
// f is the lighter star's mass fraction. S uses the *perturber* fraction.
export function stabilityLimits(f: number, e: number) {
  if (!(f >= 0.1 && f <= 0.5 && e >= 0 && e <= 0.7))
    throw new RangeError('Outside binary stability fit')
  const single = (u: number) =>
    0.464 - 0.38 * u - 0.631 * e + 0.586 * u * e + 0.15 * e * e - 0.198 * u * e * e
  return {
    primary: single(f),
    secondary: single(1 - f),
    both:
      1.6 + 5.1 * e - 2.22 * e * e + 4.12 * f - 4.27 * e * f - 5.09 * f * f + 4.61 * e * e * f * f,
  }
}

// Deterministic Newton iteration for dimensionless ratios in [0.04, 8].
function root(x: number) {
  let y = 2
  for (let i = 0; i < 10; i++) y = (2 * y + x / (y * y)) / 3
  return y
}

// Eggleton lobe at periastron, using ln(1+x) <= x for a smaller screening radius.
function lobeFraction(ratio: number) {
  const x = root(ratio)
  return (0.49 * x) / (0.6 * x + 1)
}

// Fluid disruption distance for the lightest C503 material, 900 kg/m³.
const roche = (mass: number) => 2.44 * 1e9 * root((3 * mass) / (4 * Math.PI * 900 * 1e27))

function dwarf(id: string, mass: number, temperature: number) {
  const m = mass / solarMass
  const radius = (m < 1 ? m + 0.03 * (1 - m) : 1 + 0.9 * (m - 1)) * 695700000
  return Object.freeze({ id, mass, mu: G * mass, temperature, radius, roche: roche(mass) })
}

// Interpolate C303 dwarf temperatures in Solar mass. No photometric observations.
function kelvin(m: number) {
  if (m < 0.18) return 2400 + 8000 * (m - 0.08)
  if (m < 0.58) return 3200 + 1750 * (m - 0.18)
  if (m < 0.9) return 3900 + 4375 * (m - 0.58)
  if (m < 1) return 5300 + 4720 * (m - 0.9)
  if (m < 1.08) return 5772 + 3475 * (m - 1)
  return 6050 + (1350 * (m - 1.08)) / 0.52
}

function zone(parentId: string, inner: number, outer: number) {
  const end = Math.min(100 * au, outer)
  return inner < end ? Object.freeze({ parentId, inner, outer: end }) : null
}

/** W3 trial. Take only the primary from a resolved ordinary C503 disk.
 * Never carry planets from that disk into the altered potential. */
export function proposeBinary(disk: ReturnType<typeof formSystem>, random: Random) {
  const star = disk.system.star
  if (
    disk.estimates.origin !== 'generated' ||
    disk.startId !== null ||
    !star.id.startsWith('gen/1/')
  )
    throw new RangeError('Expected a generated, non-home formation')
  const id = star.id + '/binary'
  const stream = random.fork('companions/1/' + star.id)
  const primary = dwarf(star.id, star.mass, star.temperature)
  const floor = Math.max(star.mass / 8, 0.08 * solarMass)
  const mass = floor + stream.fork('mass').next() * (star.mass - floor)
  const secondary = dwarf(id + '/b', mass, kelvin(mass / solarMass))
  const f = mass / (star.mass + mass)
  const combinedMu = primary.mu + secondary.mu
  const lobeA = lobeFraction(star.mass / mass)
  const lobeB = lobeFraction(mass / star.mass)
  const detached = 1.5 * Math.max(primary.radius / lobeA, secondary.radius / lobeB)
  const size = stream.fork('size')
  const q = detached * (1 << Math.floor(13 * size.next())) * (1 + size.next())
  const e = q < 0.1 * au ? 0 : 0.7 * size.next()
  const a = q / (1 - e)
  const angles = stream.fork('angles')
  const orbit: Elements = Object.freeze({
    periapsis: q,
    eccentricity: e,
    inclination: Math.PI * angles.next(),
    ascendingNode: turn * angles.next(),
    argumentOfPeriapsis: turn * angles.next(),
    meanAnomaly: turn * angles.next(),
    epoch: 0,
  })
  const limits = stabilityLimits(f, e)
  // Open intervals for circular, coplanar, prograde test particles. Allow
  // for both masses at the nearest possible distance from the outer disk.
  const far = a * (1 + e)
  const zones = Object.freeze({
    primary: zone(primary.id, 1.2 * primary.roche, 0.8 * limits.primary * a),
    secondary: zone(secondary.id, 1.2 * secondary.roche, 0.8 * limits.secondary * a),
    both: zone(
      id,
      1.2 * Math.max(limits.both * a, (1 - f) * far + roche(star.mass + mass)),
      100 * au,
    ),
  })
  return Object.freeze({
    origin: 'synthetic',
    id,
    anchor: star.position,
    primary,
    secondary,
    orbit,
    combinedMu,
    period: turn * Math.sqrt((a * a * a) / combinedMu),
    lobeMinima: Object.freeze({ primary: q * lobeA, secondary: q * lobeB }),
    zones,
    stats: Object.freeze({ zones: Object.values(zones).filter(Boolean).length, massFraction: f }),
  })
}

const state = (): State => ({ position: { x: 0, y: 0, z: 0 }, velocity: { x: 0, y: 0, z: 0 } })
function scale(v: Vec3, k: number, out: Vec3) {
  out.x = k * v.x
  out.y = k * v.y
  out.z = k * v.z
}

/** Inject W4 propagate. One sampler per tree. Returned states are borrowed
 * barycentric offsets in parallel inertial axes, never added to anchor. */
export function createBinarySampler(
  pair: ReturnType<typeof proposeBinary>,
  propagate: (orbit: Elements, mu: number, time: number, out: State) => void,
) {
  const relative = state()
  const primary = state()
  const secondary = state()
  const f = pair.secondary.mass / (pair.primary.mass + pair.secondary.mass)
  function sample(time: number) {
    propagate(pair.orbit, pair.combinedMu, time, relative)
    scale(relative.position, -f, primary.position)
    scale(relative.velocity, -f, primary.velocity)
    scale(relative.position, 1 - f, secondary.position)
    scale(relative.velocity, 1 - f, secondary.velocity)
  }
  sample(0)
  return { primary, secondary, sample }
}
