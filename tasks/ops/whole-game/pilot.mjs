// Cross-check the original journey with 10 ms polling and the game’s own readiness mark.
import assert from 'node:assert/strict'
import { log } from 'node:console'
import { mkdir, writeFile } from 'node:fs/promises'
import { performance } from 'node:perf_hooks'
import { argv } from 'node:process'
import { chromium, webkit } from '@playwright/test'
import { preview } from 'vite'
async function fly(page, settled) {
  const poll = { polling: 10, timeout: 60000 }
  const key = page.keyboard
  const fuel = await page.locator('.fuel').textContent()
  await key.down('w')
  await key.down('Space')
  await page.waitForFunction(
    (f) => {
      const d = globalThis.document
      return (
        d.querySelector('.thrust')?.textContent === '100%' &&
        d.querySelector('.fuel')?.textContent !== f
      )
    },
    fuel,
    poll,
  )
  await key.up('w')
  settled('burn')
  await key.up('Space')
  await page.waitForFunction(
    () => globalThis.document.querySelector('.thrust')?.textContent === '0%',
    null,
    poll,
  )
  settled('cut')
  for (const view of ['cockpit', 'chase']) {
    await key.press('v')
    await page.waitForFunction(
      (v) => globalThis.document.querySelector('.cycleView span')?.textContent === v,
      view,
      poll,
    )
    settled(view)
  }
  await key.press('n')
  const button = await page.waitForFunction(
    () => {
      const dialog = globalThis.document
        .querySelector('dialog[open] input[aria-label="Search by body or parent"]')
        ?.closest('dialog')
      if (!dialog) return false
      const button = dialog.querySelector('header button')
      if (button?.textContent !== 'Return to flight') return false
      const box = button.getBoundingClientRect()
      return (
        box.width > 0 && box.height > 0 && { x: box.x + box.width / 2, y: box.y + box.height / 2 }
      )
    },
    null,
    poll,
  )
  const { x, y } = await button.jsonValue()
  settled('chart')
  await page.mouse.click(x, y)
  await page.waitForFunction(
    () =>
      !globalThis.document.querySelector(
        'dialog[open] input[aria-label="Search by body or parent"]',
      ),
    null,
    poll,
  )
  settled('return')
  for (const value of ['Paused', '1×']) {
    await key.press('Escape')
    await page.waitForFunction(
      (v) => globalThis.document.querySelector('.factor')?.textContent === v,
      value,
      poll,
    )
    settled(value === 'Paused' ? 'pause' : 'resume')
  }
}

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
  await page.waitForFunction(() => globalThis.document.body?.dataset.flight === 'active', null, {
    polling: 10,
    timeout: 60000,
  })
  const activeMs = performance.now() - start
  await fly(page, (step) => {
    steps.push({ step, elapsedMs: performance.now() - start })
  })
  const resumeMs = performance.now() - start
  const flightReadyMs = await page.evaluate(
    () => globalThis.performance.getEntriesByName('flight-ready')[0]?.startTime,
  )
  assert(flightReadyMs > 0 && flightReadyMs <= activeMs + 10)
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
    flightReadyMs,
  }
  await writeFile(output + '/journey.json', JSON.stringify(row, null, 2))
  log(engine, preset, revision.slice(0, 8), activeMs, resumeMs, flightReadyMs)
} finally {
  await browser?.close()
  await server.close()
}
