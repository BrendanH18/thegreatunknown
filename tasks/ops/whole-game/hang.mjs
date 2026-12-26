// Simulate a compositor that withholds animation callbacks in a visible tab.
// Keep setTimeout, input and the document timeline live.
import assert from 'node:assert/strict'
import { log } from 'node:console'
import { argv } from 'node:process'
import { chromium } from '@playwright/test'
import { preview } from 'vite'

const [, , outDir, revision] = argv
assert(outDir && /^[0-9a-f]{40}$/.test(revision))
const server = await preview({ build: { outDir }, preview: { host: '127.0.0.1', port: 0 } })
let browser
try {
  browser = await chromium.launch({
    args: [
      '--disable-blink-features=WebGPU',
      '--disable-webgpu',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
    ],
  })
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => {
    const w = globalThis
    w.localStorage.setItem(
      'thegreatunknown.settings.v1',
      JSON.stringify({ preset: 'low', scale: 1 }),
    )
    const request = w.requestAnimationFrame.bind(w)
    const cancel = w.cancelAnimationFrame.bind(w)
    let suspended = false,
      next = -1
    const held = new Map()
    w.requestAnimationFrame = (callback) => {
      if (!suspended) return request(callback)
      const id = next--
      held.set(id, callback)
      return id
    }
    w.cancelAnimationFrame = (id) => {
      if (!held.delete(id)) cancel(id)
    }
    w.freezeDisplay = () =>
      new Promise((resolve) => {
        suspended = true
        request(() => resolve(held.size))
      })
    w.thawDisplay = () => {
      suspended = false
      for (const callback of held.values()) request(callback)
      held.clear()
    }
  })
  await page.goto(server.resolvedUrls.local[0] + 'play?mode=sol')
  await page.waitForSelector('body[data-flight=active]')
  assert.equal(await page.locator('html').getAttribute('data-build'), revision)
  await page.keyboard.down('Space')
  await page.waitForFunction(
    () => globalThis.document.querySelector('.thrust')?.textContent === '100%',
  )
  assert((await page.evaluate(() => globalThis.freezeDisplay())) > 0)
  const readings = await page.evaluate(async () => {
    const w = globalThis
    const results = []
    for (const ms of [0, 1500, 13500]) {
      await new Promise((resolve) => w.setTimeout(resolve, ms))
      results.push({
        fuel: Number(w.document.querySelector('.mass').textContent.split(' ')[0]),
        at: w.performance.now(),
        hidden: w.document.hidden,
      })
    }
    return results
  })
  await page.keyboard.up('Space')
  await page.evaluate(() => globalThis.thawDisplay())
  await page.waitForFunction(
    () => globalThis.document.querySelector('.thrust')?.textContent === '0%',
  )
  await page.keyboard.press('Backquote')
  await page.waitForFunction(() =>
    globalThis.document.querySelector('pre.telemetry')?.textContent.includes('droppedSeconds'),
  )
  const clock = await page.locator('pre.telemetry').textContent()
  const dropped = Number(clock.match(/droppedSeconds ([\d.]+)/)?.[1])
  const interim = Number(clock.match(/interim (\d+)/)?.[1])
  log({ revision, readings, dropped, interim, errors })
  assert(readings.every((r) => !r.hidden && Number.isFinite(r.fuel)))
  assert(readings[0].fuel > readings[1].fuel && readings[0].fuel - readings[1].fuel < 70)
  assert.equal(readings[1].fuel, readings[2].fuel)
  assert(dropped >= 13 && interim > 0)
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
