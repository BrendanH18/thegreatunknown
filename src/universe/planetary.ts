import type { Body, Random } from '../core/contracts'

export const G = 6.6743e-11
export const turn = 2 * Math.PI
const cube = (x: number) => x * x * x
const square = (x: number) => x * x
const earth = 6371000

// Compare powers directly so even admission at a boundary needs no pow/cbrt.
// Laplace SOI = a (m/M)^(2/5). Require clearance for the whole satellite
// system, also inside 30% of the planet's Hill radius at periapsis.
function inside(a: number, q: number, ratio: number, extent: number) {
  const f = extent / a
  return square(f) * cube(f) < square(ratio) && cube(extent / (0.3 * q)) < ratio / 3
}

const materials = {
  rocky: ['Iron core and silicate mantle', 0xb39b86, 0.18],
  lava: ['Basalt crust with active lava fissures', 0x8e5844, 0.18],
  ocean: ['Silicate crust and surface water', 0x5089ab, 0.3],
  ice: ['Rock and water ice', 0xb1cbd6, 0.52],
  gas: ['Hydrogen and helium over a dense core', 0xd5b389, 0.4],
} as const

function air(g: number, temperature: number, giant: boolean) {
  // Cloud reference level on giants, ground level on terrestrial worlds.
  const pressure = 100000
  const specificGasConstant = 8.31446 / (giant ? 0.0023 : 0.029)
  const scaleHeight = (specificGasConstant * temperature) / g
  return Object.freeze({
    pressure,
    scaleHeight,
    top: 12 * scaleHeight,
    density: pressure / (g * scaleHeight),
    composition: giant ? 'Hydrogen and helium' : 'Nitrogen and oxygen',
  })
}

export interface Neighbour {
  a: number
  apoapsis: number
  body: Body
}

export function candidate(
  parent: Body,
  previous: Neighbour | undefined,
  random: Random,
  id: string,
  name: string,
  a: number,
  fluxDistance: number,
  starter: boolean,
) {
  const moon = parent.kind !== 'star'
  const cold = fluxDistance > 2.7
  const giant = !moon && cold && random.next() < 0.45
  const wet = starter || (!moon && fluxDistance >= 1 && fluxDistance < 1.09 && random.next() < 0.5)
  const base = giant ? 'gas' : cold ? 'ice' : wet ? 'ocean' : 'rocky'
  const radius = moon
    ? parent.radius * (0.02 + random.next() * 0.055)
    : earth *
      (giant
        ? 4 + 7 * random.next()
        : wet
          ? 0.95 + 0.1 * random.next()
          : 0.4 + 1.25 * random.next())
  const density = giant
    ? 900 + 700 * random.next()
    : cold
      ? 1800 + 1000 * random.next()
      : wet
        ? 5400
        : 3800 + 2300 * random.next()
  const mass = (4 / 3) * Math.PI * cube(radius) * density
  const ratio = mass / parent.mass
  const e = random.next() * (moon || wet ? 0.008 : 0.055)
  const q = a * (1 - e)
  const apoapsis = a * (1 + e)
  // Fluid Roche distance 2.44 R_child (M_parent/m_child)^(1/3).
  if (
    ratio > 0.001 ||
    q <= (parent.rings?.[1] ?? parent.radius) + radius ||
    cube((2.44 * radius) / q) >= ratio ||
    !inside(a, q, ratio, 1.5 * radius)
  )
    return
  if (previous) {
    // Leave ten mutual Hill radii even at opposing apsides.
    const gap = q - previous.apoapsis
    const combined = (mass + previous.body.mass) / (3 * parent.mass)
    if (gap <= 0 || cube(gap / (5 * (a + previous.a))) <= combined) return
  }

  const mu = G * mass
  const period = turn * Math.sqrt(cube(a) / (parent.mu + mu))
  // A dimensionless proxy for the changing tide relative to self-gravity.
  // This selects local fissures on synthetic moons, without replacing the
  // irradiation temperature with a fictional global magma temperature.
  const flexed = moon && base === 'rocky' && e * cube(radius / a) >= 1e-5 * ratio
  const kind = flexed ? 'lava' : base
  const [composition, color, albedo] = materials[kind]
  const equilibrium = 278.3 * Math.sqrt(Math.sqrt(1 - albedo) / fluxDistance)
  const temperature = equilibrium + (wet ? 33 : 0)
  const atmosphere = giant || wet ? air(mu / square(radius), temperature, giant) : undefined
  const locked = moon || period < 30 * 86400
  const tilt = locked ? 0 : 0.45 * random.next()
  const orbit = Object.freeze({
    periapsis: q,
    eccentricity: e,
    inclination: random.next() * (moon ? 0.01 : 0.04),
    ascendingNode: turn * random.next(),
    argumentOfPeriapsis: turn * random.next(),
    meanAnomaly: turn * random.next(),
    epoch: 0,
  })
  // Ice fragments (900 kg/m³), inside their disruption limit. No ring
  // mass in the conics. Skip where atmosphere or stellar tides crowd them.
  const outer = 2.15 * radius
  const ringed =
    giant &&
    equilibrium < 135 &&
    random.next() < 0.4 &&
    (atmosphere?.top ?? 0) < 0.35 * radius &&
    inside(a, q, ratio, outer)
  const body: Body = Object.freeze({
    id,
    name,
    parentId: parent.id,
    kind,
    radius,
    mass,
    mu,
    orbit,
    pole: Object.freeze({ x: tilt, y: 0, z: Math.sqrt(1 - square(tilt)) }),
    spinRate:
      turn / (locked ? period : 3600 * (giant ? 10 + 7 * random.next() : 14 + 40 * random.next())),
    primeMeridian: turn * random.next(),
    temperature,
    composition,
    color,
    features: Object.freeze(
      starter
        ? ['Fictional Unknown start world']
        : flexed
          ? ['Fictional companion', 'Tidal activity inferred from orbit']
          : ['Fictional companion'],
    ),
    ...(atmosphere && { atmosphere }),
    ...(ringed && { rings: Object.freeze([1.35 * radius, outer] as const) }),
  })
  return { a, apoapsis, body, estimate: Object.freeze({ id, period, albedo, equilibrium }) }
}

export function fitsPlanet(planet: Neighbour, moon: Neighbour, star: Body) {
  // Reserve even the moon's apoapsis SOI (upper bound for ratio <= 0.001).
  return inside(
    planet.a,
    planet.body.orbit!.periapsis,
    planet.body.mass / star.mass,
    1.07 * moon.apoapsis,
  )
}
