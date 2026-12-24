// Visual parity only. Give the ordinary production loop a fixed epoch.
// Leave the network, GPU, streaming and performance clock running.
import assert from 'node:assert/strict'
import { log } from 'node:console'
import { existsSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { argv } from 'node:process'
import { chromium, webkit } from '@playwright/test'
import { preview } from 'vite'
import { sandbox } from './sandbox.mjs'
import { sequence } from './sequence.mjs'

const [, , outDir, output, backend = 'gl', preset = 'high', shots] = argv
assert(outDir && output && ['gl', 'gpu', 'webkit'].includes(backend))
assert(['low', 'high'].includes(preset))
assert(!shots || ['play', 'wide', '1440p', 'sandbox', 'zoom'].includes(shots))
const viewport =
  preset === 'low'
    ? shots === 'zoom'
      ? { width: 430, height: 932 }
      : { width: 390, height: 844 }
    : shots === '1440p'
      ? { width: 2560, height: 1440 }
      : shots === 'wide' || shots === 'sandbox' || shots === 'zoom'
        ? { width: 1440, height: 900 }
        : { width: 960, height: 600 }
const extended = existsSync(outDir + '/catalogue/bright-4.4.bin')
await mkdir(output, { recursive: true })
const server = await preview({ build: { outDir }, preview: { host: '127.0.0.1', port: 0 } })
let browser
try {
  browser =
    backend === 'webkit'
      ? await webkit.launch()
      : await chromium.launch({
          args:
            backend === 'gpu'
              ? [
                  '--enable-unsafe-webgpu',
                  '--enable-unsafe-swiftshader',
                  '--use-angle=swiftshader',
                  '--enable-features=Vulkan',
                  '--use-vulkan=swiftshader',
                ]
              : [
                  '--disable-blink-features=WebGPU',
                  '--enable-unsafe-swiftshader',
                  '--use-angle=swiftshader',
                ],
        })
  const phone = !!shots && preset === 'low'
  const page = await browser.newPage({ viewport, hasTouch: phone, isMobile: phone })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  page.setDefaultTimeout(90000)
  await page.addInitScript((preset) => {
    const w = globalThis
    w.localStorage.setItem('thegreatunknown.settings.v1', JSON.stringify({ preset, scale: 1 }))
    const schedule = w.requestAnimationFrame.bind(w)
    w.epoch = 0
    w.requestAnimationFrame = (callback) => schedule(() => callback(w.epoch))
  }, preset)
  await page.goto(server.resolvedUrls.local[0] + 'play?mode=sol')
  await page.waitForSelector('body[data-flight=active]')
  const report = page.locator('.telemetry')
  try {
    const detail = preset === 'high' ? 'full' : 'compact'
    // With simulation time held, the debug readout doesn't refresh on its
    // own. Ask for a new snapshot after the materials have been promoted.
    await page.waitForFunction(
      () => globalThis.performance.getEntriesByName('earth-detail').at(-1)?.detail === 'baked',
    )
    // At 1440p a software driver can take longer than the polling
    // interval to draw one frame. Still require every full-detail map.
    const attempts = shots === '1440p' ? 200 : 80
    let telemetry
    for (let attempt = 0; attempt < attempts; attempt++) {
      await page.keyboard.press('Backquote')
      await report.waitFor({ state: 'visible' })
      telemetry = await report.textContent()
      if (
        telemetry.includes('earthDetail ' + detail) &&
        telemetry.includes('earthStatus ready') &&
        (!shots ||
          (telemetry.includes('craftFinish baked') &&
            (!extended ||
              (telemetry.includes('skyDistantStars 8114') &&
                telemetry.includes('skyDistantFade 1'))))) &&
        /earth +status ready +detail 1 +maps 6/.test(telemetry)
      )
        break
      await page.keyboard.press('Backquote')
      await report.waitFor({ state: 'hidden' })
      await page.waitForTimeout(400)
    }
    await writeFile(output + '/telemetry.txt', telemetry)
    assert(telemetry.includes('earthDetail ' + detail))
    assert.match(telemetry, /earth +status ready +detail 1 +maps 6/)
    assert(telemetry.includes('active ' + preset))
    assert(telemetry.includes('backend ' + (backend === 'gpu' ? 'webgpu' : 'webgl2')))
    assert(telemetry.includes('droppedSeconds 0'))
    await page.keyboard.press('Backquote')
    await page.locator('.telemetry').waitFor({ state: 'hidden' })
    if (shots) {
      assert.match(telemetry, /craftFinish baked/)
      if (extended) assert.match(telemetry, /skyDistantStars 8114 +skyDistantFade 1/)
      if (shots === 'sandbox' || shots === 'zoom')
        await sandbox(page, output, backend, phone, shots === 'zoom')
      else await sequence(page, output, backend, extended)
    } else {
      await page.addStyleTag({
        content: '#space { position:fixed !important; z-index:2147483647 !important; }',
      })
      await page.screenshot({ path: output + '/earth.png' })
    }
    assert.deepEqual(errors, [])
    log(outDir, output, backend, preset, 'at rest', browser.version())
  } finally {
    await writeFile(output + '/errors.txt', errors.join('\n'))
  }
} finally {
  await browser?.close()
  await server.close()
}
