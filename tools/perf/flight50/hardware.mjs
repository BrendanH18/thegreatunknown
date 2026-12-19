// Two stock profiles, verified separately. rAF keeps ticking during GPU
// backpressure. Use the observer's work counter to distinguish such gaps.
import assert from 'node:assert/strict'
import { argv, stdout } from 'node:process'
import { readResults, verify } from '../preflight/results.mjs'

const [
  ,
  ,
  baseline,
  candidate,
  sha,
  mode = 'hardware',
  original = '1d4c80302094dbb777f11f4a331d0afe69cdf2db',
] = argv
assert(['hardware', 'rehearse', 'rehearse-gl'].includes(mode))
assert(/^[0-9a-f]{40}$/.test(original))
assert(/^[0-9a-f]{40}$/.test(sha) && sha !== original)

function times(values) {
  if (!values.length) return null
  const sorted = values.toSorted((a, b) => a - b)
  const q = (fraction) => sorted[Math.ceil(fraction * sorted.length) - 1]
  return { count: sorted.length, median: q(0.5), p95: q(0.95), max: sorted.at(-1) }
}

function load(dir, revision) {
  const result = verify(dir, revision, mode)
  assert.equal(result.verified, mode === 'hardware')
  const bytes = readResults(dir)
  const report = JSON.parse(bytes['summary.json'])
  const trace = JSON.parse(bytes['flight.json'])
  // Retain compatibility with the archived reports from earlier runs.
  const hdr = trace.targets?.filter(
    (t) => t.width === report.viewport.width && t.height === report.viewport.height,
  )
  if (hdr) {
    assert(hdr.length && hdr.every((t) => ['rgba16float', 'rg11b10ufloat'].includes(t.format)))
    assert(hdr.every((t) => t.format === hdr[0].format && [1, 2, 4].includes(t.samples)))
  }
  const frames = trace.times
  const stages = {}
  for (const stage of ['first', 'second', 'cut']) {
    // The probe records counters immediately before the game's callback.
    // Attribute work using adjacent samples, excluding both crossing gaps.
    const samples = frames.filter((f) => f.stage === stage)
    const draws = []
    for (let i = 1; i < samples.length; i++) {
      if (samples[i].submits > samples[i - 1].submits) draws.push(samples[i - 1].ms)
    }
    const intervals = draws.slice(1).map((t, i) => t - draws[i])
    const gpu = trace.timer.samples.filter((s) => frames[s.gpuFrame].stage === stage)
    stages[stage] = {
      intervals: samples.length - 1,
      intervalsWithWork: draws.length,
      skipped: samples.length - 1 - draws.length,
      gapsMs: times(intervals),
      observedGpuMs: times(gpu.map((s) => s.gpuMs)),
      callbacks: report.stages[stage],
    }
  }
  return {
    setup: {
      browser: report.browser,
      backend: report.backend,
      card: report.card,
      driver: report.vulkan.card?.version,
      viewport: report.viewport,
      stack: report.stack,
      choice: report.choice,
      timer: report.timer.source,
    },
    revision,
    hdr: hdr ? { format: hdr[0].format, samples: Math.max(...hdr.map((t) => t.samples)) } : null,
    requestedBrightStars: report.requested.includes('/catalogue/bright-4.4.bin'),
    verified: result.verified,
    holeVerified: report.hole.verified,
    readyMs: report.startup.ready,
    stages,
    query: result.timer,
    readings: report.readings,
    inputToHudMs: trace.inputs.map((event) => event.hud - event.at),
  }
}
const before = load(baseline, original)
const after = load(candidate, sha)
assert.deepEqual(before.setup, after.setup)
stdout.write(JSON.stringify({ mode, before, after }, null, 2) + '\n')
