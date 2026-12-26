import { expect, test } from 'vitest'
import type { Body, State } from '../core/contracts'
import { solarSystem } from '../universe'
import { airSample, evaluateAir } from './air'
import { createEntryTrial } from './entry'

const sol = solarSystem()
const find = (id: string) => sol.bodies.find((b) => b.id === id)!
const earth = find('earth')
const moon = find('moon')
const kg = 6000

function start(body: Body, height: number, speed: number): State {
  return {
    position: { x: body.radius + height, y: 0, z: 0 },
    velocity: { x: 0, y: speed, z: 0 },
  }
}

test.each([
  ['earth', 1.225, 101325, 8500],
  ['mars', 0.016, 636, 11000],
  ['titan', 5.3, 150000, 21000],
] as const)(
  '%s static and dynamic pressures, signed spin and terminal balance',
  (id, rho, p, H) => {
    const body = find(id)
    const air = airSample()
    const axis = { ...body, pole: { x: 0, y: 0, z: 1 } }
    const wind = (body.radius + H) * body.spinRate
    const state = start(axis, H, wind)
    evaluateAir(axis, state, kg, air)
    expect(air.pressurePa).toBeCloseTo(p / Math.E, 8)
    expect(air.density).toBeCloseTo(rho / Math.E, 12)
    expect(air.dynamicPa).toBe(0)
    expect(air.dissipationW).toBe(0)
    expect(Math.abs(air.acceleration.y)).toBe(0)

    for (const speed of [3000, -3000]) {
      state.velocity.y = speed
      const u = speed - wind
      evaluateAir(axis, state, kg, air)
      const q = (rho * u ** 2) / (2 * Math.E)
      expect(air.dynamicPa / q).toBeCloseTo(1, 12)
      expect(air.acceleration.y / ((-Math.sign(u) * 12 * q) / kg)).toBeCloseTo(1, 12)
      expect(air.dissipationW / (12 * q * Math.abs(u))).toBeCloseTo(1, 12)
      const flipped = airSample()
      state.velocity.y = -speed
      evaluateAir({ ...axis, spinRate: -axis.spinRate }, state, 2 * kg, flipped)
      expect(flipped.acceleration.y).toBeCloseTo(-air.acceleration.y / 2, 10)
      expect(flipped.dissipationW).toBe(air.dissipationW)
    }

    // At a pole, co-rotation vanishes. Local terminal speed cancels gravity.
    const r = body.radius + 1000
    const g = body.mu / r ** 2
    const terminal = Math.sqrt((kg * g * Math.exp(1000 / H)) / (6 * rho))
    const fall = { position: { x: 0, y: 0, z: r }, velocity: { x: 0, y: 0, z: -terminal } }
    evaluateAir(axis, fall, kg, air)
    expect(air.acceleration.z).toBeCloseTo(g, 12)
    createEntryTrial(axis, () => kg).step(fall, 0, 1 / 60)
    expect(fall.velocity.z).toBeCloseTo(-terminal, 3)
  },
)

test('air can do positive inertial work while still dissipating relative energy', () => {
  const air = airSample()
  const state = start(earth, 5000, 0)
  const v = state.velocity
  const w = earth.spinRate * state.position.x
  v.y = 0.5 * w * earth.pole.z
  v.z = -0.5 * w * earth.pole.y
  evaluateAir(earth, state, kg, air)
  expect(air.speed).toBeCloseTo(Math.hypot(v.y, v.z), 10)
  expect(air.inertialW).toBeGreaterThan(0)
  expect(air.inertialW).toBe(air.dissipationW)
  expect(air.acceleration.z).toBeCloseTo((air.acceleration.y * v.z) / v.y, 10)
})

test('unpowered inclined entry accounts for energy transfer to the spinning atmosphere', () => {
  const state = start(earth, 62000, 7600)
  state.velocity.z = 1000
  const { position: r, velocity: v } = state
  const energy = () =>
    kg * (Math.hypot(v.x, v.y, v.z) ** 2 / 2 - earth.mu / Math.hypot(r.x, r.y, r.z))
  const pole = earth.pole
  const momentum = () =>
    kg *
    (pole.x * (r.y * v.z - r.z * v.y) +
      pole.y * (r.z * v.x - r.x * v.z) +
      pole.z * (r.x * v.y - r.y * v.x))
  const before = energy()
  const initial = momentum()
  const trial = createEntryTrial(earth, () => kg)
  let work = 0,
    dissipation = 0
  for (let i = 0; i < 600; i++) {
    const sample = trial.step(state, i / 60, 1 / 60)
    work += sample.inertialJ
    dissipation += sample.dissipatedJ
  }
  expect(work).toBeLessThan(0)
  expect(dissipation).toBeGreaterThan(0)
  expect(work).toBeCloseTo(energy() - before, 1)
  expect(dissipation + work).toBeCloseTo(earth.spinRate * (momentum() - initial), 1)
})

