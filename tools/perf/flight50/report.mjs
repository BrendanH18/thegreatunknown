// npm dependencies are already installed in the prepared Boat checkout.
// node tools/perf/flight50/report.mjs <directory> <candidate SHA> [pairs] [edits directory] [baseline SHA]
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { argv, stdout } from 'node:process'

const [, , root, after, count = '3', edits, before = '1d4c80302094dbb777f11f4a331d0afe69cdf2db'] =
  argv
assert(/^[a-f0-9]{40}$/.test(before))
const metrics = [
  'readyMs',
  'fps',
  'completionMedianMs',
  'completionP95Ms',
  'moonMs',
  'returnToMoonMs',
  'burnPlanMs',
  'thrustMs',
  ...(edits ? ['editorMedianMs'] : []),
]
assert(root && /^[a-f0-9]{40}$/.test(after) && after !== before)
assert(Number.isSafeInteger(+count) && +count > 0)

function median(list) {
  const values = list.toSorted((a, b) => a - b)
  const i = Math.floor(values.length / 2)
  return values.length % 2 ? values[i] : (values[i - 1] + values[i]) / 2
}

function cohort(preset) {
  const rows = { before: [], after: [] }
  let setup
  for (let i = 1; i <= +count; i++) {
    for (const side of ['before', 'after']) {
      const pair = [preset, i, side].join('-')
      const file = join(root, pair, 'flight.json')
      const row = JSON.parse(readFileSync(file, 'utf8'))
      const { width, height, browser, renderer, frames, times, finished, ms } = row
      assert.equal(row.preset, preset)
      assert.equal(row.clickTiming, 'capture-to-enabled')
      assert.equal(row.revision, side === 'before' ? before : after)
      assert.match(renderer, /SwiftShader/)
      assert.deepEqual([width, height], preset === 'high' ? [960, 600] : [390, 844])
      const params = { width, height, browser, renderer, frames }
      setup ??= params
      assert.deepEqual(params, setup)
      assert(Number.isSafeInteger(frames) && frames >= 10)
      assert.equal(times.length, frames)
      assert.equal(finished.length, frames)
      assert(times.every((t, j) => t >= (times[j - 1] ?? 0) && t <= ms))
      assert(finished.every((t, j) => t >= 0 && t + times[j] <= ms + 1e-6))
      assert.equal(row.fps, (1000 * frames) / ms)
      const delays = finished.toSorted((a, b) => a - b)
      assert.equal(row.completionMedianMs, delays[Math.ceil(frames * 0.5) - 1])
      assert.equal(row.completionP95Ms, delays[Math.ceil(frames * 0.95) - 1])
      if (edits) {
        const batch = JSON.parse(readFileSync(join(edits, pair, 'edits.json'), 'utf8'))
        for (const key of ['revision', 'preset', 'browser', 'renderer', 'clickTiming'])
          assert.equal(batch[key], row[key])
        assert.deepEqual(batch.viewport, { width, height })
        assert.equal(batch.samples.length, 9)
        for (const [index, edit] of batch.samples.entries()) {
          assert.equal(edit.prograde, 20 + index)
          assert.match(edit.text, /Forecast ready.*1 of 1/)
          assert(Number.isFinite(edit.ms) && edit.ms > 0)
        }
        row.editorMedianMs = median(batch.samples.map((s) => s.ms))
        assert.equal(batch.medianMs, row.editorMedianMs)
      }
      assert(metrics.every((name) => Number.isFinite(row[name]) && row[name] > 0))
      rows[side].push(Object.fromEntries(metrics.map((name) => [name, row[name]])))
    }
  }
  const medians = {}
  for (const key of metrics) {
    const a = median(rows.before.map((r) => r[key]))
    const b = median(rows.after.map((r) => r[key]))
    medians[key] = { before: a, after: b, speedup: key === 'fps' ? b / a : a / b }
  }
  return { setup, rows, medians }
}

stdout.write(
  JSON.stringify({ before, after, high: cohort('high'), low: cohort('low') }, null, 2) + '\n',
)
