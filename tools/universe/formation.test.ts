import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { expect, test } from 'vitest'
import type { Body, Star } from '../../src/core/contracts'
import { createRandom } from '../../src/core'
import { createEphemeris } from '../../src/physics'
import { decodeCatalogue } from '../../src/universe/catalogue'
import { formSystem, formUnknownStart } from '../../src/universe/formation'
import { solarSystem } from '../../src/universe/sol'

const sun = solarSystem().star
const au = 149597870700
const turn = 2 * Math.PI
const fixtures = [
  [0.08, 2400, 19, 'M V'],
  [0.18, 3200, 13, 'M V'],
  [0.58, 3900, 8.6, 'K V'],
  [1, 5772, 4.83, 'G V'],
  [1.6, 7400, 2.5, 'F V'],
] as const
const stars: Star[] = fixtures.map(([m, temperature, absoluteMagnitude, spectralClass], i) => ({
  id: 'gen/1/11,0,0/' + i,
  name: 'Fixture ' + i,
  position: { x: 1.05e18, y: 1, z: 2 },
  temperature,
  spectralClass,
  absoluteMagnitude,
  mass: m * sun.mass,
}))
const solar = stars[3]!

test('one solar mass proxy, isolated stream, immutable projection and stable slot identities', () => {
  const random = createRandom(7)
  const input = { ...solar, position: { ...solar.position } }
  const disk = formSystem(input, random)
  input.position.x = 0
  assert.deepEqual(disk.system.star, solar)
  assert.equal(disk.startId, null)
  assert.equal(disk.estimates.frostLine, 2.7 * au)
  assert.equal(disk.estimates.lifetimeSeconds, 31557600e10)
  assert.equal(disk.estimates.luminosityWatts, 3.828e26)
  assert.equal(disk.system.bodies[0]!.radius, 695700000)
  assert.equal(random.next(), createRandom(7).next())
  formUnknownStart(solar, random)
  assert.deepEqual(formSystem(solar, random), disk)
  assert.notDeepEqual(formSystem(solar, createRandom(8)), disk)
  const check = (v: unknown) => {
    if (v && typeof v === 'object') {
      assert(Object.isFrozen(v))
      Object.values(v).forEach(check)
    }
  }
  check(disk)
  for (const patch of [
    { id: 'sun' },
    { id: 'hyg/1' },
    { id: 'gen/1/11,0,0/640' },
    { id: 'gen/1/10,0,0/3' },
    { mass: NaN },
    { mass: 2 * sun.mass },
    { temperature: Infinity },
    { absoluteMagnitude: NaN },
    { spectralClass: 'K III' },
    { spectralClass: 'M V' },
    { spectralClass: 'D' },
    { spectralClass: 'G2V SB' },
    { position: { x: 0, y: 0, z: 0 } },
  ]) {
    expect(() => formSystem({ ...solar, ...patch }, random)).toThrow(RangeError)
  }
})

test('HYG single dwarf retains observed fields, no fabricated Sol, binary or Unknown start', async () => {
  const data = await readFile('public/catalogue/hyg-4.4.bin')
  const catalogue = await decodeCatalogue(Uint8Array.from(data).buffer, sun)
  const ran = catalogue.byId('hyg/16496')!
  const random = createRandom(4)
  const { system, estimates } = formSystem(ran, random)
  assert.equal(estimates.origin, 'HYG')
  assert.equal(Object.keys(system.star).length, 7)
  expect(ran).toMatchObject(system.star)
  assert.match(system.bodies[0]!.features![0]!, /estimated/)
  assert(system.bodies.slice(1).every((b) => b.features![0] === 'Fictional companion'))
  expect(() => formUnknownStart(ran, random)).toThrow(RangeError)
  for (const star of [
    sun,
    system.star,
    catalogue.byId('hyg/71456')!,
    catalogue.byId('hyg/118441')!,
  ])
    expect(() => formSystem(star, random)).toThrow(RangeError)
})

