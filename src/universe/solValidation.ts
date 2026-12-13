import type { Body, StarSystem } from '../core/contracts'
import { j2000 } from './data/j2000'

function requireData(valid: boolean, id: string, field: string): asserts valid {
  if (!valid) throw new RangeError(`Invalid Sol data for ${id} (${field})`)
}

function positive(...values: number[]): boolean {
  return values.every((value) => Number.isFinite(value) && value > 0)
}

function angle(value: number): boolean {
  return value >= 0 && value < 2 * Math.PI
}

/** Sol-specific checks on construction. A parent must already exist, ruling out cycles. */
export function validateSol({ star, bodies, belt, companions }: StarSystem): void {
  const sun = bodies[0]
  requireData(
    sun?.id === 'sun' &&
      sun.kind === 'star' &&
      sun.parentId === null &&
      sun.orbit === null &&
      companions.length === 0,
    'sun',
    'root',
  )
  requireData(
    star.id === sun.id &&
      star.name === sun.name &&
      star.mass === sun.mass &&
      star.temperature === sun.temperature &&
      star.position.x === 0 &&
      star.position.y === 0 &&
      star.position.z === 0 &&
      Number.isFinite(star.absoluteMagnitude) &&
      !!star.spectralClass,
    'sun',
    'stellar metadata',
  )
  requireData(
    !!belt &&
      belt.parentId === sun.id &&
      positive(belt.inner, belt.outer, belt.inclinationRms) &&
      belt.inner > sun.radius &&
      belt.outer > belt.inner &&
      belt.inclinationRms < Math.PI / 2,
    'sun',
    'belt',
  )

  const seen = new Map<string, Body>()
  for (const b of bodies) {
    const { id, orbit, pole, atmosphere, rings } = b
    requireData(!!id && !seen.has(id) && b.name.toLowerCase() === id, id, 'identity')
    const density = b.mass / ((4 / 3) * Math.PI * b.radius ** 3)
    requireData(
      positive(b.mu, b.mass, b.radius, b.temperature) &&
        density > 100 &&
        density < 10000 &&
        Math.abs((b.mass * 6.6743e-11) / b.mu - 1) < 1e-12,
      id,
      'physical parameters',
    )
    requireData(
      !!b.composition && Number.isInteger(b.color) && b.color >= 0 && b.color <= 0xffffff,
      id,
      'appearance',
    )
    requireData(
      pole.z >= 0 &&
        Math.abs(Math.hypot(pole.x, pole.y, pole.z) - 1) < 1e-12 &&
        angle(b.primeMeridian) &&
        positive(Math.abs(b.spinRate)),
      id,
      'rotation',
    )
    if (atmosphere) {
      requireData(
        positive(atmosphere.density, atmosphere.pressure, atmosphere.scaleHeight, atmosphere.top) &&
          atmosphere.top > atmosphere.scaleHeight &&
          !!atmosphere.composition,
        id,
        'atmosphere',
      )
    }
    if (rings) {
      requireData(positive(...rings) && b.radius < rings[0] && rings[0] < rings[1], id, 'rings')
    }
    if (id !== sun.id) {
      const parent = b.parentId && seen.get(b.parentId)
      requireData(!!parent && b.kind !== 'star' && !!orbit, id, 'hierarchy')
      requireData(
        orbit.epoch === 0 &&
          positive(orbit.periapsis) &&
          orbit.periapsis > parent.radius + b.radius &&
          orbit.eccentricity >= 0 &&
          orbit.eccentricity < 1 &&
          orbit.inclination >= 0 &&
          orbit.inclination <= Math.PI &&
          angle(orbit.ascendingNode) &&
          angle(orbit.argumentOfPeriapsis) &&
          angle(orbit.meanAnomaly),
        id,
        'orbit',
      )
    }
    seen.set(id, b)
  }
  requireData(seen.size === j2000.length, 'sun', 'incomplete catalogue')
  for (const [name, parent] of j2000) {
    requireData(seen.get(name.toLowerCase())?.parentId === parent, name, 'catalogue parent')
  }
}
