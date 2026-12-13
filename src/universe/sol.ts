import type { Body, StarSystem } from '../core/contracts'
import { j2000 } from './data/j2000'
import { atmospheres, profiles, rings } from './data/profiles'
import { validateSol } from './solValidation'

const G = 6.6743e-11
const au = 149597870700

function body([
  name,
  parentId,
  mu,
  [x, y, z, primeMeridian, spinRate],
  elements,
]: (typeof j2000)[number]): Body {
  const [kind, radiusKm, temperature, color, composition] = profiles[name]
  const atmosphere = atmospheres[name]
  const annulus = rings[name]
  let orbit = null
  if (elements) {
    const [periapsis, eccentricity, inclination, ascendingNode, argumentOfPeriapsis, meanAnomaly] =
      elements
    orbit = {
      periapsis,
      eccentricity,
      inclination,
      ascendingNode,
      argumentOfPeriapsis,
      meanAnomaly,
      epoch: 0,
    }
  }
  return {
    id: name.toLowerCase(),
    name,
    kind,
    parentId,
    radius: radiusKm * 1000,
    mass: mu / G,
    mu,
    orbit,
    pole: { x, y, z },
    primeMeridian,
    spinRate,
    temperature,
    color,
    composition,
    ...(atmosphere && { atmosphere: { ...atmosphere } }),
    ...(annulus && { rings: [annulus[0], annulus[1]] as const }),
    ...(name === 'Hyperion' && { features: ['Chaotic rotation approximated by a 13-day roll'] }),
  }
}

/** A fresh, parent-first J2000 snapshot. No runtime data fetch or shared mutable records. */
export function solarSystem(): StarSystem {
  const sun = body(j2000[0])
  const system: StarSystem = {
    star: {
      id: sun.id,
      name: sun.name,
      mass: sun.mass,
      temperature: sun.temperature,
      position: { x: 0, y: 0, z: 0 },
      spectralClass: 'G2V',
      absoluteMagnitude: 4.83,
    },
    bodies: [sun, ...j2000.slice(1).map(body)],
    companions: [],
    belt: {
      parentId: sun.id,
      inner: 2 * au,
      outer: 3.2 * au,
      inclinationRms: (11.69 * Math.PI) / 180,
    },
  }
  validateSol(system)
  return system
}
