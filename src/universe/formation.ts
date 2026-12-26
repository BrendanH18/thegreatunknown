import type { Body, Random, Star, StarSystem } from '../core/contracts'
import { address, sideMetres } from './starSchema'
import { candidate, fitsPlanet, G, turn, type Neighbour } from './planetary'

const solarMass = 1.3271244004127942e20 / G
const au = 149597870700

export class UnsupportedPrimary extends RangeError {}

// C303 ranges. Reject mismatched classes instead of extrapolating a dwarf.
function generated(star: Star) {
  const {
    spectralClass,
    mass,
    temperature,
    position: { x, y, z },
  } = star
  const bounds = (low: number, high: number, cool: number, hot: number) =>
    mass >= low * solarMass && mass <= high * solarMass && temperature >= cool && temperature <= hot
  if (!address(star.id).every((v, i) => v === Math.floor([x, y, z][i]! / sideMetres))) return false
  switch (spectralClass) {
    case 'M V':
      return bounds(0.08, 0.58, 2400, 3900)
    case 'K V':
      return bounds(0.58, 0.9, 3900, 5300)
    case 'G V':
      return bounds(0.9, 1.08, 5300, 6050)
    case 'F V':
      return bounds(1.08, 1.6, 6050, 7400)
    default:
      return false
  }
}

// Accept only resolved W3 objects. Reject projected saves as HYG input:
// those lack evidence for the spectral estimate and component selection.
export function observedDwarf(star: Star) {
  if (!/^[FGKM]\d(?:\.\d)?V$/.test(star.spectralClass)) return false
  if (!('hyg' in star && 'estimateBasis' in star && star.estimateBasis === 'spectrum')) return false
  const row = star.hyg
  return (
    !!row &&
    typeof row === 'object' &&
    'id' in row &&
    star.id === 'hyg/' + row.id &&
    'primary' in row &&
    row.primary === row.id &&
    'base' in row &&
    row.base === '' &&
    'component' in row &&
    row.component === 1 &&
    'spectrum' in row &&
    row.spectrum === star.spectralClass &&
    'magnitude' in row &&
    row.magnitude === star.absoluteMagnitude
  )
}

// Test the resolved record before generating any orbits. The atlas asks
// this once per row, including catalogue components with private evidence.
export function supportsPrimary(input: Star, start: boolean) {
  const {
    id,
    name,
    mass,
    temperature,
    spectralClass,
    absoluteMagnitude,
    position: { x, y, z },
  } = input
  const distance2 = (x * x + y * y + z * z) / (sideMetres * sideMetres)
  if (
    typeof id !== 'string' ||
    typeof name !== 'string' ||
    !name.trim() ||
    typeof spectralClass !== 'string' ||
    ![x, y, z, distance2, absoluteMagnitude, mass, temperature].every(Number.isFinite)
  ) {
    throw new RangeError('Invalid primary')
  }
  return /^hyg\/[1-9]\d{0,5}$/.test(id)
    ? !start &&
        distance2 > 0 &&
        distance2 <= 100 &&
        observedDwarf(input) &&
        mass >= 0.08 * solarMass &&
        mass <= 1.6 * solarMass &&
        temperature >= 2400 &&
        temperature <= 7400
    : distance2 > 100 && generated(input)
}