test('sea level floor, open top and airless samples overwrite a reused output', () => {
  const air = airSample()
  const top = earth.atmosphere!.top
  evaluateAir(earth, start(earth, -10, 1000), kg, air)
  expect(air.pressurePa).toBe(101325)
  for (const body of [earth, moon]) {
    evaluateAir(earth, start(earth, top - 0.01, 500), kg, air)
    expect(air.dynamicPa).toBeGreaterThan(0)
    const state = start(body, body === earth ? top : 1000, 1000)
    evaluateAir(body, state, kg, air)
    const { acceleration, speed, ...gas } = air
    for (const value of Object.values({ ...gas, ...acceleration })) expect(value === 0).toBe(true)
    const wind = body.spinRate * state.position.x
    expect(speed).toBeCloseTo(Math.hypot(1000 - wind * body.pole.z, wind * body.pole.y), 9)
  }
})

test('vacuum arc matches circular motion and returns no work', () => {
  const r = moon.radius + 5000
  const speed = Math.sqrt(moon.mu / r)
  const state = start(moon, 5000, speed)
  const trial = createEntryTrial(moon, () => kg)
  for (let i = 0; i < 600; i++) trial.step(state, i / 60, 1 / 60)
  const angle = (10 * speed) / r
  expect(state.position.x).toBeCloseTo(r * Math.cos(angle), 6)
  expect(state.velocity.x).toBeCloseTo(-speed * Math.sin(angle), 9)
  expect(trial.stats().dissipatedJ).toBe(0)
  expect(Math.abs(trial.stats().inertialJ)).toBe(0)
})

test('sample the frozen mass at each stage, report just one borrowed midpoint', () => {
  const calls: number[][] = []
  const mass = (_: number, dt: number) => 24000 - 500000 * dt
  const trial = createEntryTrial(earth, (t, dt) => {
    calls.push([t, dt])
    return mass(t, dt)
  })
  const state = start(earth, 2000, 1500)
  const heavy = structuredClone(state)
  const light = structuredClone(state)
  const halfway = structuredClone(state)
  const reading = trial.step(state, 1234, 0.01)
  expect(calls).toEqual([
    [1234, 0],
    [1234.005, 0.005],
    [1234.005, 0.005],
    [1234.01, 0.01],
  ])
  expect(reading).toBe(trial.stats())
  expect(reading.density).toBeCloseTo(1.225 * Math.exp(-2000 / 8500), 5)
  createEntryTrial(earth, mass).step(halfway, 1234, 0.005)
  const middle = airSample()
  evaluateAir(earth, halfway, mass(1234, 0.005), middle)
  expect(reading.speed).toBeCloseTo(middle.speed, 0)
  createEntryTrial(earth, () => 24000).step(heavy, 1234, 0.01)
  createEntryTrial(earth, () => 19000).step(light, 1234, 0.01)
  expect(state.velocity.y).toBeLessThan(heavy.velocity.y)
  expect(state.velocity.y).toBeGreaterThan(light.velocity.y)
})

test('fail closed on invalid mass, step, gas, stiffness or proximity to a boundary', () => {
  const state = start(earth, 5000, 1500)
  const original = structuredClone(state)
  const trial = createEntryTrial(earth, () => kg)
  for (const h of [NaN, 0, -1, 1]) expect(() => trial.step(state, 1, h)).toThrow(RangeError)
  for (const mass of [0, NaN, -1, Infinity]) {
    const reject = createEntryTrial(earth, (_, dt) => (dt === 0.01 ? mass : kg))
    expect(() => reject.step(state, 1, 0.01)).toThrow(RangeError)
  }
  const bad = { ...earth, atmosphere: { ...earth.atmosphere!, scaleHeight: 0 } }
  expect(() => evaluateAir(bad, state, kg, airSample())).toThrow(RangeError)
  expect(state).toEqual(original)
  for (const height of [0, 1, 119999, 120001]) {
    const near = start(earth, height, 3000)
    expect(() => trial.step(near, 0, 0.01)).toThrow(/boundary/)
  }
  expect(() => trial.step(start(earth, 500, 9000), 0, 1 / 60)).toThrow(/stiff/)
})
