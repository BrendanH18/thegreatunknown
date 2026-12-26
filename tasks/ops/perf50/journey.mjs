// Use the same trusted pilot controls as the flight profile, in ordinary
// play. Include browser automation, the origin and the page in wall time.
import assert from 'node:assert/strict'
import { log } from 'node:console'
import { mkdir, writeFile } from 'node:fs/promises'
import { performance } from 'node:perf_hooks'
import { argv } from 'node:process'
import { chromium, webkit } from '@playwright/test'
import { preview } from 'vite'
import { fly } from '../../../tools/perf/flight-route.ts'

const [, , outDir, revision, engine, preset, output] = argv
assert(outDir && output && /^[0-9a-f]{40}$/.test(revision))
assert(['gpu', 'gl', 'webkit'].includes(engine) && ['high', 'low'].includes(preset))
await mkdir(output)
const viewport = preset === 'high' ? { width: 960, height: 600 } : { width: 390, height: 844 }
const args = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']
if (engine === 'gpu')
  args.push('--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader')
else args.push('--disable-blink-features=WebGPU', '--disable-webgpu')
const server = await preview({ build: { outDir }, preview: { host: '127.0.0.1', port: 0 } })
let browser
try {
  browser = engine === 'webkit' ? await webkit.launch() : await chromium.launch({ args })
  const page = await browser.newPage({ viewport })
  const errors = []
  const steps = []
  page.on('pageerror', (err) => errors.push(err.message))
  await page.addInitScript((preset) => {
    globalThis.localStorage.setItem(
      'thegreatunknown.settings.v1',
      JSON.stringify({ preset, scale: 1 }),
    )
  }, preset)
  const start = performance.now()
  await page.goto(server.resolvedUrls.local[0] + 'play?mode=sol')
  await page.waitForSelector('body[data-flight=active]')
  const activeMs = performance.now() - start
  await fly(page, undefined, async (step) => {
    steps.push({ step, elapsedMs: performance.now() - start })
  })
  const resumeMs = performance.now() - start
  await page.screenshot({ path: output + '/resume.png' })
  const screenshotMs = performance.now() - start
  const setup = await page.evaluate(() => {
    const doc = globalThis.document
    const canvas = doc.querySelector('#space')
    return {
      revision: doc.documentElement.dataset.build,
      backend: canvas.dataset.backend,
      viewport: { width: canvas.width, height: canvas.height },
      hidden: doc.hidden,
      rate: doc.querySelector('.factor').textContent,
      thrust: doc.querySelector('.thrust').textContent,
    }
  })
  assert.deepEqual(setup, {
    revision,
    backend: engine === 'gpu' ? 'webgpu' : 'webgl2',
    viewport,
    hidden: false,
    rate: '1×',
    thrust: '0%',
  })
  assert.deepEqual(errors, [])
  const row = {
    ...setup,
    browser: browser.version(),
    engine,
    preset,
    activeMs,
    steps,
    resumeMs,
    screenshotMs,
  }
  await writeFile(output + '/journey.json', JSON.stringify(row, null, 2))
  log(engine, preset, revision.slice(0, 8), activeMs, resumeMs, screenshotMs)
} finally {
  await browser?.close()
  await server.close()
}
