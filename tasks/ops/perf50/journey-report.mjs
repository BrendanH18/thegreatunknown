// node tasks/ops/perf50/journey-report.mjs <route directory> <candidate SHA>
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { argv, stdout } from 'node:process'

const [, , root, after] = argv
const before = '1d4c80302094dbb777f11f4a331d0afe69cdf2db'
assert(root && /^[0-9a-f]{40}$/.test(after) && after !== before)
const stages = ['burn', 'cut', 'cockpit', 'chase', 'chart', 'return', 'pause', 'resume']

function median(six) {
  const sorted = six.toSorted((a, b) => a - b)
  assert.equal(sorted.length, 6)
  return (sorted[2] + sorted[3]) / 2
}

function compare(key) {
  const [engine, preset] = key.split('-')
  const rows = { before: [], after: [] }
  let version
  for (let i = 1; i <= 6; i++) {
    for (const side of ['before', 'after']) {
      const file = join(root, [key, i, side].join('-'), 'journey.json')
      const row = JSON.parse(readFileSync(file, 'utf8'))
      assert.equal(row.engine, engine)
      assert.equal(row.preset, preset)
      assert.equal(row.revision, side === 'before' ? before : after)
      assert(row.browser)
      version ??= row.browser
      assert.equal(row.browser, version)
      assert.equal(row.backend, engine === 'gpu' ? 'webgpu' : 'webgl2')
      assert.equal(row.hidden, false)
      assert.equal(row.rate, '1×')
      assert.equal(row.thrust, '0%')
      assert.deepEqual(
        row.viewport,
        preset === 'low' ? { width: 390, height: 844 } : { width: 960, height: 600 },
      )
      assert.deepEqual(
        row.steps.map((s) => s.step),
        stages,
      )
      let elapsed = row.activeMs
      assert(Number.isFinite(elapsed) && elapsed > 0)
      for (const { elapsedMs } of row.steps) {
        assert(Number.isFinite(elapsedMs) && elapsedMs > elapsed)
        elapsed = elapsedMs
      }
      assert(Number.isFinite(row.resumeMs) && Number.isFinite(row.screenshotMs))
      assert(elapsed <= row.resumeMs && row.resumeMs < row.screenshotMs)
      rows[side].push(row)
    }
  }
  const metrics = {}
  for (const field of ['activeMs', 'resumeMs', 'screenshotMs']) {
    const a = rows.before.map((row) => row[field])
    const b = rows.after.map((row) => row[field])
    const ratios = a.map((v, i) => v / b[i])
    metrics[field] = {
      before: median(a),
      after: median(b),
      factor: median(a) / median(b),
      minRatio: Math.min(...ratios),
      maxRatio: Math.max(...ratios),
      faster: ratios.filter((s) => s > 1).length,
    }
  }
  return { key, version, metrics, rows }
}

const groups = ['gl-low', 'gl-high', 'gpu-low', 'gpu-high', 'webkit-low']
stdout.write(JSON.stringify(groups.map(compare), null, 2) + '\n')
