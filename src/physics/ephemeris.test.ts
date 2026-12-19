import { expect, it, vi } from 'vitest'
import { bodyRotation, relativeState } from '../core'
import type { Body, Elements, StarSystem, State, Vec3 } from '../core/contracts'
import * as conics from './conics'
import { createEphemeris, switchFrame } from './ephemeris'
import { createOrbitStepper } from './stepper'

const epoch = 17
const quarter = Math.PI / 2
const ly = 9_460_730_472_580_800
const zero = () => ({ x: 0, y: 0, z: 0 })
const empty = (): State => ({ position: zero(), velocity: zero() })

// Synthetic SI fixture. Choose GM sums and circular radii so that the
// orbital speeds are exactly 32 and 8 m/s. Choose separate mass ratios to
// catch substitutions between GM and mass in propagation and SOI estimates.
const sun: Body = {
  id: 'sun',
  name: 'Sun',
  parentId: null,
  kind: 'star',
  radius: 10,
  mu: 2 ** 20 - 1000,
  mass: 32768,
  orbit: null,
  pole: { x: 0, y: 0, z: 1 },
  spinRate: 0,
  primeMeridian: 0,
  temperature: 5000,
  composition: 'gas',
  color: 0xffffff,
}
const circle: Elements = {
  epoch,
  meanAnomaly: 0,
  periapsis: 1024,
  eccentricity: 0,
  inclination: 0,
  ascendingNode: 0,
  argumentOfPeriapsis: 0,
}
const earth: Body = {
  ...sun,
  id: 'earth',
  name: 'Earth',
  parentId: 'sun',
  kind: 'rocky',
  radius: 2,
  mu: 1000,
  mass: 32,
  orbit: circle,
  pole: { x: 1, y: 0, z: 0 },
  spinRate: -0.5,
}
const moon: Body = {
  ...earth,
  id: 'moon',
  name: 'Moon',
  parentId: 'earth',
  mu: 24,
  mass: 1,
  orbit: { ...circle, periapsis: 16, inclination: quarter },
}
const system: StarSystem = {
  star: {
    id: sun.id,
    name: sun.name,
    mass: sun.mass,
    temperature: sun.temperature,
    position: { x: 1000 * ly, y: -4 * ly, z: 3 * ly },
    spectralClass: 'G',
    absoluteMagnitude: 4,
  },
  bodies: [sun, earth, moon],
  companions: [],
  belt: { parentId: 'sun', inner: 2000, outer: 3000, inclinationRms: 0.1 },
}

function near(v: Vec3, x: number, y: number, z: number, tolerance = 1e-12) {
  expect(Math.hypot(v.x - x, v.y - y, v.z - z)).toBeLessThan(tolerance)
}

it('resolves stable identities, a fixed SI stellar offset and a separate zero galaxy', () => {
  const { sources, frame, sample } = createEphemeris(system)
  expect(sources.map((s) => s.body.id)).toEqual(['sun', 'earth', 'moon'])
  expect(sources[0]!.soi).toBe(Infinity)
  expect(sources[1]!.soi).toBeCloseTo(64, 12)
  expect(sources[2]!.soi).toBeCloseTo(4, 12)
  const galaxy = frame('galaxy')
  expect(galaxy).toEqual({ id: 'galaxy', parent: null, ...empty() })
  expect(frame('sun').parent).toBe(galaxy)
  expect(frame('earth').parent).toBe(frame('sun'))
  expect(frame('moon').parent).toBe(frame('earth'))
  const refs = sources.map((s) => [s.frame.position, s.frame.velocity])
  sample(1e9)
  expect(frame('sun').position).toEqual(system.star.position)
  expect(frame('sun').velocity).toEqual(zero())
  for (const [i, source] of sources.entries()) {
    expect(frame(source.body.id)).toBe(source.frame)
    expect(source.frame.id).toBe(source.body.id)
    expect(source.frame.position).toBe(refs[i]![0])
    expect(source.frame.velocity).toBe(refs[i]![1])
  }
  for (const id of ['', 'Moon', 'unknown', '__proto__', 'constructor', 'local/earth/1'])
    expect(() => frame(id)).toThrow(RangeError)
})

