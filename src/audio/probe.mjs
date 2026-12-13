// node src/audio/probe.mjs from the repo root on Boat.
/* global window, document, AudioContext, OfflineAudioContext, performance, FileReader, Blob */
import { chromium, webkit, firefox } from '@playwright/test'
import { createServer } from 'vite'
import assert from 'node:assert/strict'
import { log } from 'node:console'
import { mkdir } from 'node:fs/promises'
import { Buffer } from 'node:buffer'
import { execFileSync } from 'node:child_process'

const dir = 'artifacts/w9/mix'
await mkdir(dir, { recursive: true })

// Run on initial navigation. Playwright evaluate itself may activate a page.
async function setup() {
  const { createAudio } = await import('/src/audio/index.ts')
  const { createRandom } = await import('/src/core/index.ts')
  window.contexts = []
  window.AudioContext = class extends AudioContext {
    constructor(options) {
      super(options)
      window.contexts.push(this)
    }
  }
  const audio = (window.audio = createAudio(createRandom(402)))
  audio.cue('select')
  await audio.unlock()
  window.console.log('initial=' + audio.stats().state)
  document.querySelector('button').onclick = async () => {
    await Promise.all([audio.unlock(), audio.unlock()])
    window.opened = audio.stats().state
  }
}

async function measure(capture) {
  const { createRandom } = await import('/src/core/index.ts')
  const { createFlightSound } = await import('/src/audio/flight.ts')
  const { createMix } = await import('/src/audio/mix.ts')
  const controls = { throttle: 1, pitch: 0, roll: 0, yaw: 0, strafe: 1, surge: 0, lift: 0 }
  const ship = { fuel: 10, position: { x: 10, y: 0, z: 0 }, velocity: { x: 0, y: 240, z: 0 } }
  const primary = { body: { pole: { x: 0, y: 0, z: 1 }, spinRate: 1 } }
  const flight = { ship, controls, primary, paused: false, density: 0 }
  const session = { flight, settings: { volume: 1 }, view: 'cockpit' }
  const audio = window.audio
  const start = performance.now()
  for (let i = 0; i < 10000; i++) {
    audio.update(session, 1 / 60)
    audio.cue('select')
  }
  const result = { updatesMs: performance.now() - start, live: audio.stats() }
  audio.dispose()
  audio.dispose()
  audio.update(session, 0)
  audio.cue('jump')
  await audio.unlock()
  result.disposed = audio.stats().state

  const rate = 48000
  function levels(buffer, from = 0, to = buffer.duration) {
    let peak = 0
    let sum = 0
    for (let c = 0; c < 2; c++) {
      const data = buffer.getChannelData(c)
      for (let i = Math.round(rate * from); i < Math.round(rate * to); i++) {
        peak = Math.max(peak, Math.abs(data[i]))
        sum += data[i] ** 2
      }
    }
    return { peak, rms: Math.sqrt(sum / (2 * (to - from) * rate)) }
  }

  async function physical(view, density, throttle, strafe, exit = false) {
    Object.assign(controls, { throttle, strafe })
    session.view = view
    flight.density = density
    const ctx = new OfflineAudioContext(2, rate, rate)
    const sound = createFlightSound(ctx, createRandom(402).fork('audio/hull'), ctx.destination)
    sound.update(session, 0)
    if (exit) {
      session.view = 'chase'
      flight.density = 0
      sound.update(session, 0.5)
    }
    const data = await ctx.startRendering()
    sound.dispose()
    if (exit) result.beforeExit = levels(data, 0, 0.5)
    if (exit) return levels(data, 0.6)
    return levels(data)
  }
  result.exit = await physical('cockpit', 1, 1, 1, true)
  result.chase = await physical('chase', 0, 1, 1)
  result.photo = await physical('photo', 0, 1, 1)
  result.wind = await physical('photo', 1, 0, 0)
  result.thin = await physical('chase', 0.01, 0, 0)
  result.idle = await physical('cockpit', 0, 0, 0)
  result.burn = await physical('cockpit', 0, 1, 0)
  result.jet = await physical('cockpit', 0, 0, 1)
  ship.fuel = 0
  result.empty = await physical('cockpit', 0, 1, 1)
  ship.fuel = 10
  flight.density = 1.225
  result.loaded = await render(402, 1, 'jump')
  result.loadedMute = await render(402, 0, 'alert')
  flight.density = 0
  controls.strafe = 0
  controls.throttle = 0

  let reference
  async function render(seed, volume, cue) {
    const ctx = new OfflineAudioContext(2, 4 * rate, rate)
    const mix = createMix(ctx, createRandom(seed))
    session.settings.volume = volume
    mix.update(session)
    if (cue) mix.cue(cue)
    const data = await ctx.startRendering()
    mix.dispose()
    if (cue) return levels(data)
    // Two scores can carry the same energy at different times. Measure
    // the residual of time-aligned stereo samples against the first score.
    reference ??= data
    let squared = 0
    for (let channel = 0; channel < 2; channel++) {
      const a = reference.getChannelData(channel)
      const b = data.getChannelData(channel)
      for (let i = 0; i < a.length; i++) squared += (a[i] - b[i]) ** 2
    }
    return { ...levels(data), difference: Math.sqrt(squared / (2 * data.length)) }
  }
  result.score = await render(402, 1)
  result.repeat = await render(402, 5)
  result.quiet = await render(402, 0.5)
  result.other = await render(408, 1)
  result.muted = await render(402, 0)
  if (!capture) return result

  const ctx = new OfflineAudioContext(2, 26 * rate, rate)
  const mix = createMix(ctx, createRandom(402))
  session.settings.volume = 1
  mix.update(session)
  const changes = [
    [1.3, () => (controls.strafe = -1)],
    [1.5, () => (controls.strafe = 0)],
    [2.25, () => (controls.strafe = 1)],
    [2.55, () => (controls.strafe = 0)],
    [3, () => (controls.throttle = 0.35)],
    [4, () => (controls.throttle = 1)],
    [6, () => (session.view = 'chase')],
    [7, () => mix.cue('scan')],
    [9, () => (flight.density = 0.06)],
    [10, () => (flight.density = 0.55)],
    [11, () => (session.view = 'cockpit')],
    [11.25, () => (controls.strafe = 1)],
    [11.5, () => (controls.strafe = 0)],
    [12, () => (controls.throttle = 0)],
    [12.6, () => (flight.density = 0)],
    [13, () => (flight.paused = true)],
    [14, () => (flight.paused = false)],
    [15, () => mix.cue('discovery')],
    [17, () => (session.scanProgress = 0.6)],
    [19, () => (session.scanProgress = 1)],
    [21, () => (session.view = 'photo')],
    [25, () => (session.settings.volume = 0)],
  ]
  for (const [time, change] of changes) {
    ctx.suspend(time).then(() => {
      change()
      mix.update(session)
      return ctx.resume()
    })
  }
  const sample = await ctx.startRendering()
  mix.dispose()
  result.full = levels(sample)
  result.pause = levels(sample, 13.15, 13.9)
  result.fade = levels(sample, 25.2)
  const pcm = new Float32Array(sample.length * 2)
  for (let c = 0; c < 2; c++) {
    const data = sample.getChannelData(c)
    for (let i = 0; i < sample.length; i++) pcm[2 * i + c] = data[i]
  }
  const reader = new FileReader()
  await new Promise((resolve) => {
    reader.onload = resolve
    reader.readAsDataURL(new Blob([pcm]))
  })
  window.pcm = reader.result.split(',')[1]
  return result
}