const axis = (b: Body) => b.orbit!.periapsis / (1 - b.orbit!.eccentricity)
const far = (b: Body) => axis(b) * (1 + b.orbit!.eccentricity)
const density = (b: Body) => b.mass / (((4 * Math.PI) / 3) * b.radius ** 3)
const roche = (parent: Body, rho: number) => 2.44 * parent.radius * Math.cbrt(density(parent) / rho)
const soi = (b: Body, parent: Body) => axis(b) * (b.mass / parent.mass) ** 0.4
const hill = (b: Body, parent: Body) => b.orbit!.periapsis * Math.cbrt(b.mass / (3 * parent.mass))
const near = (v: number, ref: number, tolerance = 1e-12) =>
  assert(Math.abs(v / ref - 1) < tolerance)
const angle = (x: number) => x >= 0 && x < turn

test('only the flexed inner moon has lava, without changing its parent or solar budget', () => {
  const a = formSystem(solar, createRandom(1))
  const molten = a.system.bodies.filter((b) => b.kind === 'lava')
  expect(molten.map((b) => b.id)).toEqual([solar.id + '/disk/p0/m0'])
  const moon = molten[0]!
  const parent = a.system.bodies.find((b) => b.id === moon.parentId)!
  expect(parent.kind).toBe('rocky')
  const forcing =
    moon.orbit!.eccentricity * (parent.mass / moon.mass) * (moon.radius / axis(moon)) ** 3
  expect(forcing).toBeGreaterThanOrEqual(1e-5)
  expect(moon.temperature).toBe(parent.temperature)
  expect(moon.features).toContain('Tidal activity inferred from orbit')
  expect(formSystem(solar, createRandom(1))).toEqual(a)
})

