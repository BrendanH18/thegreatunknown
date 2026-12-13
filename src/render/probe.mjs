// Run with Node after the production build. Instrument only the test pages.
/* global window, document, navigator, HTMLCanvasElement, WebGL2RenderingContext,
   GPUQueue, GPUDevice, Image, performance, Event, PageTransitionEvent, MutationObserver */
import assert from 'node:assert/strict'
import { log } from 'node:console'
import { mkdir } from 'node:fs/promises'
import { chromium, webkit } from '@playwright/test'
import { preview } from 'vite'

const output = 'artifacts/w2/empty'
const url = 'http://127.0.0.1:4173/'
const args = [
  '--enable-unsafe-webgpu',
  '--enable-unsafe-swiftshader',
  '--use-angle=swiftshader',
  '--enable-features=Vulkan',
  '--use-vulkan=swiftshader',
]

function instrument() {
  const counts = (window.counts = { frames: 0, submissions: 0, destroyed: 0, resources: {} })
  new MutationObserver(() => {
    if (!counts.readyMs && document.querySelector('#status')?.textContent.startsWith('Empty')) {
      counts.readyMs = performance.now()
    }
  }).observe(document, { childList: true, subtree: true })

  function count(proto, method, counters, key, change = 1) {
    const original = proto[method]
    proto[method] = function (...args) {
      const result = original.apply(this, args)
      counters[key] = (counters[key] ?? 0) + change
      return result
    }
  }

  count(window, 'requestAnimationFrame', counts, 'frames')
  if (window.GPUDevice) {
    count(GPUDevice.prototype, 'destroy', counts, 'destroyed')
    count(GPUQueue.prototype, 'submit', counts, 'submissions')
  }
  const gl = WebGL2RenderingContext.prototype
  count(gl, 'drawArrays', counts, 'submissions')
  count(gl, 'drawElements', counts, 'submissions')
  for (const kind of [
    'Texture',
    'Framebuffer',
    'Renderbuffer',
    'Buffer',
    'Shader',
    'Program',
    'VertexArray',
  ]) {
    count(gl, 'create' + kind, counts.resources, kind)
    count(gl, 'delete' + kind, counts.resources, kind, -1)
  }
}

// Sample the actual composited canvas away from the HUD. A cleared drawing
// buffer read after presentation need not contain the presented pixels.
async function capture(page, name) {
  const png = await page.screenshot({ path: output + '/' + name + '.png' })
  const pixels = await page.evaluate(async (data) => {
    const image = new Image()
    image.src = 'data:image/png;base64,' + data
    await image.decode()
    const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
    return [0.1, 0.5, 0.9].map((fraction) => {
      ctx.drawImage(image, -Math.floor(image.width * fraction), 10 - image.height)
      return Array.from(ctx.getImageData(0, 0, 1, 1).data)
    })
  }, png.toString('base64'))
  log(name, pixels)
  for (const pixel of pixels) {
    assert.ok(pixel.every((v, i) => Math.abs(v - [2, 18, 50, 255][i]) <= 1))
  }
}