function primary(input: Star, start: boolean) {
  if (!supportsPrimary(input, start)) {
    throw new UnsupportedPrimary('Expected a resolved single FGKM dwarf')
  }
  const {
    id,
    name,
    mass,
    temperature,
    spectralClass,
    absoluteMagnitude,
    position: { x, y, z },
  } = input
  const m = mass / solarMass
  const hyg = id.startsWith('hyg/')
  const star = Object.freeze({
    id,
    name,
    position: Object.freeze({ x, y, z }),
    spectralClass,
    absoluteMagnitude,
    temperature,
    mass,
  })
  // Radius proxy, with a small floor correction at the hydrogen-burning end.
  const radii = m < 1 ? m + 0.03 * (1 - m) : 1 + 0.9 * (m - 1)
  const t = temperature / 5772
  const scale = radii * t * t
  const luminosity = scale * scale
  const body: Body = Object.freeze({
    id,
    name,
    kind: 'star',
    parentId: null,
    orbit: null,
    mass,
    mu: G * mass,
    radius: radii * 695700000,
    pole: Object.freeze({ x: 0, y: 0, z: 1 }),
    spinRate: turn / (25 * 86400),
    primeMeridian: 0,
    temperature,
    composition: 'Hydrogen and helium',
    color:
      temperature < 3900
        ? 0xffb380
        : temperature < 5300
          ? 0xffd3a6
          : temperature < 6050
            ? 0xfff3dd
            : 0xf4f5ff,
    features: Object.freeze([
      hyg ? 'HYG observation, estimated mass and temperature' : 'Synthetic dwarf',
      'Estimated radius, luminosity, lifetime and rotation',
    ]),
  })
  const unit = au * scale
  const estimates = Object.freeze({
    origin: hyg ? 'HYG' : 'generated',
    luminosityWatts: luminosity * 3.828e26,
    lifetimeSeconds: (1e10 * 31557600 * m) / luminosity,
    habitableInner: 0.99 * unit,
    habitableOuter: 1.7 * unit,
    frostLine: 2.7 * unit,
  })
  return { star, body, unit, estimates }
}

function generate(input: Star, random: Random, start: boolean) {
  const { star, body: root, unit, estimates } = primary(input, start)
  const key = star.id + (start ? '/start' : '/disk')
  const disk = random.fork('formation/1/' + key)
  const bodies: Body[] = [root]
  const orbits = []
  let planets = 0,
    moons = 0,
    rings = 0,
    rejected = 0
  let previous: Neighbour | undefined
  let distance = start ? 1.03 : 0.16 + disk.next() * 0.52
  const slots = 4 + Math.floor(disk.next() * 6)
  for (let i = 0; i < slots && distance < 45; i++, distance *= 1.55 + disk.next() * 0.8) {
    const starter = start && i === 0
    const id = key + '/p' + i
    const name = 'World ' + (i + 1)
    const stream = disk.fork(id)
    const planet = candidate(root, previous, stream, id, name, unit * distance, distance, starter)
    if (!planet) {
      if (starter) throw new RangeError('Invalid start orbit')
      rejected++
      continue
    }
    previous = planet
    planets++
    bodies.push(planet.body)
    orbits.push(planet.estimate)
    if (planet.body.rings) rings++
    if (starter) continue

    let inner: Neighbour | undefined
    const count = Math.floor(stream.next() * (planet.body.kind === 'gas' ? 4 : 3))
    let a = planet.body.radius * (6 + 7 * stream.next())
    for (let j = 0; j < count; j++, a *= 2 + stream.next()) {
      const satellite = id + '/m' + j
      const moon = candidate(
        planet.body,
        inner,
        stream.fork(satellite),
        satellite,
        name + ' ' + String.fromCharCode(97 + j),
        a,
        distance,
        false,
      )
      if (!moon || !fitsPlanet(planet, moon, root)) {
        rejected++
        continue
      }
      inner = moon
      moons++
      bodies.push(moon.body)
      orbits.push(moon.estimate)
    }
  }
  const system: StarSystem = Object.freeze({
    star,
    companions: Object.freeze([]),
    bodies: Object.freeze(bodies),
  })
  return Object.freeze({
    system,
    estimates,
    orbits: Object.freeze(orbits),
    startId: start ? bodies[1]!.id : null,
    stats: Object.freeze({ planets, moons, rings, rejected }),
  })
}

/** Internal W3 prototype. Resolve the primary via the universe's current cell index first. */
export function formSystem(star: Star, random: Random) {
  return generate(star, random, false)
}

/** Starter system for Unknown and assisted Sandbox, including later visits and archive checks. */
export function formUnknownStart(star: Star, random: Random) {
  return generate(star, random, true)
}
