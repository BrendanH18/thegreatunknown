import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
  symlinkSync,
  truncateSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { readResults, verify } from '../../tools/perf/preflight/results.mjs'
import { earthRows } from '../../tools/perf/hardware/proof.mjs'
import { timingStats } from '../../tools/perf/hardware/timing.mjs'

test('row transfers must cover every row once, in order, at full resolution', () => {
  const uploads = [
    [4096, 4],
    [4096, 1],
    [2048, 4],
    [8192, 4],
    [8192, 1],
  ].flatMap(([width, bpp]) =>
    [0, width / 4].map((y) => ({
      width,
      y,
      height: width / 4,
      bytes: (width * width * bpp) / 4,
      mip: 0,
      name: 'writeTexture',
    })),
  )
  assert.deepEqual(earthRows(uploads), [
    { width: 4096, bpp: 4, rows: 2048 },
    { width: 4096, bpp: 1, rows: 2048 },
    { width: 2048, bpp: 4, rows: 1024 },
    { width: 8192, bpp: 4, rows: 4096 },
    { width: 8192, bpp: 1, rows: 4096 },
  ])
  for (let i = 0; i < 5; i++) {
    assert.equal(earthRows(uploads.toSpliced(2 * i, 1))[i], null)
  }
  for (const change of [{ width: 4096 }, { y: 0 }, { mip: 1 }, { height: 1 }, { bytes: 1 }]) {
    assert(!earthRows([...uploads.slice(0, -1), { ...uploads.at(-1), ...change }]).every(Boolean))
  }
})

test('delayed GPU measurements are descriptive, disjoint or missing durations stay unknown', () => {
  const frames = [{}, {}]
  const sample = { gpuFrame: 1, gpuMs: 2, gpuDisjoint: false }
  const t = {
    source: 'timestamp-query',
    samples: [sample],
    attempts: 2,
    missing: 1,
    disjoint: false,
    reason: 'end',
  }
  assert.equal(timingStats(t, frames).observedP95Ms, 2)
  assert.equal(timingStats({ ...t, disjoint: true }, frames).observedP95Ms, null)
  assert.equal(timingStats({ ...t, samples: [], missing: 2 }, frames).observedP95Ms, null)
  for (const change of [{ gpuMs: -1 }, { gpuMs: Infinity }, { gpuFrame: 2 }, { gpuDisjoint: true }])
    assert.throws(() => timingStats({ ...t, samples: [{ ...sample, ...change }] }, frames))
  assert.throws(() => timingStats({ ...t, missing: 0, samples: [sample, sample] }, frames))
})

test('receipt refuses duplicates, stale files, oversize, links and substitution', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'm8-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const summary = join(dir, 'summary.json')
  const checks = join(dir, 'CHECKSUMS')
  const sha = '0'.repeat(40)
  const data = JSON.stringify({
    schema: 2,
    mode: 'hardware',
    sha,
    completed: true,
    verified: false,
  })
  const sign = (bytes) => createHash('sha256').update(bytes).digest('hex') + '  ./summary.json\n'
  const receipt = sign(data)
  writeFileSync(summary, data)
  writeFileSync(checks, receipt)
  assert.equal(readResults(dir)['summary.json'].toString(), data)
  assert.throws(() => verify(dir, sha, 'hardware'), /r\.verified === real/)
  for (const bad of [receipt.repeat(2), receipt.slice(0, -1), receipt.replace('./', '../')]) {
    writeFileSync(checks, bad)
    assert.throws(() => readResults(dir))
  }
  writeFileSync(checks, receipt)
  writeFileSync(summary, data + ' ')
  assert.throws(() => readResults(dir))
  for (const size of [1048576, 1048577]) {
    truncateSync(summary, size)
    writeFileSync(checks, sign(readFileSync(summary)))
    if (size === 1048576) assert.equal(readResults(dir)['summary.json'].length, size)
    else assert.throws(() => readResults(dir))
  }
  // A link to the exact signed bytes must fail for being a link.
  const copy = dir + '.json'
  t.after(() => rmSync(copy, { force: true }))
  writeFileSync(copy, data)
  writeFileSync(checks, receipt)
  rmSync(summary)
  symlinkSync(copy, summary)
  assert.throws(() => readResults(dir))
  rmSync(summary)
  writeFileSync(summary, data)
  writeFileSync(join(dir, 'stale'), '')
  assert.throws(() => readResults(dir))
})