it('uses semimajor axis for eccentric Laplace spheres', () => {
  const eccentric = { ...earth, orbit: { ...circle, eccentricity: 0.75 } }
  const tree = createEphemeris({ ...system, bodies: [sun, eccentric] })
  expect(tree.sources[1]!.soi).toBeCloseTo(256, 11)
})

it('combines both GMs at each level and sums the Moon velocity only to the common ancestor', () => {
  const { frame, sample } = createEphemeris(system)
  const out = empty()
  for (const dt of [0, Math.PI, -Math.PI, 37, -epoch, 0]) {
    sample(epoch + dt)
    const c = Math.cos(dt / 32)
    const s = Math.sin(dt / 32)
    const u = Math.cos(dt / 2)
    const v = Math.sin(dt / 2)
    near(frame('earth').position, 1024 * c, 1024 * s, 0)
    near(frame('moon').position, 16 * u, 0, 16 * v)
    near(frame('moon').velocity, -8 * v, 0, 8 * u)
    relativeState(frame('moon'), frame('sun'), out)
    near(out.position, 1024 * c + 16 * u, 1024 * s, 16 * v)
    near(out.velocity, -32 * s - 8 * v, 32 * c, 8 * u)
  }
})

it('keeps the orbital axes inertial while the projected meridian spins retrograde', () => {
  const tree = createEphemeris(system)
  const q = { x: 0, y: 0, z: 0, w: 1 }
  for (const time of [0, Math.PI, -Math.PI]) {
    tree.sample(time)
    bodyRotation(tree.sources[1]!.body, time, q)
    const { x, y, z, w } = q
    // For pole +X the zero meridian is +Y. Rotate local +X and +Z.
    const ray = { x: 1 - 2 * (y * y + z * z), y: 2 * (x * y + w * z), z: 2 * (x * z - w * y) }
    const pole = { x: 2 * (x * z + w * y), y: 2 * (y * z - w * x), z: 1 - 2 * (x * x + y * y) }
    near(ray, 0, Math.cos(time / 2), -Math.sin(time / 2))
    near(pole, 1, 0, 0)
    near(
      tree.frame('moon').position,
      16 * Math.cos((time - epoch) / 2),
      0,
      16 * Math.sin((time - epoch) / 2),
    )
  }
})

it('re-expresses moving endpoints reversibly, in place or in separate caller storage', () => {
  const { sample, frame } = createEphemeris(system)
  const ship = { position: { x: 1e-6, y: 2, z: -3 }, velocity: { x: 2, y: 4, z: 1e-10 } }
  const before = structuredClone(ship)
  const out = empty()
  for (const dt of [0, Math.PI, 15, -200]) {
    sample(epoch + dt)
    const lunar = frame('moon')
    const planet = frame('earth')
    switchFrame(ship, lunar, planet, out)
    near(out.position, 16 * Math.cos(dt / 2) + 1e-6, 2, 16 * Math.sin(dt / 2) - 3)
    near(out.velocity, 2 - 8 * Math.sin(dt / 2), 4, 8 * Math.cos(dt / 2) + 1e-10)
    switchFrame(out, planet, lunar, out)
    near(out.position, 1e-6, 2, -3, 4e-15)
    near(out.velocity, 2, 4, 1e-10, 2e-15)
    switchFrame(ship, lunar, frame('sun'), out)
    switchFrame(out, frame('sun'), lunar, out)
    near(out.position, 1e-6, 2, -3)
    near(out.velocity, 2, 4, 1e-10)
    switchFrame(ship, lunar, lunar, out)
    expect(out).toEqual(ship)
    expect(ship).toEqual(before)
  }
  const other = createEphemeris(system)
  expect(() => switchFrame(ship, frame('moon'), other.frame('earth'), out)).toThrow(RangeError)
  expect(out).toEqual(ship)
  expect(() =>
    switchFrame(ship, frame('moon'), frame('sun'), { ...out, velocity: out.position }),
  ).toThrow(RangeError)
})