async function check(browser, name, backend, viewport, deviceScaleFactor) {
  const page = await browser.newPage({ viewport, deviceScaleFactor })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    const source = message.location().url
    if (['error', 'warning'].includes(message.type())) log(name, source, message.text())
    if (message.type() === 'error' && source !== url + 'favicon.ico') errors.push(message.text())
  })
  await page.addInitScript(instrument)
  await page.goto(url)
  const ready = () => page.getByText('Empty scene · ' + backend).waitFor({ timeout: 8000 })
  await ready()
  const size = await page.locator('#space').evaluate((canvas) => [canvas.width, canvas.height])
  const ratio = Math.min(2, deviceScaleFactor)
  assert.deepEqual(size, [viewport.width * ratio, viewport.height * ratio])
  await capture(page, name)

  const before = await page.evaluate(() => window.counts)
  assert.ok(before.submissions > 0)
  await page.waitForTimeout(200)
  assert.deepEqual(await page.evaluate(() => window.counts), before, 'idle renderer')
  const resizeMs = await page.evaluate(() => {
    const canvas = document.querySelector('#space')
    const samples = []
    for (let i = 0; i < 6; i++) {
      canvas.style.width = i % 2 ? '' : '99%'
      void canvas.clientWidth
      const start = performance.now()
      window.dispatchEvent(new Event('resize'))
      samples.push(performance.now() - start)
    }
    return samples
  })
  const after = await page.evaluate(() => window.counts)
  const sorted = resizeMs.toSorted((a, b) => a - b)
  const medianMs = (sorted[2] + sorted[3]) / 2
  log(name, browser.version(), { viewport, deviceScaleFactor, before, resizeMs, medianMs, after })
  assert.equal(after.submissions, before.submissions * 7)
  assert.deepEqual(after.resources, before.resources)
  if (backend === 'WebGL2') {
    const error = await page.locator('#space').evaluate((c) => c.getContext('webgl2').getError())
    assert.equal(error, 0)
  }
  await page.evaluate(() =>
    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })),
  )
  const disposed = await page.evaluate(() => window.counts)
  log(name, 'disposed', disposed)
  assert.ok(Object.values(disposed.resources).every((count) => count === 0))
  if (backend === 'WebGPU') assert.equal(disposed.destroyed, 1)

  await page.evaluate(() =>
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })),
  )
  await page.waitForFunction((previous) => window.counts.submissions > previous, after.submissions)
  await ready()
  await capture(page, name + '-restored')
  if (name === 'chrome') {
    await page.locator('#space').evaluate((c) => {
      window.loss = c.getContext('webgl2').getExtension('WEBGL_lose_context')
      window.loss.loseContext()
    })
    await page.getByText('Graphics interrupted.', { exact: false }).waitFor()
    await lostSurface(page, 'chrome-interrupted')
    await page.evaluate(() => window.loss.restoreContext())
    await ready()
    await capture(page, name + '-recovered')
    await page.evaluate(() => {
      window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }))
      window.loss.loseContext()
    })
    await page.locator('#space').waitFor({ state: 'hidden' })
    await page.evaluate(() =>
      window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })),
    )
    await page.getByText('Graphics interrupted.', { exact: false }).waitFor()
    await lostSurface(page, 'chrome-suspended-loss')
    await page.evaluate(() => window.loss.restoreContext())
    await ready()
    await capture(page, name + '-resumed')
  }
  assert.deepEqual(errors, [])
  await page.close()
}

async function lostSurface(page, name) {
  assert.equal(await page.locator('#space').isVisible(), false)
  assert.equal(await page.locator('#status').isVisible(), true)
  assert.equal(
    await page.locator('body').evaluate((e) => window.getComputedStyle(e).backgroundColor),
    'rgb(7, 11, 17)',
  )
  await page.screenshot({ path: output + '/' + name + '.png' })
}

async function unsupported(browser) {
  const page = await browser.newPage()
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'gpu', { value: undefined })
    const get = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type === 'webgl2' ? null : get.call(this, type, ...args)
    }
  })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(url)
  await page.getByText('Unable to start graphics.', { exact: false }).waitFor()
  await lostSurface(page, 'unsupported')
  assert.deepEqual(errors, [])
  await page.close()
}

await mkdir(output, { recursive: true })
const server = await preview()
try {
  for (const [name, engine, options, backend, viewport, dpr] of [
    ['chromium', chromium, { args }, 'WebGPU', { width: 1280, height: 720 }, 1],
    ['chrome', chromium, { channel: 'chrome' }, 'WebGL2', { width: 1440, height: 900 }, 1],
    ['webkit', webkit, {}, 'WebGL2', { width: 390, height: 844 }, 3],
  ]) {
    log(name, options)
    const browser = await engine.launch(options)
    try {
      await check(browser, name, backend, viewport, dpr)
      if (name === 'chromium') await unsupported(browser)
    } finally {
      await browser.close()
    }
  }
} finally {
  await server.close()
}
