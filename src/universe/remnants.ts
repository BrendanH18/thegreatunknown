import type { Body, Random, Star, StarSystem } from '../core/contracts'
import { exceptionalPrimary, sigma } from './exceptionalPrimary'
import { G, turn, type Neighbour } from './planetary'

const au = 149597870700
const cube = (x: number) => x * x * x
const period = (a: number, mu: number) => turn * Math.sqrt(cube(a) / mu)
const parkingAltitude = 400000

// A test particle in the parent's equatorial plane. In a planetary
// frame, require room for the entire parking circle at every epoch.
function insertion(parent: Body, radius: number) {
  return Object.freeze({
    frameId: parent.id,
    period: period(radius, parent.mu),
    orbit: Object.freeze({
      periapsis: radius,
      eccentricity: 0,
      inclination: 0,
      ascendingNode: 0,
      argumentOfPeriapsis: 0,
      meanAnomaly: 0,
      epoch: 0,
    }),
  })
}

function diskPolicy(key: string, lifetime: number | null, draw: number) {
  if (key === 'BH') return 'No bound survivors assumed'
  if (key === 'O V' || (lifetime !== null && lifetime < 20e6 * 31557600))
    return 'Short formation window or disruptive wind'
  const chance =
    key === 'A V' ? 0.8 : key === 'K III' ? 0.55 : key === 'B V' ? 0.25 : key === 'D' ? 0.2 : 0.05
  return draw < chance ? null : 'No retained solids in this draw'
}

// Airless rocky survivors or reassembled cores only. No invented gas,
// oceans or climate. Equilibrium includes a 3 K background and absorbs
// 80% of an illustrative isotropic thermal + wind budget.
function solid(
  root: Body,
  previous: Neighbour | undefined,
  stream: Random,
  slot: number,
  a: number,
  floor: number,
  power: number,
) {
  const id = root.id + '/disk/p' + slot
  const radius = (0.4 + 0.9 * stream.next()) * 6371000
  const mass = ((4 * Math.PI) / 3) * cube(radius) * (3500 + 2500 * stream.next())
  const ratio = mass / root.mass
  const e = 0.08 * stream.next()
  const q = a * (1 - e)
  const apoapsis = a * (1 + e)
  const parking = radius + parkingAltitude
  if (apoapsis > 120 * au) return 'Outside disk'
  if (q - parking <= floor) return 'Irradiation or cleared zone'
  if (cube((2.44 * radius) / q) >= ratio) return 'Fluid disruption'
  // At 2.5% of periapsis Hill, leading radial tide / local gravity
  // is only (2/3) * 0.025³. Also require less than 25% of Laplace SOI.
  const f = (4 * parking) / a
  if (cube(parking / (0.025 * q)) >= ratio / 3 || f * f * cube(f) >= ratio * ratio)
    return 'Tidal or SOI limit'
  if (
    previous &&
    cube((q - previous.apoapsis) / (5 * (previous.a + a))) <=
      (mass + previous.body.mass) / (3 * root.mass)
  )
    return 'Ten mutual Hill radii'
  const mu = G * mass
  const seconds = period(a, root.mu + mu)
  const temperature = Math.sqrt(Math.sqrt(81 + (0.8 * power) / (16 * Math.PI * sigma * a * a)))
  const body: Body = Object.freeze({
    id,
    name: 'Core ' + (slot + 1),
    parentId: root.id,
    kind: 'rocky',
    radius,
    mass,
    mu,
    orbit: Object.freeze({
      periapsis: q,
      eccentricity: e,
      inclination: 0.02 * stream.next(),
      ascendingNode: turn * stream.next(),
      argumentOfPeriapsis: turn * stream.next(),
      meanAnomaly: turn * stream.next(),
      epoch: 0,
    }),
    temperature,
    composition: 'Silicate and metal',
    color: 0xb19b8d,
    pole: Object.freeze({ x: 0, y: 0, z: 1 }),
    spinRate: turn / (seconds < 30 * 86400 ? seconds : (15 + 36 * stream.next()) * 3600),
    primeMeridian: turn * stream.next(),
    features: Object.freeze([
      'Fictional stripped core',
      'Mean-distance equilibrium estimate, no atmosphere or tidal evolution',
    ]),
  })
  return { body, a, apoapsis }
}

/** Private C1003 trial on a resolved single generated star and universe root. */
export function formExceptional(input: Star, random: Random) {
  const stream = random.fork('exceptional/1/' + input.id)
  const { star, root, profile } = exceptionalPrimary(input, stream)
  const { thermalWatts, windWatts, schwarzschildRadius, mainSequenceSeconds, beam } = profile
  const power = thermalWatts + windWatts
  // Bolometric design ceiling in W/m². Does not certify UV, particle
  // dose or protection against accretion. Never propagate near a horizon.
  const standOff = Math.max(
    10 * root.radius,
    200000 * schwarzschildRadius,
    0.05 * au,
    Math.sqrt(power / (4 * Math.PI * 1100)),
  )
  const key = star.spectralClass
  const floor = Math.max(standOff, key === 'D' ? 10 * au : key === 'K III' ? 2 * au : 0)
  // Reserve 0.04 rad around the equator for inclinations and parking.
  const blocked =
    beam && beam.tilt + beam.halfAngle + 0.04 >= Math.PI / 2
      ? 'Swept beam crosses arrival band'
      : standOff > 800 * au
        ? 'Beyond arrival limit'
        : null
  const empty = blocked ?? diskPolicy(key, mainSequenceSeconds, stream.next())
  const bodies = [root]
  const rejected: string[] = []
  if (!empty) {
    let previous: Neighbour | undefined
    let a = floor * (0.75 + 1.75 * stream.next())
    for (let i = 0; i < 3; i++, a *= 1.4 + stream.next()) {
      const trial = solid(root, previous, stream.fork('p' + i), i, a, floor, power)
      if (typeof trial === 'string') rejected.push(trial)
      else {
        bodies.push(trial.body)
        previous = trial
      }
    }
  }
  const system: StarSystem = Object.freeze({
    star,
    companions: Object.freeze([]),
    bodies: Object.freeze(bodies),
  })
  const target = bodies[1]
  return Object.freeze({
    system,
    profile,
    standOff,
    blocked,
    arrival: blocked
      ? null
      : target
        ? insertion(target, target.radius + parkingAltitude)
        : insertion(root, standOff),
    stats: Object.freeze({
      planets: bodies.length - 1,
      rejected: Object.freeze(rejected),
      disk: empty ?? (target ? 'Retained cores' : 'All slots refused'),
    }),
  })
}
