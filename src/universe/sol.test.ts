import { expect, it } from 'vitest'
import { bodyRotation } from '../core'
import type { Body, State } from '../core/contracts'
import { propagate } from '../physics'
import { references } from './data/references'
import { solarSystem } from './index'
import { validateSol } from './solValidation'

const system = solarSystem()
const bodies = system.bodies

function find(id: string): Body {
  const body = bodies.find((b) => b.id === id)
  if (!body) throw new Error(id)
  return body
}

it('returns independent snapshots in a stable, parent-first order', () => {
  const families = {
    sun: 'mercury venus earth mars jupiter saturn uranus neptune pluto',
    earth: 'moon',
    mars: 'phobos deimos',
    jupiter: 'io europa ganymede callisto',
    saturn: 'mimas enceladus tethys dione rhea titan hyperion iapetus phoebe',
    uranus: 'ariel umbriel titania oberon miranda',
    neptune: 'triton',
    pluto: 'charon',
  }
  expect(bodies).toHaveLength(33)
  expect(bodies[0]).toMatchObject({ id: 'sun', parentId: null, orbit: null, kind: 'star' })
  expect(find('sun').mu).toBe(1.3271244004127942e20)
  expect(references.map(([id]) => id)).toEqual(bodies.slice(1).map((b) => b.id))
  for (const [parent, children] of Object.entries(families)) {
    const family = bodies.filter((b) => b.parentId === parent)
    expect(family.map((b) => b.id)).toEqual(children.split(' '))
    for (const b of family) expect(bodies.indexOf(b)).toBeGreaterThan(bodies.indexOf(find(parent)))
  }
  const next = solarSystem()
  expect(next).toEqual(system)
  const records = (value: unknown): object[] =>
    typeof value === 'object' && value ? [value, ...Object.values(value).flatMap(records)] : []
  const original = new Set(records(system))
  expect(records(next).some((record) => original.has(record))).toBe(false)
})

it('keeps the annulus between Mars and Jupiter and separates gas shells from rings', () => {
  expect(system.belt).toMatchObject({ parentId: 'sun', inner: 299195741400, outer: 478713186240 })
  expect(system.belt?.inclinationRms).toBeCloseTo(0.204, 3)
  expect(bodies.filter((b) => b.rings).map((b) => b.id)).toEqual([
    'jupiter',
    'saturn',
    'uranus',
    'neptune',
  ])
  for (const b of bodies) {
    if (b.rings) expect(b.rings[0]).toBeGreaterThan(b.radius + (b.atmosphere?.top ?? 0))
    expect(b.temperature).toBeGreaterThan(30)
    expect(b.temperature).toBeLessThan(6000)
    expect(Math.abs(b.spinRate)).toBeLessThan(0.001)
    expect(Math.hypot(b.pole.x, b.pole.y, b.pole.z)).toBeCloseTo(1, 12)
  }
  expect(find('earth').atmosphere).toMatchObject({ density: 1.225, pressure: 101325 })
  expect(find('titan').atmosphere?.pressure).toBeGreaterThan(140000)
  expect(find('moon').atmosphere).toBeUndefined()
})

it('rejects broken hierarchy, units, geometry and nonfinite data', () => {
  const earth = find('earth')
  const corrupt = (changes: Partial<Body>) => () =>
    validateSol({
      ...system,
      bodies: bodies.map((b) => (b === earth ? { ...b, ...changes } : b)),
    })
  expect(corrupt({ parentId: 'moon' })).toThrow(/hierarchy/)
  expect(corrupt({ parentId: null })).toThrow(/hierarchy/)
  expect(corrupt({ radius: 6371 })).toThrow(/physical/)
  expect(corrupt({ mu: Infinity })).toThrow(/physical/)
  expect(corrupt({ pole: { x: 0, y: 0, z: -1 } })).toThrow(/rotation/)
  expect(corrupt({ rings: [1, 2] })).toThrow(/rings/)
  expect(corrupt({ orbit: { ...earth.orbit!, eccentricity: 1 } })).toThrow(/orbit/)
  expect(corrupt({ atmosphere: { ...earth.atmosphere!, top: NaN } })).toThrow(/atmosphere/)
  expect(() => validateSol({ ...system, bodies: [...bodies, earth] })).toThrow(/identity/)
  expect(() => validateSol({ ...system, bodies: bodies.slice(0, -1) })).toThrow(/incomplete/)
  const belt = { ...system.belt!, parentId: 'unknown' }
  expect(() => validateSol({ ...system, belt })).toThrow(/belt/)
})

