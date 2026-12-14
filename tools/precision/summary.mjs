// Regenerate evidence from saved traces, including regression controls.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import { argv } from 'node:process'
import { log } from 'node:console'
import { check } from './check.mjs'

const dir = 'artifacts/w10/precision-r2/'
const summaries = []
function displace(box) {
  box.dx += 2
  box.error = Math.hypot(box.dx, box.dy)
}
const head = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
for (const name of ['webgpu', 'webgl2', 'webkit']) {
  const backend = name === 'webgpu' ? name : 'webgl2'
  const trace = JSON.parse(await readFile(dir + name + '.json', 'utf8'))
  const { sha, version, width, height } = trace
  assert.equal(sha, head)
  assert.deepEqual([width, height], name === 'webkit' ? [390, 640] : [768, 432])
  const result = check(trace, backend)
  if (argv.includes('--require-arc')) {
    for (const p of [result.ground.outbound, result.ground.inbound]) {
      assert.ok(p.arc >= 50 && p.peak >= 20)
    }
  }
  const controls = {
    frozen: ({ rows }) => rows.forEach((r) => (r.time = 42)),
    truncated: ({ rows }) => rows.pop(),
    seed: (t) => (t.seed = 2),
    frameSeed: ({ rows }) => (rows[200].seed = 2),
    hardCut: ({ rows }) => {
      for (const r of rows)
        if (r.px > 4.2 && r.px < 9.9) r.rgb = r.px < 6 ? [96, 160, 205] : [150, 160, 205]
    },
    target: ({ rows }) => displace(rows[1].plate),
    landmark: ({ rows }) => displace(rows[0].marker),
    orbitDrift: ({ orbit }) => (orbit[10].positionError = 0.001),
    orbitClock: ({ orbit }) => (orbit[10].time += 0.001),
    ground: ({ rows, control }) => (rows[0].ground.unexpected = control.ground[0].unexpected),
  }
  for (const [key, mutate] of Object.entries(controls)) {
    const copy = globalThis.structuredClone(trace)
    mutate(copy)
    assert.throws(() => check(copy, backend), assert.AssertionError, key)
  }
  const row = JSON.stringify({
    name,
    sha,
    version,
    width,
    height,
    ...result,
    rejected: Object.keys(controls),
  })
  log(row)
  summaries.push(row)
}
await writeFile(dir + 'summary.jsonl', summaries.join('\n') + '\n')
