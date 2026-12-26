// From the prepared repository run node tasks/ops/whole-game/hud/measure.mjs
// <production-directory> <output.json>. Use a fresh browser per build.
import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { argv } from 'node:process'
import { chromium } from '@playwright/test'
import { preview } from 'vite'

const [, , outDir, output] = argv
assert(outDir && output)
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
  const viewport = { width: 960, height: 600 }
  const page = await browser.newPage({ viewport })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => {
    globalThis.localStorage.setItem(
      'thegreatunknown.settings.v1',
      JSON.stringify({ preset: 'low', scale: 1 }),
    )
  })
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Performance.enable')
  async function metrics() {
    const { metrics } = await cdp.send('Performance.getMetrics')
    return Object.fromEntries(metrics.map((m) => [m.name, m.value]))
  }
  await page.goto(server.resolvedUrls.local[0] + 'play?mode=sol')
  await page.waitForSelector('body[data-flight=active]', { timeout: 60000 })
  const flight = await page.evaluate(() => {
    const w = globalThis
    const hud = w.document.querySelector('#hud')
    const data = { events: [], massChanges: 0, replaced: 0 }
    w.hudData = data
    const text = (s) => hud.querySelector(s).textContent
    let event
    function listen(key) {
      if (!key.isTrusted || key.repeat || (key.code !== 'Space' && key.type === 'keyup')) return
      const type =
        key.code === 'Space'
          ? key.type === 'keydown'
            ? 'ignite'
            : 'cut'
          : key.code === 'KeyV'
            ? 'camera'
            : key.code === 'Escape'
              ? hud.querySelector('.tgu-settings[open]')
                ? 'return'
                : text('.factor') === 'Paused'
                  ? 'resume'
                  : 'pause'
              : null
      if (type) event = { type, start: w.performance.now(), camera: text('.cycleView span') }
    }
    w.addEventListener('keydown', listen, true)
    w.addEventListener('keyup', listen, true)
    new w.MutationObserver((records) => {
      const stamp = w.performance.now()
      for (const record of records) {
        const node = record.type === 'characterData' ? record.target.parentNode : record.target
        if (node?.matches?.('.mass')) {
          data.massChanges++
          if (record.type === 'childList') data.replaced++
        }
      }
      if (!event) return
      const { type, start, camera } = event
      const published =
        type === 'camera'
          ? text('.cycleView span') !== camera
          : type === 'ignite'
            ? text('.thrust') === '100%'
            : type === 'cut'
              ? text('.thrust') === '0%'
              : type === 'return'
                ? !hud.querySelector('.tgu-settings') && !hud.querySelector('.tgu').hidden
                : text('.factor') === (type === 'pause' ? 'Paused' : '1×')
      if (published) {
        data.events.push({ type, ms: stamp - start })
        event = undefined
      }
    }).observe(hud, { childList: true, subtree: true, characterData: true, attributes: true })
    return {
      build: w.document.documentElement.dataset.build,
      backend: w.document.querySelector('#space').dataset.backend,
    }
  })
  assert.equal(flight.backend, 'webgl2')
  const samples = {}
  async function burn(view) {
    await page.evaluate(() => {
      globalThis.hudData.massChanges = globalThis.hudData.replaced = 0
    })
    const start = await metrics()
    await page.waitForTimeout(4000)
    const end = await metrics()
    const { massChanges, replaced } = await page.evaluate(() => globalThis.hudData)
    assert(massChanges > 0)
    const delta = Object.fromEntries(
      [
        'Timestamp',
        'LayoutCount',
        'RecalcStyleCount',
        'LayoutDuration',
        'RecalcStyleDuration',
        'ScriptDuration',
        'TaskDuration',
      ].map((name) => [name, end[name] - start[name]]),
    )
    samples[view] = { massChanges, replaced, ...delta }
  }
  // Wait for the observed DOM change. The time recorded above excludes
  // automation and polling delay, and does not include GPU completion.
  let count = 0
  async function action(name, method = 'press') {
    await page.keyboard[method](name)
    await page.waitForFunction((n) => globalThis.hudData.events.length === n, ++count, {
      timeout: 15000,
    })
  }
  await page.waitForTimeout(3000)
  await action('Space', 'down')
  await burn('chase')
  await action('v')
  await burn('cockpit')
  await action('Space', 'up')
  for (let i = 0; i < 7; i++) {
    await page.waitForTimeout(15 + i * 8)
    await action('Space', 'down')
    await page.waitForTimeout(60 - i * 7)
    await action('Space', 'up')
    await page.waitForTimeout(13 + i * 10)
    await action('v')
  }
  await action('Escape')
  await action('Escape')
  await page.keyboard.press(',')
  await page.waitForSelector('.tgu-settings[open]')
  await action('Escape')
  const { events } = await page.evaluate(() => globalThis.hudData)
  assert.equal(events.length, 27)
  assert.deepEqual(errors, [])
  await writeFile(
    output,
    JSON.stringify({ ...flight, viewport, version: browser.version(), samples, events }, null, 2) +
      '\n',
  )
} finally {
  await browser?.close()
  await server.close()
}