const turn = 2 * Math.PI
const year = 365.25 * 86400

function meanMotion(b: Body): number {
  const { periapsis, eccentricity } = b.orbit!
  const a = periapsis / (1 - eccentricity)
  return Math.sqrt((find(b.parentId!).mu + b.mu) / a ** 3)
}

function sample(b: Body, seconds: number): State {
  const state = { position: { x: 0, y: 0, z: 0 }, velocity: { x: 0, y: 0, z: 0 } }
  propagate(b.orbit!, find(b.parentId!).mu + b.mu, seconds, state)
  return state
}

it.each(references)(
  '%s retains epoch position and velocity direction at the mean period',
  (id, days, gm, r, v) => {
    const b = find(id)
    expect(Math.abs(b.mu / (gm * 1e9) - 1)).toBeLessThan(1e-11)
    expect(Math.abs(turn / meanMotion(b) / (days * 86400) - 1)).toBeLessThan(1e-7)

    const { position: p, velocity: u } = sample(b, 0)
    expect(Math.hypot(p.x - r[0], p.y - r[1], p.z - r[2])).toBeLessThan(0.02)
    const ratio = Math.hypot(u.x, u.y, u.z) / Math.hypot(...v)
    expect(Math.abs(ratio - 1)).toBeLessThan(0.0042)
    expect(Math.hypot(u.x - ratio * v[0], u.y - ratio * v[1], u.z - ratio * v[2])).toBeLessThan(
      1e-6,
    )
  },
)

// Rounded physical references in SI. Gravity and escape here use spherical mean radii.
it.each([
  ['sun', 1.9884e30, 274, 617700, 25.38],
  ['venus', 4.8673e24, 8.87, 10360, -243.018],
  ['earth', 5.9722e24, 9.82, 11190, 0.99727],
  ['moon', 7.346e22, 1.62, 2380, 27.322],
  ['mars', 6.417e23, 3.73, 5030, 1.02596],
  ['jupiter', 1.8981e27, 25.92, 60200, 0.41354],
  ['titan', 1.345e23, 1.354, 2640, 15.945],
  ['uranus', 8.681e25, 9.01, 21380, -0.71833],
  ['pluto', 1.3025e22, 0.616, 1210, -6.3872],
] as const)(
  '%s has the expected mass, surface gravity, escape speed and signed day',
  (id, mass, g, escape, day) => {
    const b = find(id)
    expect(Math.abs(b.mass / mass - 1)).toBeLessThan(0.001)
    expect(Math.abs(b.mu / b.radius ** 2 / g - 1)).toBeLessThan(0.005)
    expect(Math.abs(Math.sqrt((2 * b.mu) / b.radius) / escape - 1)).toBeLessThan(0.005)
    expect(Math.abs((2 * Math.PI) / b.spinRate / (day * 86400) - 1)).toBeLessThan(0.001)
  },
)

function orientation(b: Body, time: number) {
  const q = { x: 0, y: 0, z: 0, w: 0 }
  bodyRotation(b, time, q)
  const { x, y, z, w } = q
  // First two columns of the body-to-ecliptic matrix.
  return {
    prime: [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w)],
    east: [2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w)],
  } as const
}

function parentLongitude(b: Body, time: number): number {
  const p = sample(b, time).position
  const { prime, east } = orientation(b, time)
  const project = ([x, y, z]: typeof prime) => -(x * p.x + y * p.y + z * p.z)
  return Math.atan2(project(east), project(prime))
}

