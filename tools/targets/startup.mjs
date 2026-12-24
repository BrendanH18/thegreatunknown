/* global window, document, localStorage, navigator */
import assert from 'node:assert/strict'
import { log } from 'node:console'
import { mkdir, writeFile } from 'node:fs/promises'
import { argv } from 'node:process'
import { chromium, webkit } from '@playwright/test'
import { preview } from 'vite'

// Run against the unmodified production dist, including I105 quality selection,
// first-frame warmup and saved preferences. --before records the failing build.
const before = argv.includes('--before')
const out = 'artifacts/w2/targets-r2/' + (before ? 'before' : 'after')
await mkdir(out, { recursive: true })
const server = await preview({ preview: { host: '127.0.0.1', port: 4199, strictPort: true } })
const cases = [
  ['tablet', 1024, 1366, 2],
  ['phone', 430, 932, 3],
  ['low', 2560, 1440, 1, 'low', 1],
  ['medium', 2560, 1440, 1, 'medium', 1.5],
  ['compact', 390, 844, 3],
]

async function check(browser, mode, [id, width, height, dpr, preset, scale = 1]) {
  const page = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor: dpr,
    hasTouch: !preset,
  })
  const key = 'thegreatunknown.settings.v1'
  const settings = preset ? JSON.stringify({ preset, scale }) : null
  const messages = []
  page.on('console', (m) => {
    if (['warning', 'error'].includes(m.type())) messages.push(m.text())
  })
  page.on('pageerror', (e) => messages.push(e.message))
  await page.addInitScript(
    ({ mode, key, settings }) => {
      if (mode !== 'webgpu') Object.defineProperty(navigator, 'gpu', { value: undefined })
      if (settings) localStorage.setItem(key, settings)
    },
    { mode, key, settings },
  )
  await page.goto('http://127.0.0.1:4199/play?mode=sol')
  await page.waitForFunction(
    () => document.body.dataset.flight === 'active' || !document.querySelector('#retry').hidden,
    null,
    { timeout: 60000 },
  )
  const path = out + '/' + mode + '-' + id
  await page.screenshot({ path: path + '.png' })
  const state = await page.evaluate((key) => {
    const canvas = document.querySelector('#space')
    return {
      active: document.body.dataset.flight === 'active',
      dpr: window.devicePixelRatio,
      coarse: window.matchMedia('(pointer: coarse)').matches,
      width: canvas.width,
      height: canvas.height,
      backend: canvas.dataset.backend,
      css: [canvas.clientWidth, canvas.clientHeight],
      stored: localStorage.getItem(key),
    }
  }, key)
  log(
    mode,
    id,
    JSON.stringify(state),
    messages.find((m) => m.includes('startup failed'))?.split('\n')[0],
  )
  await writeFile(
    path + '.json',
    JSON.stringify({ version: browser.version(), state, messages }, null, 2),
  )
  await page.close()
  assert.equal(state.dpr, dpr)
  assert.deepEqual(state.css, [width, height])
  if (!preset) assert.ok(state.coarse)
  if (before) return
  assert.ok(state.active)
  assert.equal(state.backend, mode === 'webgpu' ? 'webgpu' : 'webgl2')
  assert.equal(state.stored, settings)
  const pixels = ((preset === 'medium' ? 78 : 46) * 1024 ** 2) / 16
  const ratio = Math.min(2, dpr * scale, Math.sqrt(pixels / (width * height)))
  assert.equal(state.width, Math.floor(width * ratio))
  assert.equal(state.height, Math.floor(height * ratio))
}
try {
  for (const mode of ['webgpu', 'webgl2', 'webkit']) {
    const browser =
      mode === 'webkit'
        ? await webkit.launch()
        : await chromium.launch({
            args: [
              '--enable-unsafe-webgpu',
              '--enable-unsafe-swiftshader',
              '--use-angle=swiftshader',
              '--enable-features=Vulkan',
              '--use-vulkan=swiftshader',
            ],
          })
    try {
      for (const entry of cases) await check(browser, mode, entry)
    } finally {
      await browser.close()
    }
  }
} finally {
  await server.close()
}