async function check(engine, url) {
  const browser = await engine.launch()
  try {
    const page = await browser.newPage()
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
    await page.route(url, (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: `<link rel="icon" href="data:,"><button>Unlock</button><script type="module">(${setup})()</script>`,
      }),
    )
    const initial = page.waitForEvent('console', {
      predicate: (m) => m.text().startsWith('initial='),
      timeout: 5000,
    })
    await page.goto(url)
    assert.equal((await initial).text(), 'initial=locked')
    await page.getByRole('button').click()
    await page.waitForFunction(() => window.opened, null, { timeout: 5000 })
    assert.equal(await page.evaluate(() => window.opened), 'running')
    const r = await page.evaluate(measure, engine === chromium)
    const states = await page.evaluate(() => window.contexts.map((ctx) => ctx.state))
    log(engine.name(), browser.version(), r, { states, errors })
    assert.deepEqual(errors, [])
    assert.deepEqual(states, ['closed'])
    assert.equal(r.disposed, 'disposed')
    assert.ok(r.live.voices > 0 && r.live.voices < 12)
    for (const silent of [r.chase, r.photo, r.idle, r.empty, r.muted, r.exit])
      assert.equal(silent.peak, 0)
    assert.ok(r.beforeExit.rms > 0)
    assert.equal(r.loadedMute.peak, 0)
    assert.ok(r.loaded.peak <= 0.72 && r.loaded.rms > 0.01)
    assert.ok(r.wind.rms > r.thin.rms && r.thin.rms > 0)
    assert.ok(r.burn.rms > 0 && r.jet.rms > 0 && r.score.rms > 0)
    assert.ok(Math.abs(r.score.rms - r.repeat.rms) < 1e-6)
    assert.ok(r.repeat.difference < 1e-6)
    assert.ok(r.other.difference > 0.1 * r.score.rms)
    assert.ok(Math.abs(r.quiet.rms / r.score.rms - 0.5) < 0.001)
    if (engine === chromium) {
      assert.equal(r.pause.peak, 0)
      assert.equal(r.fade.peak, 0)
      assert.ok(r.full.peak <= 0.72 && r.full.rms > 0.01)
      const pcm = Buffer.from(await page.evaluate(() => window.pcm), 'base64')
      const wav = dir + '/flight.wav'
      const ffmpeg = (...args) =>
        execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...args], {
          input: args.includes('-') ? pcm : undefined,
        })
      ffmpeg('-f', 'f32le', '-ar', '48000', '-ac', '2', '-i', '-', wav)
      ffmpeg(
        '-i',
        wav,
        '-lavfi',
        'showspectrumpic=s=1280x640:scale=log:fscale=log',
        dir + '/spectrum.png',
      )
    }
  } finally {
    await browser.close()
  }
}

const server = await createServer({ server: { port: 5187 } })
await server.listen()
try {
  for (const engine of [chromium, webkit, firefox])
    await check(engine, server.resolvedUrls.local[0])
} finally {
  await server.close()
}