const synchronous = bodies.filter(
  (b) => b.parentId && b.parentId !== 'sun' && b.id !== 'hyperion' && b.id !== 'phoebe',
)

it.each(synchronous)(
  '$name repeats its sub-parent longitude after a century of whole orbits',
  (b) => {
    const n = meanMotion(b)
    const { ascendingNode: node, inclination: i } = b.orbit!
    const { x, y, z } = b.pole
    const alignment = (x * Math.sin(node) - y * Math.cos(node)) * Math.sin(i) + z * Math.cos(i)
    // The Moon has the largest spin tilt to its orbit, about 6.81°.
    expect(alignment * Math.sign(b.spinRate)).toBeGreaterThan(Math.cos((7 * turn) / 360))
    // Unwrapped mean drift detects even a full extra spin per orbit.
    expect(Math.abs(Math.abs(b.spinRate) - n) * year).toBeLessThan(1e-10)
    const period = turn / n
    const elapsed = Math.round((100 * year) / period) * period
    for (const phase of [0, 0.25, 0.5, 0.75]) {
      const t = phase * period
      const delta = parentLongitude(b, t + elapsed) - parentLongitude(b, t)
      expect(Math.abs(Math.sin(delta / 2))).toBeLessThan(1e-8)
    }
  },
)

it('retains optical libration, mutual Pluto locking and asynchronous spins', () => {
  expect(synchronous).toHaveLength(21)
  const moon = find('moon')
  const angles = Array.from({ length: 64 }, (_, i) =>
    parentLongitude(moon, (i * turn) / (64 * meanMotion(moon))),
  )
  const swing = ((Math.max(...angles) - Math.min(...angles)) * 360) / turn
  expect(swing).toBeGreaterThan(12)
  expect(swing).toBeLessThan(14)
  expect(find('pluto').spinRate).toBe(find('charon').spinRate)
  expect(turn / find('hyperion').spinRate / 86400).toBeCloseTo(13)
  expect(find('hyperion').features?.[0]).toMatch(/chaotic/i)
  expect(turn / find('phoebe').spinRate / 86400).toBeCloseTo(0.386416, 5)
})

it('flips Pluto’s pole and spin sign together to preserve angular velocity', () => {
  // Unit normal of Horizons IAU_PLUTO equatorial site position cross velocity.
  const { pole, spinRate } = find('pluto')
  expect(pole.z).toBeGreaterThan(0)
  const sign = Math.sign(spinRate)
  expect(sign * pole.x).toBeCloseTo(-0.67796791, 8)
  expect(sign * pole.y).toBeCloseTo(0.624497538, 8)
  expect(sign * pole.z).toBeCloseTo(-0.38776583, 8)
})

// Horizons equatorial site rays. ITRF93 and lunar MEAN_ME need looser tolerances
// than sites that use the same IAU frames as the orientation kernel.
it.each([
  ['earth', 1128.806554, -5759.508647, 2496.895572, 1, 3e-5],
  ['moon', 1362.539222, 1076.937234, 47.453366, 1, 4e-5],
  ['pluto', -396.285377, -869.120019, -706.855843, -1, 1e-8],
  ['charon', 202.094537, 443.227073, 360.47685, -1, 1e-8],
  ['ariel', -531.5765, 144.233237, 185.203693, -1, 1e-8],
  ['triton', 739.417807, -518.237359, -1007.083962, -1, 1e-8],
  ['mars', -2400.211252, -2153.80117, 1065.003748, 1, 1e-8],
] as const)(
  '%s preserves the zero meridian and spin sense about a northern pole',
  (id, u, v, w, sign, tolerance) => {
    const b = find(id)
    expect(b.pole.z).toBeGreaterThan(0)
    expect(Math.sign(b.spinRate)).toBe(sign)
    const {
      prime: [x, y, z],
    } = orientation(b, 0)
    const length = Math.hypot(u, v, w)
    expect(Math.hypot(x - u / length, y - v / length, z - w / length)).toBeLessThan(tolerance)
  },
)
