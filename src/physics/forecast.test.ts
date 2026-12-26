import { expect, it } from 'vitest'
import type { Dynamics, State } from '../core/contracts'
import { solarSystem } from '../universe'
import { createDynamics, propagate } from './index'
import { capture, departure, epoch } from './lunar.fixture'
import { createForecast } from './prediction'

const sol = solarSystem()
const sphere = { height: () => 0 }
const flyby = capture.slice(0, 2)
type Query = Parameters<Dynamics['predict']>
type Job = ReturnType<ReturnType<typeof createForecast>['beginPrediction']>
const transfer: Query = [departure, 'earth', epoch, 'moon', capture]
const radial: State = { position: { x: 6.6e6, y: 0, z: 0 }, velocity: { x: -4000, y: 0, z: 0 } }

function finish(job: Job, budget: number) {
  for (let i = 0; i < 20000; i++) {
    const path = job.step(budget)
    if (path) return path
  }
  throw new Error('Forecast did not finish')
}

it.each([1, 16])('matches every C404 trajectory component with budget %i', (budget) => {
  const mu = 3.986004418e14
  const single = {
    star: sol.star,
    companions: [],
    bodies: [{ ...sol.bodies[0]!, mu, radius: 6e6 }],
  }
  const circle = {
    position: { x: 7e6, y: 0, z: 0 },
    velocity: { x: 0, y: Math.sqrt(mu / 7e6), z: 0 },
  }
  const node = { time: 800, prograde: 20, normal: 200, radial: 120 }
  const future = { ...node, time: 1e9 }
  const conic = (eccentricity: number, periapsis = 7e6, epoch = 1234) => {
    const ship = structuredClone(circle)
    propagate(
      {
        periapsis,
        eccentricity,
        inclination: 0.5,
        ascendingNode: 1,
        argumentOfPeriapsis: 0.3,
        meanAnomaly: 0,
        epoch,
      },
      mu,
      0,
      ship,
    )
    return ship
  }
  function check(system: typeof sol, queries: Query[], surface = sphere) {
    const batch = createDynamics(system, surface)
    const { dynamics, beginPrediction } = createForecast(system, surface)
    for (const query of queries) {
      const expected = batch.predict(...query)
      const path = finish(beginPrediction(...query), budget)
      expect(path).toStrictEqual(expected)
      const { predictionEnd, predictionPoints, predictionBurns } = batch.stats()
      expect(dynamics.stats()).toMatchObject({ predictionEnd, predictionPoints, predictionBurns })
    }
    dynamics.dispose()
    batch.dispose()
  }
  check(single, [
    [circle, 'sun', 10, null, []],
    [
      circle,
      'sun',
      0,
      'unknown',
      [{ ...node, time: (2 * Math.PI * 7e6) / circle.velocity.y + 200 }],
    ],
    [circle, 'sun', 0, null, [node, { time: 1550, normal: -50, radial: 35, prograde: -20 }]],
    [conic(1), 'sun', 0, 'sun', []],
    [conic(1.8), 'sun', 0, 'sun', []],
    // Both ends of the first trial clear the sphere. Only the bracketed
    // turning point exposes the two crossings inside that arc.
    [conic(0.25, 6e6 - 100, 15), 'sun', 0, 'sun', []],
    [circle, 'sun', 0, 'sun', [future]],
    [{ ...circle, velocity: { x: 0, y: 15000, z: 0 } }, 'sun', 0, null, [future]],
  ])
  check(sol, [
    [departure, 'earth', epoch, 'moon', []],
    [departure, 'earth', epoch, 'moon', flyby],
    transfer,
    [departure, 'earth', 0, null, []],
  ])
  check(
    sol,
    [
      [radial, 'earth', 0, 'earth', [node]],
      [{ ...radial, position: { x: 6371508.4, y: 0, z: 0 } }, 'earth', 0, null, []],
    ],
    { height: () => 500 },
  )
})

