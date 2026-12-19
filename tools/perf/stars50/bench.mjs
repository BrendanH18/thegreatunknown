// Run on Boat with node tools/perf/stars50/bench.mjs [chromium|webkit|firefox] [trials].
// Exercise production-bundled modules and workers in isolation. Use
// tests/m8-sky/startup.ts separately for cold launches with the renderer.
import assert from 'node:assert/strict'
import { log } from 'node:console'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { argv } from 'node:process'
import { chromium, firefox, webkit } from '@playwright/test'
import { build, preview } from 'vite'
import { previewHeaders } from '../../server-policy.ts'

const engine = { chromium, webkit, firefox }[argv[2] ?? 'chromium']
const trials = Number(argv[3] ?? 5)
assert(engine && Number.isSafeInteger(trials) && trials > 0)
const outDir = await mkdtemp(join(tmpdir(), 'tgu-stars-'))
let server, browser
try {
  const config = { configFile: false, logLevel: 'error' }
  await build({
    ...config,
    worker: { format: 'es' },
    build: {
      outDir,
      emptyOutDir: true,
      lib: { entry: 'tools/perf/stars50/trial.ts', formats: ['es'], fileName: () => 'trial.js' },
    },
  })
  server = await preview({
    ...config,
    build: { outDir },
    preview: { host: '127.0.0.1', headers: previewHeaders },
  })
  browser = await engine.launch()
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route('**/sample', (route) =>
    route.fulfill({ contentType: 'text/html', headers: previewHeaders, body: '<!doctype html>' }),
  )
  await page.goto(server.resolvedUrls.local[0] + 'sample')
  const run = () => page.evaluate(async () => (await import('/trial.js')).trial())
  const reference = await run()
  assert.equal(
    reference.sol.digest,
    '34ae5336d8efb1ed6ef14f3ba1a18ca66dc5da4397847178096c2a9b4c957099',
  )
  assert.equal(
    reference.edge.digest,
    '803a5e3804ea6512b476727dc27d86cd15c1dff258013ee06af81e14d484be94',
  )
  assert.equal(
    reference.bulge.digest,
    '73705d4023dad39caf09dec4cae9d7c49ba9cab3a4705ff44f91e1bbf8321f16',
  )
  assert.equal(reference.return.digest, reference.sol.digest)
  assert.equal(
    reference.chart.digest,
    '651915ffeee16726a683c4b7e0fdf310c99c93039ffe37d79bdfa896b1965b2a',
  )
  log(JSON.stringify({ engine: engine.name(), version: browser.version(), warmup: reference }))
  for (let n = 0; n < trials; n++) {
    const result = await run()
    for (const [key, row] of Object.entries(result)) assert.equal(row.digest, reference[key].digest)
    assert.deepEqual(errors, [])
    log(JSON.stringify({ trial: n + 1, result }))
  }
} finally {
  await browser?.close()
  await server?.close()
  await rm(outDir, { recursive: true, force: true })
}