it('keeps simulation, presentation, predictions and catalogue disjoint across arbitrary seeks', () => {
  const sim = createEphemeris(system)
  const view = createEphemeris(system)
  const prediction = createEphemeris(system)
  const records = (value: unknown): object[] =>
    value && typeof value === 'object' ? [value, ...Object.values(value).flatMap(records)] : []
  const seen = new Set<object>()
  for (const tree of [system, sim, view, prediction]) {
    const objects = records(tree)
    expect(objects.some((record) => seen.has(record))).toBe(false)
    objects.forEach((record) => seen.add(record))
  }
  const initial = structuredClone(sim.sources)
  view.sample(0)
  expect(view.sources).toEqual(initial)
  sim.sample(epoch)
  const tick = structuredClone(sim.sources)
  view.sample(epoch - 0.005)
  const render = structuredClone(view.sources)
  prediction.sample(1e12)
  prediction.sample(-1e12)
  expect(sim.sources).toEqual(tick)
  expect(view.sources).toEqual(render)
  expect(view.sources).not.toEqual(tick)
  sim.sample(0)
  expect(sim.sources).toEqual(initial)
  expect(view.sources).toEqual(render)
})

it('cancels the shared moving parent between siblings without including its velocity', () => {
  // Both moons start on +X but move in perpendicular planes.
  const sibling = { ...moon, id: 'sibling', orbit: { ...circle, periapsis: 64 } }
  const { frame, sample } = createEphemeris({ ...system, bodies: [sun, earth, moon, sibling] })
  sample(epoch)
  const out = empty()
  switchFrame(empty(), frame('moon'), frame('sibling'), out)
  near(out.position, -48, 0, 0)
  near(out.velocity, 0, -4, 8)
})

it('preserves the whole previous stamp if any propagation fails', () => {
  const ancient = { ...moon, orbit: { ...moon.orbit!, epoch: -Number.MAX_VALUE } }
  const tree = createEphemeris({ ...system, bodies: [sun, earth, ancient] })
  tree.sample(123)
  const before = structuredClone(tree.sources)
  for (const t of [NaN, Infinity, -Infinity, Number.MAX_VALUE]) {
    expect(() => tree.sample(t)).toThrow(RangeError)
    expect(tree.sources).toEqual(before)
    tree.sample(123)
    expect(tree.sources).toEqual(before)
  }
  const single = createEphemeris({ ...system, bodies: [sun] })
  expect(() => single.sample(NaN)).toThrow(RangeError)
})

it('reuses only the last exact stamp of each tree and republishes into the same vectors', () => {
  const a = createEphemeris(system)
  const b = createEphemeris(system)
  const solve = vi.spyOn(conics, 'propagate')
  try {
    a.sample(epoch)
    const p = a.frame('moon').position
    const expected = { ...p }
    p.x = NaN
    b.sample(epoch + 1)
    a.sample(epoch)
    expect(solve).toHaveBeenCalledTimes(4)
    expect(a.frame('moon').position).toBe(p)
    expect(p).toEqual(expected)
    expect(b.frame('moon').position).not.toEqual(p)
    a.sample(epoch + 4e-15)
    expect(solve).toHaveBeenCalledTimes(6)
    a.sample(epoch)
    expect(solve).toHaveBeenCalledTimes(8)
    expect(p).toEqual(expected)
  } finally {
    solve.mockRestore()
  }
})

it('presents an exact live stamp privately and ignores partial or other flight solves', () => {
  const ancient = { ...moon, orbit: { ...moon.orbit!, epoch: -Number.MAX_VALUE } }
  const catalogue = { ...system, bodies: [sun, earth, ancient] }
  const flight = createOrbitStepper(catalogue, { height: () => 0 })
  const second = createOrbitStepper(catalogue, { height: () => 0 })
  const view = flight.presentation
  const solve = vi.spyOn(conics, 'propagate')
  try {
    flight.sample(epoch)
    const expected = structuredClone(flight.sources)
    const borrowed = flight.frame('moon').position
    borrowed.x = NaN
    view.sample(epoch)
    expect(solve).toHaveBeenCalledTimes(2)
    expect(view.sources).toStrictEqual(expected)
    expect(view.frame('moon').position).not.toBe(borrowed)
    expect(borrowed.x).toBeNaN()
    second.presentation.sample(epoch)
    expect(solve).toHaveBeenCalledTimes(4)
    view.sample(epoch + 4e-15)
    expect(solve).toHaveBeenCalledTimes(6)
    expect(() => flight.sample(Number.MAX_VALUE)).toThrow(RangeError)
    solve.mockClear()
    view.sample(epoch)
    expect(solve).toHaveBeenCalledTimes(2)
    expect(view.sources).toStrictEqual(expected)
    flight.sample(epoch + 10)
    expect(view.sources).toStrictEqual(expected)
  } finally {
    solve.mockRestore()
    flight.dispose()
    second.dispose()
  }
})

