import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { argv, stdout } from 'node:process'
import { chromium } from '@playwright/test'
import { build } from 'vite'
import { previewHeaders } from '../../tools/server-policy.ts'

// Load the real ES bundle under the game CSP. The test supplies only a
// blank document and the one module, with no static worker or image route.
const dir = argv[2]
await mkdir(dir)
const [bundle] = await build({
  configFile: false,
  envDir: false,
  worker: { format: 'es' },
  build: {
    write: false,
    lib: { entry: 'src/universe/galaxyChart.ts', formats: ['es'] },
  },
})
assert.equal(bundle.output.length, 1)
const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: 1024, height: 1024 } })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  const root = 'http://127.0.0.1/'
  await page.route('**/*', (route) => {
    const url = route.request().url()
    if (url === root)
      return route.fulfill({
        contentType: 'text/html',
        headers: previewHeaders,
        body: '<!doctype html><body style="margin:0"><canvas></canvas>',
      })
    if (url === root + 'chart.js')
      return route.fulfill({
        contentType: 'text/javascript',
        headers: previewHeaders,
        body: bundle.output[0].code,
      })
    errors.push(url)
    return route.abort()
  })
  await page.goto(root)
  const result = await page.evaluate(async () => {
    const { AbortController, ImageData, document, performance } = globalThis
    const { galaxyChart } = await import('/chart.js')
    const stop = new AbortController()
    const first = galaxyChart(0, stop.signal)
    stop.abort()
    const cancelled = await first.then(
      () => false,
      (error) => error.name === 'AbortError',
    )
    const start = performance.now()
    const { pixels, width, span } = await galaxyChart(1, new AbortController().signal)
    const workerMs = performance.now() - start
    const canvas = document.querySelector('canvas')
    canvas.width = canvas.height = width
    canvas.getContext('2d').putImageData(new ImageData(pixels, width, width), 0, 0)
    return { cancelled, workerMs, width, span, bytes: pixels.byteLength }
  })
  const report = JSON.stringify({ ...result, errors }, null, 2)
  stdout.write(report + '\n')
  await writeFile(dir + '/result.json', report)
  await page.locator('canvas').screenshot({ path: dir + '/chart.png' })
  assert.deepEqual(errors, [])
  assert.ok(result.cancelled)
  assert.equal(result.bytes, 4194304)
  assert.equal(result.span, 112000)
} finally {
  await browser.close()
}
