import { Vector3 } from 'three/webgpu'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { createRandom, relativeState } from '../../src/core'
import type { Destination, StarSystem, StepResult, Voyage } from '../../src/core/contracts'
import { arrivalTime } from '../../src/flight/arrival'
import { checkOrbit, flightSurface, insertion } from '../../src/flight/journeyOrbit'
import { createTicks } from '../../src/flight/ticks'
import { createEphemeris, createForecast, createOrbitStepper } from '../../src/physics'
import { createCompactEphemeris, switchFrame } from '../../src/physics/ephemeris'
import { createPilot } from '../../src/ship'
import { createVoyage } from '../../src/universe'
import { starsJob } from '../../src/universe/stars.worker'

const id = 'gen/1/11,0,1/1'
const child = id + '/binary/b'
const surface = flightSurface(0)
const idle = { active: false, accelerationAt() {} }
const result = (): StepResult => ({ seconds: 0, frameId: '', reason: 'normal', rails: false })
const state = () => ({ position: new Vector3(), velocity: new Vector3() })
let voyage: Voyage
let destination: Destination
let system: StarSystem

beforeAll(async () => {
  voyage = await createVoyage(
    'sandbox',
    0,
    createRandom(0),
    { submit: async (job) => starsJob(job), stats: () => ({}), dispose() {} },
    new AbortController().signal,
  )
  destination = (await voyage.resolve(id))!
  system = voyage.system(destination.star)
  expect(system.companions.map((s) => s.id)).toEqual([child])
})

afterAll(() => voyage.dispose())

it('keeps the galaxy anchor fixed while both stars move under their combined GM', () => {
  const tree = createEphemeris(system)
  const a = tree.sources[0]!
  const b = tree.sources.at(-1)!
  const o = b.body.orbit!
  const axis = o.periapsis / (1 - o.eccentricity)
  const mu = a.body.mu + b.body.mu
  const n = Math.sqrt(mu / axis ** 3)
  const f = b.body.mass / (a.body.mass + b.body.mass)
  const anchor = new Vector3().copy(system.star.position)
  expect(a.frame.parent).toBe(tree.frame('galaxy'))
  expect(b.frame.parent).toBe(a.frame)
  expect(b.soi).toBeGreaterThan(b.body.radius)
  expect(b.soi).toBeLessThan(0.28 * o.periapsis)
  let maxAnchorError = 0
  let maxAxisError = 0
  for (const phase of [0, 0.25, 0.5, 0.75, 1]) {
    tree.sample(o.epoch + (2 * Math.PI * phase - o.meanAnomaly) / n)
    const r = new Vector3().copy(b.frame.position)
    const v = new Vector3().copy(b.frame.velocity)
    const primary = new Vector3().subVectors(a.frame.position, anchor)
    expect(primary.length()).toBeGreaterThan(0.1 * o.periapsis)
    maxAnchorError = Math.max(maxAnchorError, primary.addScaledVector(r, f).length())
    const velocity = new Vector3().copy(a.frame.velocity).addScaledVector(v, f)
    expect(velocity.length()).toBeLessThan(1e-10)
    const inverseAxis = 2 / r.length() - v.lengthSq() / mu
    maxAxisError = Math.max(maxAxisError, Math.abs(axis * inverseAxis - 1))
    if (phase === 0 || phase === 0.5) {
      const expected = phase ? axis * (1 + o.eccentricity) : o.periapsis
      expect(Math.abs(r.length() / expected - 1)).toBeLessThan(1e-12)
    }
  }
  console.info({ maxAnchorError, maxAxisError, secondarySoi: b.soi })
  expect(maxAnchorError).toBeLessThan(Number.EPSILON * anchor.length())
  expect(maxAxisError).toBeLessThan(1e-12)
  expect(system.star.position).toEqual({ x: anchor.x, y: anchor.y, z: anchor.z })
})

it('retains the old insertion and local ship precision during high warp', async () => {
  expect(await voyage.resolve(child)).toBeUndefined()
  expect(await voyage.body(child, new AbortController().signal)).toEqual(system.bodies.at(-1))
  const disk = { ...system, bodies: system.bodies.slice(0, -1), companions: [] }
  const ship = insertion(system, destination)
  expect(ship).toEqual(insertion(disk, destination))
  expect(ship.frameId).toBe(id + '/disk/p0')
  checkOrbit(system, ship, arrivalTime)
  const sim = createOrbitStepper(system, surface)
  const ticks = createTicks(
    ship,
    arrivalTime,
    sim,
    createOrbitStepper(system, surface),
    createPilot(),
    0,
  )
  const fuel = ship.fuel
  // Follow the circular insertion around the primary independently.
  const { mu } = system.bodies.find((body) => body.id === ship.frameId)!
  const start = new Vector3().copy(ship.position)
  const forward = new Vector3().copy(ship.velocity)
  const axis = new Vector3().crossVectors(start, forward).normalize()
  const rate = Math.sqrt(mu / start.length() ** 3)
  function onCircle(at: typeof ship, seconds: number) {
    expect(
      start
        .clone()
        .applyAxisAngle(axis, rate * seconds)
        .distanceTo(at.position),
    ).toBeLessThan(1e-3)
    expect(
      forward
        .clone()
        .applyAxisAngle(axis, rate * seconds)
        .distanceTo(at.velocity),
    ).toBeLessThan(1e-6)
  }
  try {
    const initial = structuredClone(sim.frame(id))
    expect(ticks.warp(100_000)).toBe(true)
    ticks.tick(1 / 60, 0)
    expect(ticks.stats().accepted).toBe(100_000 / 60)
    expect(ticks.current().rails).toBe(true)
    expect(sim.frame(id).position).not.toEqual(initial.position)
    expect(ticks.present(0.5).time).toBeCloseTo(arrivalTime + 50000 / 60, 6)
    onCircle(ticks.present(0.5).ship, 50_000 / 60)
    onCircle(ship, 100_000 / 60)
    expect(ship.fuel).toBe(fuel)
    checkOrbit(system, ship, ticks.current().time)
    ticks.pause(true)
    const before = structuredClone(ship)
    ticks.tick(1 / 60, 0)
    expect(ship).toEqual(before)
  } finally {
    ticks.dispose()
  }
  expect(sim.stats().disposed).toBe(true)
})

