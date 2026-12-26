// node src/audio/probe.mjs from the repo root on Boat.
/* global window, document, AudioContext, OfflineAudioContext, performance, FileReader, Blob */
import { chromium, webkit, firefox } from '@playwright/test'
import { createServer } from 'vite'
import assert from 'node:assert/strict'
import { log } from 'node:console'
import { mkdir } from 'node:fs/promises'
import { Buffer } from 'node:buffer'
import { execFileSync } from 'node:child_process'
import { env } from 'node:process'

const dir = env.OUT ?? 'artifacts/w9/adaptive'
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
  const primary = {
    soi: 1000,
    body: { id: 'earth', radius: 9, pole: { x: 0, y: 0, z: 1 }, spinRate: 1 },
  }
  const flight = {
    ship,
    controls,
    primary,
    sources: [primary],
    altitude: 1,
    orbit: { energy: -1 },
    paused: false,
    density: 0,
  }
  const session = {
    flight,
    settings: { volume: 1 },
    view: 'cockpit',
    journal: { discoveries: [] },
    scanProgress: 0,
  }
  const audio = window.audio
  const start = performance.now()
  for (let i = 0; i < 10000; i++) {
    audio.update(session, 1 / 60)
    audio.cue('select')
  }
  const result = { updatesMs: performance.now() - start, live: audio.stats() }
  // Interrupt an active cue on the gesture-owned clock. Rebuilding the
  // graph must neither replay held thrust nor admit the same discovery.
  audio.cue('discovery')
  result.beforeSuspend = audio.stats()
  const liveContext = window.contexts[0]
  await liveContext.suspend()
  audio.update(session, 0)
  await liveContext.resume()
  audio.update(session, 0)
  audio.cue('discovery')
  result.rebuilt = audio.stats()
  audio.dispose()
  audio.dispose()
  audio.update(session, 0)
  audio.cue('jump')
  await audio.unlock()
  result.disposed = audio.stats().state

  const rate = 48000
  function levels(buffer, from = 0, to = buffer.duration) {
    let peak = 0
    let step = 0
    let sum = 0
    for (let c = 0; c < 2; c++) {
      const data = buffer.getChannelData(c)
      for (let i = Math.round(rate * from); i < Math.round(rate * to); i++) {
        peak = Math.max(peak, Math.abs(data[i]))
        if (i) step = Math.max(step, Math.abs(data[i] - data[i - 1]))
        sum += data[i] ** 2
      }
    }
    return { peak, step, rms: Math.sqrt(sum / (2 * (to - from) * rate)) }
  }

  // Hann-windowed Goertzel bins around the sustained entrance, both channels.
  function spectrum(buffer) {
    const n = 2048
    const bands = [0, 0, 0]
    for (let c = 0; c < 2; c++) {
      const samples = buffer.getChannelData(c).slice(rate * 2, rate * 2 + n)
      for (let i = 0; i < n; i++) samples[i] *= 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n)
      for (let k = 1; k <= n / 2; k++) {
        const hz = (k * rate) / n
        const factor = 2 * Math.cos((2 * Math.PI * k) / n)
        let a = 0,
          b = 0
        for (let i = 0; i < n; i++) {
          const next = samples[i] + factor * a - b
          b = a
          a = next
        }
        bands[hz < 250 ? 0 : hz < 2000 ? 1 : 2] += a * a + b * b - factor * a * b
      }
    }
    const total = bands.reduce((a, b) => a + b)
    return bands.map((power) => power / total)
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
  // The same wind in both recordings. The pilot already inside should
  // hear one creak. Changing view under load must not retrigger it.
  async function descent(inside) {
    const ctx = new OfflineAudioContext(2, rate, rate)
    const sound = createFlightSound(ctx, createRandom(402).fork('audio/hull'), ctx.destination)
    const drive = (time, q, cabin) => sound.drive(controls, q, cabin, false, false, time)
    drive(0, 0, inside)
    drive(0.1, 9000, true)
    drive(0.2, 12000, true)
    drive(0.3, 0, false)
    drive(0.4, 12000, true)
    sound.mute(0.6)
    const data = await ctx.startRendering()
    sound.dispose()
    return { data, count: sound.stats.creaks }
  }
  const entry = await descent(true)
  const switched = await descent(false)
  for (let c = 0; c < 2; c++) {
    const samples = entry.data.getChannelData(c)
    const baseline = switched.data.getChannelData(c)
    for (let i = 0; i < samples.length; i++) samples[i] -= baseline[i]
  }
  result.flex = {
    count: entry.count,
    switched: switched.count,
    pulse: levels(entry.data, 0.1, 0.3),
    cancelled: levels(entry.data, 0.38),
  }
  ship.fuel = 0
  result.empty = await physical('cockpit', 0, 1, 1)
  ship.fuel = 10
  flight.density = 1.225
  result.loaded = await render(402, 1, 'jump')
  result.loadedMute = await render(402, 0, 'alert')
  result.cost = []
  for (let i = 0; i < 4; i++) {
    for (const music of i % 2 ? [1, 0] : [0, 1]) {
      const ctx = new OfflineAudioContext(2, 4 * rate, rate)
      const mix = createMix(ctx, createRandom(402), music)
      session.settings.volume = 1
      mix.update(session)
      const start = performance.now()
      for (let j = 0; j < 10000; j++) mix.update(session)
      const ready = performance.now()
      const data = await ctx.startRendering()
      const rendered = performance.now()
      result.cost.push({ music, updatesMs: ready - start, renderMs: rendered - ready })
      const levelsNow = { ...levels(data), bands: spectrum(data), voices: mix.stats().voices }
      if (music) result.withScore = levelsNow
      else result.noScore = levelsNow
      mix.dispose()
    }
  }
  ship.velocity.y = 10
  session.view = 'photo'
  result.coRotating = await render(402, 1, null, 0)
  ship.velocity.y = 240
  flight.density = 0
  result.vacuum = await render(402, 1, null, 0)
  result.alert = await render(402, 1, 'alert', 0)
  session.view = 'cockpit'
  controls.strafe = 0
  controls.throttle = 0

  let reference
  // Resume even if a change throws. A suspended clock never finishes rendering.
  async function at(ctx, time, change) {
    await ctx.suspend(time)
    try {
      change()
    } finally {
      await ctx.resume()
    }
  }
  async function render(seed, volume, cue, music = 1, compare = false) {
    const ctx = new OfflineAudioContext(2, 4 * rate, rate)
    const mix = createMix(ctx, createRandom(seed), music)
    session.settings.volume = volume
    mix.update(session)
    if (cue) mix.cue(cue)
    const data = await ctx.startRendering()
    mix.dispose()
    if (!compare) return levels(data)
    // Equal energy need not imply equal sound. Null aligned stereo samples
    // against the same-seed reference before computing residual RMS.
    reference ??= data
    let sum = 0
    for (let c = 0; c < 2; c++) {
      const a = reference.getChannelData(c)
      const b = data.getChannelData(c)
      for (let i = 0; i < a.length; i++) sum += (a[i] - b[i]) ** 2
    }
    return {
      ...levels(data),
      difference: Math.sqrt(sum / (2 * data.length)),
      tail: levels(data, 0.67, 0.82).rms,
      bands: spectrum(data),
    }
  }
  result.score = await render(402, 1, null, 1, true)
  result.repeat = await render(402, 5, null, 1, true)
  result.ducked = await render(402, 1, 'alert', 1, true)
  result.quiet = await render(402, 0.5)
  // 408 shares the first Earth chord with 402. 209 has a different key.
  result.other = await render(209, 1, null, 1, true)
  // Same seed, volume and silent hull. Isolate a coast and an outbound
  // approach to the sphere boundary from UI and physical sounds.
  flight.orbit.energy = 1
  result.escape = await render(402, 1)
  ship.position.x = 910
  ship.velocity.x = 1
  result.approach = await render(402, 1)
  ship.position.x = 10
  ship.velocity.x = 0
  flight.orbit.energy = -1
  result.muted = await render(402, 0)
  session.settings.volume = 1
  const events = new OfflineAudioContext(2, rate, rate)
  const adaptive = createMix(events, createRandom(402))
  adaptive.update(session)
  adaptive.cue('select')
  adaptive.cue('jump')
  adaptive.update(session)
  result.jump = adaptive.stats()
  adaptive.mute()
  adaptive.cue('jump')
  session.journal.discoveries.push({ first: true })
  adaptive.update(session)
  result.restart = adaptive.stats()
  adaptive.dispose()
  if (events.suspend) {
    const signals = createMix(events, createRandom(402), 0)
    signals.update(session)
    signals.cue('discovery')
    const pauses = [
      at(events, 0.055, () => signals.mute()),
      at(events, 0.061, () => signals.update(session)),
    ]
    const [sample] = await Promise.all([events.startRendering(), ...pauses])
    result.attack = levels(sample, 0, 0.05)
    result.stale = levels(sample, 0.09)
    signals.dispose()
  }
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
    [10, () => (session.view = 'cockpit')],
    [11, () => (flight.density = 0.55)],
    [11.25, () => (controls.strafe = 1)],
    [11.5, () => (controls.strafe = 0)],
    [12, () => (controls.throttle = 0)],
    [12.6, () => (flight.density = 0)],
    [13, () => (flight.paused = true)],
    [14, () => (flight.paused = false)],
    [
      15,
      () => {
        session.journal.discoveries.push({ first: true })
        mix.cue('discovery')
      },
    ],
    [17, () => (session.scanProgress = 0.6)],
    [19, () => (session.scanProgress = 1)],
    [21, () => (session.view = 'photo')],
    [25, () => (session.settings.volume = 0)],
  ]
  const pauses = changes.map(([time, change]) =>
    at(ctx, time, () => {
      change()
      mix.update(session)
    }),
  )
  const [sample] = await Promise.all([ctx.startRendering(), ...pauses])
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
    assert.equal(r.live.voices, 4)
    assert.equal(r.beforeSuspend.last, 'discovery')
    assert.equal(r.rebuilt.interruptions, 1)
    assert.equal(r.rebuilt.suppressed, 1)
    assert.equal(r.rebuilt.cues + r.rebuilt.cueVoices, 0)
    assert.equal(r.jump.scene, 'jump')
    assert.equal(r.jump.cueVoices, 1)
    assert.equal(r.restart.scene, 'orbit')
    if (engine !== firefox) {
      assert.ok(r.attack.peak > 0.01)
      assert.equal(r.stale.peak, 0)
    }
    for (const silent of [r.chase, r.photo, r.idle, r.empty, r.muted, r.exit])
      assert.equal(silent.peak, 0)
    assert.ok(r.beforeExit.rms > 0)
    assert.equal(r.loadedMute.peak, 0)
    assert.ok(r.loaded.peak <= 0.72 && r.loaded.rms > 0.01)
    assert.ok(r.wind.rms > r.thin.rms && r.thin.rms > 0)
    assert.equal(r.flex.count, 1)
    assert.equal(r.flex.switched, 0)
    assert.ok(r.flex.pulse.rms > 0.001 && r.flex.pulse.peak < 0.15)
    assert.equal(r.flex.cancelled.peak, 0)
    assert.ok(r.burn.rms > 0 && r.jet.rms > 0 && r.score.rms > 0)
    assert.ok(r.repeat.difference < 1e-6)
    assert.ok(r.other.difference > 0.1 * r.score.rms)
    assert.ok(r.escape.rms > 0 && r.escape.rms < 0.6 * r.score.rms)
    assert.ok(r.approach.rms > r.score.rms && r.approach.step < 0.005)
    assert.equal(r.vacuum.peak, 0)
    assert.equal(r.coRotating.peak, 0)
    assert.ok(r.alert.peak > 0.01)
    assert.equal(r.noScore.voices, 0)
    assert.equal(r.withScore.voices, 4)
    for (const mix of [r.noScore, r.withScore]) {
      assert.ok(mix.peak <= 0.72 && mix.rms > 0.01 && mix.step < 0.5)
      assert.ok(mix.bands.every((power) => power > 0))
    }
    assert.ok(r.score.bands[2] < 0.01 && r.score.step < 0.005)
    // After the second alert tone ends but before the duck releases.
    assert.ok(Math.abs(r.ducked.tail / r.score.tail - 0.28) < 0.01)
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
