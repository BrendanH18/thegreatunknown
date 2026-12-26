// xvfb-run -a node tests/m4-audio/playback.mjs
// Synthetic published readings, real foreground gestures and Web Audio.
/* global window, document, AudioContext, AudioNode, AbortController, localStorage */
import assert from 'node:assert/strict'
import { log } from 'node:console'
import { URL } from 'node:url'
import { chromium } from '@playwright/test'
import { build } from 'vite'

const result = await build({
  configFile: false,
  logLevel: 'error',
  build: {
    write: false,
    lib: { entry: 'tools/flight/return-audio/index.mjs', formats: ['es'] },
  },
})
const chunks = (Array.isArray(result) ? result[0] : result).output
const browser = await chromium.launch({ headless: false })
try {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
  })
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route('**/*', (route) => {
    const path = new URL(route.request().url()).pathname.slice(1)
    if (!path)
      return route.fulfill({
        contentType: 'text/html',
        body: '<meta name="viewport" content="width=device-width"><div class="ri-audio" style="float:right"></div>',
      })
    const chunk = chunks.find((c) => c.fileName === path)
    if (!chunk) return route.abort()
    return route.fulfill({ contentType: 'application/javascript', body: chunk.code })
  })
  await page.goto('https://audio.test/')
  async function mount(entry) {
    const { returnAudio } = await import('/' + entry)
    localStorage.setItem('thegreatunknown.settings.v1', JSON.stringify({ volume: 0.4 }))
    window.devices = []
    window.tones = 0
    window.AudioContext = class extends AudioContext {
      constructor(...args) {
        super(...args)
        window.devices.push(this)
      }
      createOscillator() {
        window.tones++
        return super.createOscillator()
      }
      async resume() {
        await super.resume()
        if (window.delay) await new Promise((resolve) => (window.finish = resolve))
      }
    }
    // Tap the same output connected to the destination. Do not replace it.
    const connect = AudioNode.prototype.connect
    AudioNode.prototype.connect = function (...args) {
      if (args[0] === this.context.destination) {
        window.tap = this.context.createAnalyser()
        connect.call(this, window.tap)
      }
      return connect.apply(this, args)
    }
    window.owner = new AbortController()
    window.audio = returnAudio(document.querySelector('.ri-audio'), window.owner.signal)
  }
  await page.evaluate(mount, chunks.find((c) => c.isEntry).fileName)
  const states = () => page.evaluate(() => window.devices.map((ctx) => ctx.state))
  const button = (name) => page.getByRole('button', { name, exact: true })
  const open = () => button('Sound').tap()
  const enable = async () => {
    await open()
    await button('Enable sound').tap()
    await button('Mute').waitFor()
  }
  const show = (tick, fuel, options = {}) =>
    page.evaluate(
      ({ tick, fuel, q, throttle = 0, load, paused, done, waiting }) => {
        const controls = { throttle, yaw: 0, pitch: 0, roll: 0, strafe: 0, lift: 0, surge: 0 }
        window.audio.show({
          paused,
          done,
          waiting,
          picture: {
            tick,
            fuel,
            controls,
            phase: load ? 'settling' : 'entry',
            contact: load ? { stats: { firstLoad: 0.002 } } : undefined,
            air: { bodyId: q ? 'earth' : null, dynamicPa: q || 0, density: q ? 0.2 : 0 },
          },
        })
      },
      { tick, fuel, ...options },
    )
  async function measure(label, audible) {
    const start = await page.evaluate(() => window.tap.context.currentTime)
    await page.waitForFunction((t) => window.tap.context.currentTime > t + 0.22, start)
    const peak = await page.evaluate(() => {
      const samples = new Float32Array(window.tap.fftSize)
      window.tap.getFloatTimeDomainData(samples)
      return Math.max(...samples.map(Math.abs))
    })
    log(label, peak)
    assert.ok(Number.isFinite(peak))
    assert.equal(peak > 0.00001, audible)
  }

  await show(0, 500)
  await open()
  assert.equal(await page.getByRole('slider').inputValue(), '40')
  await button('Enable sound').evaluate((b) => b.click())
  await button('Fly silent').tap()
  assert.deepEqual(await states(), [])
  await page.evaluate(() => (window.delay = true))
  await open()
  await button('Enable sound').tap()
  await page.waitForFunction(() => !!window.finish)
  await button('Cancel').tap()
  await page.evaluate(() => {
    window.delay = false
    window.finish()
  })
  assert.deepEqual(await states(), ['closed'])
  assert.equal(await page.evaluate(() => window.tones), 0)
  await enable()
  await show(1, 500, { throttle: 1 })
  await measure('unpaid vacuum', false)
  await show(2, 499, { throttle: 1 })
  await measure('paid hull', true)
  await show(2, 499, { paused: true })
  await measure('pause', false)
  await show(3, 499, { q: 8000 })
  await measure('atmosphere', true)
  await show(4, 499, { waiting: 'brake', q: 8000 })
  await measure('held decision', false)
  const before = await page.evaluate(() => window.tones)
  await show(5, 499, { load: true })
  await show(5, 499, { load: true })
  await show(6, 499, { load: true })
  assert.equal(await page.evaluate(() => window.tones), before + 1)
  await button('Mute').tap()
  assert.deepEqual(await states(), ['closed', 'closed'])
  await enable()
  await page.getByRole('slider').press('Home')
  assert.ok(await button('Enable sound').isDisabled())
  await page.getByRole('slider').press('End')
  assert.ok((await states()).every((s) => s === 'closed'))
  await button('Enable sound').press('Enter')
  await button('Mute').waitFor()
  await show(7, 498, { throttle: 1 })
  // Playwright emulates focus and may report both tabs visible. Require
  // actual loss of focus and closure without injecting a visibility event.
  const protocol = await context.newCDPSession(page)
  await protocol.send('Emulation.setFocusEmulationEnabled', { enabled: false })
  const other = await context.newPage()
  await other.bringToFront()
  await page.waitForFunction(
    () => !document.hasFocus() && window.devices.at(-1).state === 'closed',
    null,
    { polling: 100 },
  )
  await other.close()
  await page.bringToFront()
  await show(8, 497, { throttle: 1 })
  assert.ok((await states()).every((s) => s === 'closed'))
  await enable()
  await show(9, 496, { done: true })
  // The end of the mission retires sound before its owner does.
  assert.equal(await page.getByRole('button').count(), 0)
  assert.deepEqual(await states(), Array(5).fill('closed'))
  await page.evaluate(() => window.owner.abort())
  assert.deepEqual(errors, [])
  log(browser.version(), 'cancel, mute, zero, tab blur and end', await states())
} finally {
  await browser.close()
}