it.each(['crossing', 'closest'])(
  'interrupts %s bisection without replaying a stale result',
  (phase) => {
    let reads = 0
    const { dynamics, beginPrediction } = createForecast(sol, {
      height: () => {
        reads++
        return 0
      },
    })
    function suspend() {
      const job = beginPrediction(departure, 'earth', epoch, 'moon', flyby)
      for (let i = 0; dynamics.stats().predictionEnd !== phase; i++) {
        if (i === 20000 || job.step(1))
          throw new Error(`Missing ${phase}, last ${dynamics.stats().predictionEnd}`)
      }
      const before = reads
      const probes = Number(dynamics.stats().predictionProbes)
      expect(job.step(8)).toBeNull()
      expect(dynamics.stats()).toMatchObject({ predictionEnd: phase, predictionProbes: probes + 8 })
      expect(reads - before).toBe(phase === 'crossing' ? 8 : 0)
      return job
    }
    const cancelled = suspend()
    cancelled.cancel()
    cancelled.cancel()
    expect(() => cancelled.step(1)).toThrow(expect.objectContaining({ name: 'AbortError' }))
    const replaced = suspend()
    const latest = beginPrediction(...transfer)
    expect(() => replaced.step(16)).toThrow(expect.objectContaining({ name: 'AbortError' }))
    replaced.cancel()
    const path = finish(latest, 16)
    expect(() => latest.step(1)).toThrow(/ended/)
    const byBatch = suspend()
    expect(dynamics.predict(...transfer)).toStrictEqual(path)
    expect(() => byBatch.step(1)).toThrow(expect.objectContaining({ name: 'AbortError' }))
    const closed = suspend()
    dynamics.dispose()
    expect(() => closed.step(1)).toThrow(expect.objectContaining({ name: 'AbortError' }))
    expect(() => beginPrediction(...transfer)).toThrow(RangeError)
  },
)

it('snapshots before stepping, isolates advancing trees and retains only complete results', () => {
  const { dynamics, beginPrediction } = createForecast(sol, sphere)
  const expected = dynamics.predict(...transfer)
  const saved = structuredClone(expected)
  const ship = structuredClone(departure)
  const burns = structuredClone(capture)
  const job = beginPrediction(ship, 'earth', epoch, 'moon', burns)
  ship.position.x = ship.velocity.z = NaN
  burns[0]!.prograde = NaN
  burns.length = 0
  for (const bad of [NaN, Infinity, -1, 0, 1.1, 2 ** 53])
    expect(() => job.step(bad)).toThrow(RangeError)
  expect(dynamics.stats().predictionProbes).toBe(0)
  expect(job.step(1)).toBeNull()
  dynamics.sample(123)
  dynamics.presentation.sample(456)
  const trees = structuredClone([dynamics.sources, dynamics.presentation.sources])
  const path = finish(job, 16)
  expect(path).toStrictEqual(saved)
  expect([dynamics.sources, dynamics.presentation.sources]).toStrictEqual(trees)
  path.points[0]!.position.x = 0
  expect(expected).toStrictEqual(saved)
  dynamics.dispose()
})

it('rejects malformed requests immediately and singular impulses only when reached', () => {
  const { dynamics, beginPrediction } = createForecast(sol, sphere)
  const node = { ...capture[0]!, time: 10 }
  for (const nodes of [[node, node], [{ ...node, time: 0 }], [{ ...node, normal: Infinity }]])
    expect(() => beginPrediction(radial, 'earth', 0, null, nodes)).toThrow(RangeError)
  expect(() => beginPrediction(radial, 'unresolved', 0, null, [])).toThrow(RangeError)
  const job = beginPrediction(radial, 'earth', 0, null, [node])
  expect(job.step(1)).toBeNull()
  expect(() => finish(job, 1)).toThrow(/Undefined manoeuvre basis/)
  expect(dynamics.stats().predictionEnd).toBe('error')
  expect(() => job.step(1)).toThrow(/ended/)
  expect(finish(beginPrediction(...transfer), 16)).toStrictEqual(dynamics.predict(...transfer))
  dynamics.dispose()
})

it('prevents recursive surface callbacks from sharing scratch or publishing a cancelled path', () => {
  let interrupt = true
  const { dynamics, beginPrediction } = createForecast(sol, {
    height() {
      if (interrupt) {
        interrupt = false
        expect(() => dynamics.predict(...transfer)).toThrow(/Reentrant/)
        expect(() => job.step(1)).toThrow(/Reentrant/)
        job.cancel()
      }
      return 0
    },
  })
  const job = beginPrediction(...transfer)
  expect(() => job.step(16)).toThrow(expect.objectContaining({ name: 'AbortError' }))
  expect(finish(beginPrediction(...transfer), 16)).toStrictEqual(dynamics.predict(...transfer))
  dynamics.dispose()
})
