/* global window */
import assert from 'node:assert/strict'
import { log } from 'node:console'
import { chromium } from '@playwright/test'
import { build } from 'vite'

const bundle = await build({
  configFile: false,
  logLevel: 'error',
  build: {
    write: false,
    lib: { entry: 'tests/m8-surface/solar.mjs', formats: ['iife'], name: 'solar' },
  },
})
const browser = await chromium.launch({
  args: [
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--enable-unsafe-webgpu',
    '--enable-features=Vulkan',
    '--use-vulkan=swiftshader',
  ],
})
try {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.route('**/*', (route) => route.fulfill({ contentType: 'text/html', body: '<body>' }))
  await page.goto('https://surface.test/')
  await page.addScriptTag({ content: bundle[0].output[0].code })
  for (const gl of [true, false]) {
    const result = await page.evaluate((gl) => window.solar.measure(gl), gl)
    log(result)
    assert.deepEqual(errors, [])
    assert.equal(result.gpu, !gl)
    assert.equal(result.changed, 0)
    assert.equal(result.behind, 0)
    assert.ok(result.rim > 8)
    assert.ok(Math.abs(result.area / result.expected - 1) < 0.1)
  }
} finally {
  await browser.close()
}
