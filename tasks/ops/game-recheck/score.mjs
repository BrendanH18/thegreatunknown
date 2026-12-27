// Run with the project's pinned Node version. No browser or network is needed.
import assert from 'node:assert/strict'
import console from 'node:console'
import { readFileSync } from 'node:fs'
import { URL } from 'node:url'
import { trend } from '../../../tests/m8-endurance/heap.ts'

// These two tables contain identifiers and numbers only.
function rows(name) {
  return readFileSync(new URL(name, import.meta.url), 'utf8')
    .trimEnd()
    .split('\n')
    .slice(1)
    .map((line) => line.split(','))
}

const readings = new Map()
for (const [id, elapsedMs, usedSize] of rows('readings.csv')) {
  if (!readings.has(id)) readings.set(id, [])
  readings.get(id).push({ elapsedMs: Number(elapsedMs), usedSize: Number(usedSize) })
}

const checked = new Map()
for (const row of rows('windows.csv')) {
  const [id, kind, , first, last, count, expected, change, slope, start, end, bytes, ...minima] =
    row
  const offset = (Number(first) - 1) * 60
  assert.equal(offset, checked.get(id) ?? 0)
  assert.equal(Number(last) * 60 - offset, 600)
  assert.equal(Number(count), 600)
  const window = readings
    .get(id)
    .slice(offset, offset + 600)
    .map((s) => ({ ...s, elapsedMs: s.elapsedMs - offset * 1000 }))
  const t = trend(window)
  assert(t.variedMinima)
  assert.deepEqual(t.minima, minima.map(Number))
  assert.equal(t.baseline, Number(start))
  assert.equal(t.end, Number(end))
  assert.equal(t.slope.toFixed(2), bytes)
  assert.equal(((t.end / t.baseline - 1) * 100).toFixed(4), change)
  assert.equal(((100 * t.slope) / t.baseline).toFixed(4), slope)
  assert.equal(t.withinLimits ? 'pass' : 'fail', expected)
  if (kind === 'candidate') assert(t.withinLimits)
  checked.set(id, offset + 600)
  console.log(
    `${kind} · ${id} · minutes ${first}–${last} · ${change}% · ${slope}%/min · ${expected}`,
  )
}
for (const [id, samples] of readings) assert.equal(checked.get(id), samples.length)
assert.equal(checked.get('shortA'), 600)
assert.equal(checked.get('shortB'), 600)
assert.equal(checked.get('longA'), 1200)