it('keeps force and encounter scratch local when a second flight runs inside a burn', () => {
  const surface = { height: () => 0 }
  const run = (time: number, nested?: () => void) => {
    const sim = createOrbitStepper(system, surface)
    const state = { position: { x: 8, y: 1, z: 2 }, velocity: { x: 1, y: 10, z: 0 } }
    const result = { frameId: '', seconds: 0, reason: 'normal' as const, rails: false }
    const burn = {
      active: true,
      accelerationAt(dt: number, out: Vec3) {
        if (dt > 0 && nested) {
          nested()
          nested = undefined
        }
        out.x = dt
        out.y = 1
        out.z = 0
      },
    }
    sim.advance(state, 'earth', burn, time, 1 / 60, false, result)
    sim.dispose()
    return { state, result }
  }
  const outer = run(epoch)
  const inner = run(epoch + 1)
  expect(outer.state).not.toEqual(inner.state)
  let other: ReturnType<typeof run> | undefined
  const actual = run(epoch, () => {
    other = run(epoch + 1)
  })
  expect(other).toEqual(inner)
  expect(actual).toEqual(outer)
})

it('rejects ambiguous roots, reserved IDs, missing or late parents and cycles', () => {
  for (const bodies of [
    [],
    [{ ...sun, id: 'wrong' }],
    [{ ...sun, kind: 'rocky' as const }],
    [{ ...sun, parentId: 'earth' }, earth],
    [{ ...sun, orbit: circle }],
    [sun, { ...earth, parentId: null, orbit: null }],
    [sun, earth, earth],
    [sun, moon],
    [sun, moon, earth],
    [sun, { ...earth, parentId: 'earth' }],
    [sun, { ...earth, parentId: 'moon' }, moon],
    [sun, { ...earth, kind: 'star' as const }],
    ...['galaxy', 'local/earth/0', '', ' '].map((id) => [sun, { ...earth, id }]),
  ])
    expect(() => createEphemeris({ ...system, bodies })).toThrow(RangeError)
  const belt = { ...system.belt!, parentId: 'galaxy' }
  expect(() => createEphemeris({ ...system, belt })).toThrow(RangeError)
  expect(() => createEphemeris({ ...system, companions: [system.star] })).toThrow(RangeError)
  const star = { ...system.star, position: { ...zero(), y: Infinity } }
  expect(() => createEphemeris({ ...system, star })).toThrow(RangeError)
})

it('rejects bad physical parameters and invalid or unrepresentable orbits on construction', () => {
  function invalid(change: Partial<Body>) {
    expect(() => createEphemeris({ ...system, bodies: [sun, { ...earth, ...change }] })).toThrow(
      RangeError,
    )
  }
  for (const key of ['radius', 'mass', 'mu'])
    for (const value of [0, -1, NaN, Infinity]) invalid({ [key]: value })
  invalid({ pole: zero() })
  invalid({ pole: { ...zero(), z: -1 } })
  invalid({ spinRate: NaN })
  invalid({ primeMeridian: Infinity })
  invalid({ orbit: null })
  for (const key of Object.keys(circle)) invalid({ orbit: { ...circle, [key]: NaN } })
  for (const eccentricity of [-1, 1, 2]) invalid({ orbit: { ...circle, eccentricity } })
  for (const periapsis of [0, sun.radius + earth.radius, 1e300])
    invalid({ orbit: { ...circle, periapsis } })
  const huge = { mu: Number.MAX_VALUE }
  const bodies = [
    { ...sun, ...huge },
    { ...earth, ...huge },
  ]
  expect(() => createEphemeris({ ...system, bodies })).toThrow(RangeError)
})
