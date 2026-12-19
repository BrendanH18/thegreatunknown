// Untimed differential checks. Exercise real body hierarchies, atmosphere
// entries, surface hits and both sides of the accelerated epoch window.
import assert from 'node:assert/strict'
import console from 'node:console'
import { departure, epoch } from '../../../src/physics/lunar.fixture.ts'

export function checkBoundaries(baseline, candidate) {
  const events = {}
  let forecasts = 0
  let advances = 0

  function chart(state, id, time, target, nodes = []) {
    const run = ({ chart }) => {
      const job = chart.beginPrediction(state, id, time, target, nodes)
      const budgets = [1, 16, 64]
      for (let i = 0; i < 200000; i++) {
        const path = job.step(budgets[i % budgets.length])
        if (path) return [path, chart.dynamics.stats().predictionEnd]
      }
      throw new Error('Unfinished forecast for ' + id)
    }
    assert.deepStrictEqual(run(candidate), run(baseline), 'Forecast ' + id + ' at ' + time)
    forecasts++
  }

  function step(state, id, time, seconds, rails, cutoffSeconds = Infinity, withAir = true) {
    const run = (api) => {
      const force = {
        active: false,
        accelerationAt() {
          throw new Error('Unexpected thrust')
        },
        massAt() {
          return 24000
        },
        cutoffSeconds,
      }
      const ship = globalThis.structuredClone(state)
      const result = {}
      const gas = withAir ? {} : undefined
      const sim = api.chart.dynamics
      sim.advance(ship, id, force, time, seconds, rails, result, gas)
      const { steps, retries, probes, evaluations, encounter } = sim.stats()
      const frames = sim.sources.map(({ frame }) => [frame.position, frame.velocity])
      return { ship, gas, result, steps, retries, probes, evaluations, encounter, frames }
    }
    const expected = run(baseline)
    assert.deepStrictEqual(run(candidate), expected, 'Flight ' + id + ' at ' + time)
    const event = expected.result.reason
    events[event] = (events[event] ?? 0) + 1
    advances++
  }

  for (const { body, soi } of baseline.chart.dynamics.sources) {
    const { id, radius } = body
    const r = radius + Math.max(0.08 * radius, (body.atmosphere?.top ?? 0) + 80000)
    if (r > 0.8 * soi) continue
    const v = Math.sqrt(body.mu / r)
    const start = (radial, transverse) => ({
      position: { x: r, y: 0, z: 0 },
      velocity: { x: v * radial, y: 0.8 * transverse * v, z: 0.6 * transverse * v },
    })
    const orbit = start(0, 1)
    const inbound = start(-0.07, 0.96)
    chart(orbit, id, epoch, id)
    chart(orbit, id, -epoch, body.parentId ?? 'earth')
    chart(orbit, id, 2e9, 'moon', [{ time: 2e9 + 35, prograde: 1, normal: -1, radial: 1 }])
    chart(inbound, id, 1e12 - 10000, 'mars')
    for (const state of [orbit, inbound]) {
      step(state, id, epoch, 1 / 60, false)
      step(state, id, -epoch, 1000 / 60, true)
      step(state, id, 5e8, 100000 / 60, true, 101)
      step(state, id, 1e10, 100000 / 60, true, Infinity, false)
    }
  }
  for (const time of [0, -1e7, epoch, 2e9, 1e12, 1e13]) {
    for (const target of ['earth', 'moon', 'sun', 'io', 'triton', null])
      chart(departure, 'earth', time, target)
    for (const [x, y] of [
      [-100, 6900],
      [400, 7600],
      [50, 7800],
      [-120, 8600],
      [5, 9500],
      [2500, 9500],
    ]) {
      const state = { position: { x: 6771008.4, y: 0, z: 0 }, velocity: { x, y, z: 0 } }
      step(state, 'earth', time, 100000 / 60, true)
      step(state, 'earth', time, 34000, true)
    }
  }
  console.log({ forecasts, advances, events })
}
