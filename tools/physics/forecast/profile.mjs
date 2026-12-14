// Run on Node 24 with --expose-gc. No frame scheduler or GPU in this probe.
import assert from 'node:assert/strict'
import console from 'node:console'
import { createHash } from 'node:crypto'
import { Session } from 'node:inspector/promises'
import { performance } from 'node:perf_hooks'
import process from 'node:process'
import { load } from '../../../src/physics/load.probe.mjs'
import { capture, departure, epoch } from '../../../src/physics/lunar.fixture.ts'

const { createForecast, system } = await load('src/physics/prediction.ts')
const { dynamics, beginPrediction } = createForecast(system, { height: () => 0 })
const begin = (nodes) => beginPrediction(departure, 'earth', epoch, 'moon', nodes)
const batch = (nodes) => dynamics.predict(departure, 'earth', epoch, 'moon', nodes)
const now = () => performance.now()
const digest = (path) => createHash('sha256').update(JSON.stringify(path)).digest('hex')
function summary(times) {
  times.sort((a, b) => a - b)
  const n = times.length
  return {
    n,
    median: times[n >> 1],
    p95: times[Math.ceil(n * 0.95) - 1],
    max: times.at(-1),
    over1ms: times.filter((t) => t > 1).length,
  }
}

function run(nodes, budget, samples) {
  const start = now()
  const job = begin(nodes)
  let t = now()
  samples?.begin.push(t - start)
  for (;;) {
    t = now()
    const path = job.step(budget)
    samples?.step.push(now() - t)
    if (path) {
      samples?.total.push(now() - start)
      return path
    }
  }
}

console.log(process.version, process.platform, process.arch, 'bodies', system.bodies.length)
const cold = { begin: [], step: [], total: [] }
run(capture, 1, cold)
console.log('first capture', {
  beginMs: cold.begin[0],
  probeMs: summary(cold.step),
  totalMs: cold.total[0],
})
for (const nodes of [[], capture.slice(0, 2), capture]) {
  const reference = batch(nodes)
  for (const budget of [1, 16]) {
    const test = run(nodes, budget)
    assert.deepStrictEqual(test, reference)
    assert.equal(digest(test), digest(reference))
    const { predictionProbes } = dynamics.stats()
    for (let i = 0; i < 12; i++) run(nodes, budget)
    const samples = { begin: [], step: [], total: [] }
    for (let i = 0; i < 48; i++) run(nodes, budget, samples)
    assert.equal(samples.step.length, Math.ceil(predictionProbes / budget) * samples.total.length)
    console.log('transfer', {
      nodes: nodes.length,
      budget,
      predictionProbes,
      slices: samples.step.length / samples.total.length,
      points: test.points.length,
      closest: test.closest,
      sha256: digest(test),
      beginMs: summary(samples.begin),
      sliceMs: summary(samples.step),
      responseMs: summary(samples.total),
    })
  }
}

const edits = 1200
const drag = globalThis.structuredClone(capture)
function replace(i) {
  drag[0].prograde = 3120 + (i % 21) - 10
  const job = begin(drag)
  assert.equal(job.step(16), null)
  return job
}

for (let i = 0; i < 100; i++) replace(i)
const editTimes = [],
  cancelTimes = []
for (let i = 0; i < edits; i++) {
  const start = now()
  const job = replace(i)
  editTimes.push(now() - start)
  // Alternate explicit cancellation and implicit replacement.
  if (i % 2 === 0) {
    const t = now()
    job.cancel()
    cancelTimes.push(now() - t)
  }
}
const release = now()
const job = replace(edits)
let slices = 1,
  result
do {
  result = job.step(16)
  slices++
} while (!result)
const releaseMs = now() - release
assert.deepStrictEqual(result, batch(drag))
console.log('drag', {
  edits,
  budget: 16,
  editMs: summary(editTimes),
  cancelMs: summary(cancelTimes),
  finalPrograde: drag[0].prograde,
  slices,
  releaseMs,
})

// Measure allocations separately, including samples already collected by GC.
// The back-to-back loop replaces the previous job after one slice per edit.
const session = new Session()
session.connect()
await session.post('HeapProfiler.startSampling', {
  samplingInterval: 1024,
  includeObjectsCollectedByMajorGC: true,
  includeObjectsCollectedByMinorGC: true,
})
for (let i = 0; i < edits; i++) replace(i)
const { profile } = await session.post('HeapProfiler.stopSampling')
session.disconnect()
const estimatedBytes = profile.samples.reduce((total, sample) => total + sample.size, 0)
globalThis.gc()
const before = process.memoryUsage().heapUsed
for (let i = 0; i < edits; i++) replace(i)
globalThis.gc()
console.log('heap', {
  edits,
  samples: profile.samples.length,
  estimatedBytesPerEdit: estimatedBytes / edits,
  postGcDeltaBytes: process.memoryUsage().heapUsed - before,
})
dynamics.dispose()
