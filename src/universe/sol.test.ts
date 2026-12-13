import { expect, it } from 'vitest'
import type { Body, Elements } from '../core/contracts'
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

it.each([
  ['mercury', 87.969, 0.001],
  ['earth', 365.256, 0.001],
  ['moon', 27.321582, 0.005],
  ['phobos', 0.31891, 0.001],
  ['io', 1.76914, 0.002],
  ['titan', 15.9454, 0.001],
  ['miranda', 1.41348, 0.001],
  ['triton', 5.87699, 0.001],
  ['charon', 6.38722, 0.001],
] as const)('%s has a plausible relative period', (id, days, tolerance) => {
  const b = find(id)
  const { periapsis, eccentricity } = b.orbit!
  const a = periapsis / (1 - eccentricity)
  const period = 2 * Math.PI * Math.sqrt(a ** 3 / (find(b.parentId!).mu + b.mu))
  expect(Math.abs(period / (days * 86400) - 1)).toBeLessThan(tolerance)
})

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

// Independent Horizons VECTORS at JD 2451545.0 TDB, rounded to 0.001 km.
function positionKm(o: Elements): number[] {
  const { sin, cos, sqrt } = Math
  const { eccentricity: e, inclination: i, ascendingNode: node, argumentOfPeriapsis: w } = o
  let E = o.meanAnomaly
  for (let n = 0; n < 12; ++n) E = o.meanAnomaly + e * sin(E)
  const a = o.periapsis / (1 - e) / 1000
  const x = a * (cos(E) - e)
  const y = a * sqrt(1 - e * e) * sin(E)
  const u = x * cos(w) - y * sin(w)
  const v = x * sin(w) + y * cos(w)
  return [
    u * cos(node) - v * cos(i) * sin(node),
    u * sin(node) + v * cos(i) * cos(node),
    v * sin(i),
  ]
}

it.each([
  ['earth', -26502576.89, 144693955.628, -170.433],
  ['moon', -291608.384, -274979.742, 36271.197],
  ['phobos', -1988.978, -9287.524, 558.161],
  ['io', 399714.236, 129266.651, 10663.256],
  ['titan', -946802.938, 766868.032, -302959.988],
  ['miranda', -104329.532, 4597.697, -77052.51],
  ['triton', -205696.474, 124061.524, 261000.774],
  ['charon', -6837.721, -14480.6, -11298.556],
] as const)('%s starts within a metre per axis of the reference position', (id, x, y, z) => {
  positionKm(find(id).orbit!).forEach((v, i) =>
    expect(Math.abs(v - [x, y, z][i]!)).toBeLessThan(0.001),
  )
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

// Horizons centre-to-site vectors at zero longitude and latitude. Earth uses ITRF93
// (true pole), hence a looser tolerance for our fixed mean pole.
it.each([
  ['earth', 1128.806554, -5759.508647, 2496.895572, 1, 3e-5],
  ['pluto', -396.285377, -869.120019, -706.855843, -1, 1e-8],
  ['triton', 739.417807, -518.237359, -1007.083962, -1, 1e-8],
  ['mars', -2400.211252, -2153.80117, 1065.003748, 1, 1e-8],
] as const)(
  '%s preserves the zero meridian and spin sense about a northern pole',
  (id, u, v, w, sign, tolerance) => {
    const {
      pole: { x, y, z },
      primeMeridian,
      spinRate,
    } = find(id)
    expect(z).toBeGreaterThan(0)
    expect(Math.sign(spinRate)).toBe(sign)
    const length = Math.hypot(u, v, w)
    expect(Math.abs(x * u + y * v + z * w) / length).toBeLessThan(tolerance)
    const projected = Math.hypot(1 - x * x, x * y, x * z)
    const c = ((1 - x * x) * u - x * y * v - x * z * w) / (projected * length)
    const s = (z * v - y * w) / (projected * length)
    expect(Math.hypot(c - Math.cos(primeMeridian), s - Math.sin(primeMeridian))).toBeLessThan(
      tolerance,
    )
  },
)