it('includes the secondary pull minus the moving primary acceleration', () => {
  const live = createOrbitStepper(system, surface)
  live.sample(arrivalTime)
  const primary = live.frame(id)
  const ship = state()
  ship.position.copy(live.frame(child).position).multiplyScalar(0.4)
  const expected = new Vector3()
  const perturbation = new Vector3()
  // Compare the one-second impulse to midpoint gravity. In this distant
  // frame the initially stationary ship moves less than one position ulp,
  // while inner planets move appreciably during the same interval.
  live.sample(arrivalTime + 0.5)
  for (const source of live.sources) {
    const offset = state()
    relativeState(source.frame, primary, offset)
    const delta = offset.position.clone().sub(ship.position)
    delta.multiplyScalar(source.body.mu / delta.length() ** 3)
    if (source.frame !== primary)
      delta.addScaledVector(offset.position, -source.body.mu / offset.position.length() ** 3)
    expected.add(delta)
    if (source.body.id === child) perturbation.copy(delta)
  }
  const out = result()
  live.advance(ship, id, idle, arrivalTime, 1, false, out)
  expect(out).toEqual({ seconds: 1, reason: 'normal', frameId: id, rails: false })
  expect(perturbation.length()).toBeGreaterThan(1e-9)
  console.info({ companionTide: perturbation.length(), error: ship.velocity.distanceTo(expected) })
  expect(ship.velocity.distanceTo(expected)).toBeLessThan(1e-7 * perturbation.length())
  live.dispose()
})

it('crosses a moving secondary patch continuously in flight and both forecasts', () => {
  const { dynamics, beginPrediction } = createForecast(system, surface)
  dynamics.sample(arrivalTime)
  const star = dynamics.sources.at(-1)!
  const start = state()
  start.position.copy(star.frame.position)
  start.position.z += star.soi + 20000
  start.velocity.copy(star.frame.velocity)
  start.velocity.z -= 10000
  const path = dynamics.predict(start, id, arrivalTime, child, [])
  const request = beginPrediction(start, id, arrivalTime, child, [])
  let incremental = null
  for (let i = 0; !incremental && i < 1000; i++) incremental = request.step(32)
  expect(incremental).toEqual(path)
  const index = path.points.findIndex((p) => p.frameId === child)
  expect(index).toBeGreaterThan(0)
  const after = path.points[index]!
  const before = path.points[index - 1]!
  expect(before.time).toBe(after.time)
  dynamics.sample(after.time)
  const back = state()
  switchFrame(after, star.frame, dynamics.frame(id), back)
  expect(back.position.distanceTo(before.position)).toBeLessThan(0.05)
  expect(back.velocity.distanceTo(before.velocity)).toBeLessThan(1e-8)
  const out = result()
  dynamics.advance(start, id, idle, arrivalTime, 10, true, out)
  expect(out).toMatchObject({ frameId: child, reason: 'approach', rails: false })
  expect(out.seconds).toBeCloseTo(2, 4)
  expect(start.position.distanceTo(after.position)).toBeLessThan(0.1)
  expect(start.velocity.distanceTo(after.velocity)).toBeLessThan(1e-4)
  dynamics.advance(start, child, idle, arrivalTime + out.seconds, 10, true, out)
  expect(out).toMatchObject({ frameId: child, reason: 'normal', rails: true })
  dynamics.dispose()
})

it('rejects unsupported pairs and never publishes a partly advanced tree', () => {
  const companion = system.companions[0]!
  const b = system.bodies.at(-1)!
  const replace = (body: typeof b) => ({ ...system, bodies: [...system.bodies.slice(0, -1), body] })
  for (const invalid of [
    { ...system, companions: [] },
    { ...system, companions: [companion, companion] },
    { ...system, companions: [{ ...companion, mass: 1 }] },
    replace({ ...b, parentId: system.bodies[1]!.id }),
    replace({ ...b, mu: b.mu * 2 }),
    replace({ ...b, orbit: { ...b.orbit!, periapsis: 1e10 } }),
  ])
    expect(() => createEphemeris(invalid)).toThrow(RangeError)
  expect(() => createCompactEphemeris(system)).toThrow(RangeError)
  const tree = createEphemeris(replace({ ...b, orbit: { ...b.orbit!, epoch: -Number.MAX_VALUE } }))
  tree.sample(arrivalTime)
  const before = structuredClone(tree.sources)
  expect(() => tree.sample(Number.MAX_VALUE)).toThrow(RangeError)
  expect(tree.sources).toEqual(before)
})
