// Production chart with trusted mouse or touch clicks. Observe the DOM at
// the first microtask after execution is enabled. Physical display
// latency is outside the measurement.
import assert from 'node:assert/strict'
import { log } from 'node:console'
import { mkdir, writeFile } from 'node:fs/promises'
import { argv } from 'node:process'
import { chromium } from '@playwright/test'
import { preview } from 'vite'
import { clickUntil } from './controls.mjs'

const [, , outDir, output, preset] = argv
assert(outDir && output && ['low', 'high'].includes(preset))
const phone = preset === 'low'
const viewport = phone ? { width: 390, height: 844 } : { width: 960, height: 600 }
await mkdir(output, { recursive: true })
const server = await preview({ build: { outDir }, preview: { host: '127.0.0.1', port: 0 } })
let browser
try {
  browser = await chromium.launch({
    args: [
      '--disable-blink-features=WebGPU',
      '--disable-webgpu',
      '--enable-unsafe-swiftshader',
      '--use-angle=swiftshader',
    ],
  })
  const page = await browser.newPage({ viewport, isMobile: phone, hasTouch: phone })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.setDefaultTimeout(60000)
  try {
    await page.addInitScript((preset) => {
      globalThis.localStorage.setItem(
        'thegreatunknown.settings.v1',
        JSON.stringify({ preset, scale: 1 }),
      )
    }, preset)
    await page.goto(server.resolvedUrls.local[0] + 'play?mode=sol')
    await page.waitForSelector('body[data-flight=active]')
    const setup = await page.evaluate(() => {
      const doc = globalThis.document
      const gl = doc.getElementById('space').getContext('webgl2')
      const ext = gl.getExtension('WEBGL_debug_renderer_info')
      return {
        revision: doc.documentElement.dataset.build,
        renderer: gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),
      }
    })
    assert.match(setup.renderer, /SwiftShader/)
    await page.keyboard.press('m')
    const chart = page.locator('.tgu-orbit')
    const forecast = chart.locator('.forecast')
    await forecast.filter({ hasText: 'Forecast ready' }).waitFor()
    const samples = []
    const apply = chart.locator('.apply')
    for (let prograde = 20; prograde < 29; prograde++) {
      await chart.locator('input[name=time]').fill('20000')
      await chart.locator('input[name=prograde]').fill(String(prograde))
      const ms = await clickUntil(page, apply, '.tgu-orbit .execute', phone)
      assert.equal(await chart.locator('input[name=prograde]').inputValue(), String(prograde))
      assert.equal(await chart.locator('input[name=time]').inputValue(), '20000')
      assert(ms > 0)
      const text = await forecast.textContent()
      assert.match(text, /Forecast ready.*1 of 1/)
      samples.push({ prograde, ms, text })
    }
    assert.deepEqual(errors, [])
    const median = (key) => samples.map((s) => s[key]).sort((a, b) => a - b)[4]
    const result = {
      ...setup,
      clickTiming: 'capture-to-enabled',
      preset,
      viewport,
      browser: browser.version(),
      medianMs: median('ms'),
      samples,
    }
    await writeFile(output + '/edits.json', JSON.stringify(result, null, 2))
    log(preset, result.medianMs)
  } catch (error) {
    await page.screenshot({ path: output + '/error.png' })
    await writeFile(output + '/error.txt', String(error) + '\n' + errors.join('\n'))
    throw error
  }
} finally {
  await browser?.close()
  await server.close()
}