// Independent fractional powers and SI reconstruction, including every earlier sibling.
function inspect(result: ReturnType<typeof formSystem>) {
  const {
    system: { bodies, star },
    estimates,
    orbits,
    stats,
    startId,
  } = result
  const root = bodies[0]!
  const seen = new Map<string, Body>()
  const tree = createEphemeris(result.system)
  assert(root.id === star.id && root.mass === star.mass && !root.parentId && !root.orbit)
  assert(bodies.length === 1 + stats.planets + stats.moons && orbits.length === bodies.length - 1)
  near(
    estimates.luminosityWatts,
    4 * Math.PI * root.radius ** 2 * 5.670374419e-8 * root.temperature ** 4,
    0.001,
  )
  const unit = au * Math.sqrt(estimates.luminosityWatts / 3.828e26)
  near(estimates.habitableInner, unit * 0.99)
  near(estimates.habitableOuter, unit * 1.7)
  near(estimates.frostLine, unit * 2.7)
  near(
    estimates.lifetimeSeconds,
    (31557600e10 * (star.mass / sun.mass) * 3.828e26) / estimates.luminosityWatts,
  )
  let total = 0
  for (const [i, b] of bodies.entries()) {
    assert(!seen.has(b.id) && b.composition && b.temperature > 0)
    near(b.mu, 6.6743e-11 * b.mass)
    near(Math.hypot(b.pole.x, b.pole.y, b.pole.z), 1)
    assert(
      b.pole.z >= 0 &&
        angle(b.primeMeridian) &&
        b.spinRate > 0 &&
        b.spinRate ** 2 * b.radius ** 3 < b.mu,
    )
    seen.set(b.id, b)
    if (!i) continue
    const p = seen.get(b.parentId!)!
    const o = b.orbit!
    const row = orbits[i - 1]!
    assert(p && p !== b && row.id === b.id && b.id.startsWith(p.id + '/'))
    const a = axis(b)
    const limit = soi(b, p)
    const clearance = Math.min(limit, 0.3 * hill(b, p))
    const g = b.mu / b.radius ** 2
    total += b.mass
    assert(b.mass > 0 && b.mass <= p.mass * 0.001 && density(b) > 899 && density(b) < 6101)
    assert(
      o.epoch === 0 &&
        o.eccentricity >= 0 &&
        o.eccentricity < 0.056 &&
        o.inclination >= 0 &&
        o.inclination < 0.041,
    )
    assert(angle(o.meanAnomaly) && angle(o.ascendingNode) && angle(o.argumentOfPeriapsis))
    assert(
      o.periapsis > roche(p, density(b)) &&
        o.periapsis - limit > (p.rings?.[1] ?? p.radius + (p.atmosphere?.top ?? 0)),
    )
    assert(clearance > 1.5 * b.radius)
    near(row.period, turn * Math.sqrt(a ** 3 / (b.mu + p.mu)))
    if (p !== root || row.period < 30 * 86400) near(b.spinRate, turn / row.period)
    if (p !== root) assert(far(b) + limit < Math.min(soi(p, root), 0.3 * hill(p, root)))
    for (const other of seen.values()) {
      if (other === b || other.parentId !== p.id) continue
      const gap = o.periapsis - far(other)
      const mutual = (axis(other) + a) * 0.5 * Math.cbrt((other.mass + b.mass) / (3 * p.mass))
      assert(gap > 10 * mutual && gap > limit + soi(other, p))
    }
    const distance = p === root ? a : axis(p)
    const flux = estimates.luminosityWatts / (4 * Math.PI * distance ** 2)
    near(row.equilibrium, ((flux * (1 - row.albedo)) / (4 * 5.670374419e-8)) ** 0.25, 0.001)
    near(b.temperature, row.equilibrium + (b.kind === 'ocean' ? 33 : 0))
    assert(distance > estimates.frostLine === (b.kind === 'gas' || b.kind === 'ice'))
    if (b.atmosphere) {
      const atm = b.atmosphere
      near(atm.density * atm.scaleHeight * g, atm.pressure)
      assert(atm.scaleHeight > 0 && atm.top > atm.scaleHeight && b.radius + atm.top < clearance)
    }
    if (b.rings) {
      const [inner, outer] = b.rings
      assert(
        inner > b.radius + b.atmosphere!.top &&
          inner < outer &&
          outer < roche(b, 900) &&
          outer < clearance,
      )
    }
    if (startId === b.id) {
      assert(
        i === 1 &&
          b.kind === 'ocean' &&
          b.temperature > 273 &&
          b.temperature < 300 &&
          g > 8 &&
          g < 12,
      )
      assert(b.atmosphere!.top < 400000 && b.radius + 400000 < clearance && !b.rings)
      assert(o.periapsis > estimates.habitableInner && far(b) < estimates.habitableOuter)
    }
    near(tree.sources[i]!.soi, limit)
    const { position: r, velocity: v } = tree.frame(b.id)
    let E = o.meanAnomaly
    for (let n = 0; n < 12; n++) E = o.meanAnomaly + o.eccentricity * Math.sin(E)
    near(Math.hypot(r.x, r.y, r.z), a * (1 - o.eccentricity * Math.cos(E)))
    const radial = (r.x * v.x + r.y * v.y + r.z * v.z) / Math.sqrt(a * (p.mu + b.mu))
    assert(Math.abs(radial - o.eccentricity * Math.sin(E)) < 1e-12)
  }
  assert(total < root.mass * 0.01)
}

test('10,000 seeds over the dwarf range, normal and Unknown separately', () => {
  let planets = 0,
    moons = 0,
    rings = 0,
    dry = 0,
    rejected = 0,
    ms = 0
  for (let seed = 0; seed < 10000; seed++) {
    const star = stars[seed % stars.length]!
    const random = createRandom(seed)
    const before = performance.now()
    const disk = formSystem(star, random)
    const home = formUnknownStart(star, random)
    ms += performance.now() - before
    assert(disk.startId === null && home.startId === home.system.bodies[1]!.id)
    if (!disk.system.bodies.some((b) => b.kind === 'ocean')) dry++
    for (const result of [disk, home]) {
      inspect(result)
      planets += result.stats.planets
      moons += result.stats.moons
      rings += result.stats.rings
      rejected += result.stats.rejected
    }
  }
  console.log({ planets, moons, rings, dry, rejected, ms })
  assert(
    planets > 50000 && moons > 10000 && rings > 1000 && dry > 5000 && dry < 10000 && rejected > 0,
  )
}, 60000)
