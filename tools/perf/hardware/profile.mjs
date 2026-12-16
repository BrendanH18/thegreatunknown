// Run from the staged bundle only. Browser traffic terminates in a read-only
// offline route. Nothing in this directory is imported by the shipped game.
import { strict as assert } from 'node:assert'
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync, renameSync } from 'node:fs'
import { URL } from 'node:url'
import { argv } from 'node:process'
import process from 'node:process'
import { performance } from 'node:perf_hooks'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium } from './core/index.mjs'
import { observe, hardware, summarize } from './trace.mjs'
import { discover } from './driver.mjs'
import { installTiming, timingStats } from './timing.mjs'
import { visit } from './hole.mjs'
import {
  activity,
  earthRows,
  flightGL,
  gpuProcess,
  identity,
  processEvidence,
  timedInput,
} from './proof.mjs'
import { adapterInfo, corroborated, graphics, options, origin, select } from './browser.mjs'

const mode = argv[2]
assert(['rehearse', 'reject', 'hardware', 'rehearse-gl', 'reject-gl'].includes(mode))
const real = mode === 'hardware'
const output = 'results-' + mode
const save = (path, data) => {
  const json = JSON.stringify(data) + '\n'
  assert(json.length <= 1048576)
  writeFileSync(output + '/pending', json)
  renameSync(output + '/pending', output + '/' + path)
}
const sha = readFileSync('revision', 'utf8').trim()
assert.match(sha, /^[a-f0-9]{40}$/)
const viewport = real ? { width: 2560, height: 1440 } : { width: 960, height: 600 }
const samples = []
const evidence = {
  schema: 2,
  sha,
  mode,
  viewport,
  verified: false,
  samples,
  gpuDurationMs: null,
  stack: JSON.parse(readFileSync('stack.json', 'utf8')),
  result: real ? 'hardware-refused' : 'cpu-incomplete',
}
function checkpoint(failure) {
  evidence.failure = failure
  save('summary.json', evidence)
}
let sensor, browser, page
async function canvasProof(page) {
  const { vendor, renderer, ...state } = await page.evaluate(() => globalThis.flightCanvas())
  return { ...state, unmasked: identity(vendor, renderer) }
}
async function orbitState(page) {
  const state = await page.evaluate(() => {
    const read = (selector) => globalThis.document.querySelector(selector).textContent
    return {
      earth: read('.state small') === 'Earth',
      altitudeKm: read('.altUnit') === 'km' ? Number(read('.alt')) : null,
      speedKmS: read('.speedUnit') === 'km/s' ? Number(read('.speed')) : null,
      fuelKg: Number(read('.fuel').match(/\d+/)[0]),
      coasting: read('.thrust') === '0%',
      normal: read('.factor') === '1×',
    }
  })
  assert(
    state.earth && state.coasting && state.normal && state.altitudeKm > 0 && state.speedKmS > 0,
  )
  return state
}
async function run() {
  checkpoint('vulkan')
  const { report, variables, smi, failure } = discover(real)
  evidence.vulkan = report
  evidence.card = report.card?.model
  if (failure) {
    checkpoint(failure)
    assert.fail()
  }
  evidence.attempts = []
  checkpoint('browser-preflight')
  const choice = await select(chromium, mode, variables, evidence.attempts)
  if (!choice) checkpoint('browser-preflight')
  assert(choice)
  evidence.choice = choice
  const gl = choice.endsWith('-gl')
  evidence.requestedBackend = gl ? 'webgl2' : 'webgpu'
  evidence.workUnit = gl ? 'draw-call' : 'queue-submit'
  if (real) {
    checkpoint('idle')
    sensor = spawn(
      smi,
      [
        '--query-gpu=utilization.gpu,memory.used,power.draw',
        '--format=csv,noheader,nounits',
        '-lms',
        '200',
      ],
      { env: variables, stdio: ['ignore', 'pipe', 'ignore'] },
    )
    sensor.on('error', () => {
      evidence.sensorError = true
    })
    let pending = ''
    sensor.stdout.on('data', (chunk) => {
      pending += chunk
      const lines = pending.split('\n')
      pending = lines.pop()
      if (pending.length > 1024) {
        evidence.sensorError = true
        sensor.kill()
      }
      for (const row of lines) {
        if (!/^\d{1,3}, *\d{1,7}, *(?:\d+(?:\.\d+)?|\[N\/A\])$/.test(row)) {
          evidence.sensorError = true
          continue
        }
        const [busy, used, watts] = row.split(',').map(Number)
        if (samples.length < 1000) samples.push({ at: performance.now(), busy, used, watts })
        else evidence.sensorError = true
      }
    })
    // A cold nvidia-smi can take longer than a second to produce its
    // first reading. Do not begin the flight until the baseline exists.
    const sensorDeadline = performance.now() + 5000
    await delay(1600)
    while (!evidence.sensorError && samples.length < 4 && performance.now() < sensorDeadline) {
      await delay(100)
    }
    assert(!evidence.sensorError && samples.length >= 4)
    evidence.idleEnd = performance.now()
  }
  checkpoint('flight-launch')
  browser = await chromium.launch(options(choice, variables))
  evidence.browser = browser.version()
  evidence.graphics = await graphics(browser)
  checkpoint('flight-adapter')
  if (real && !gl) assert(corroborated(evidence.graphics))
  const session = await browser.newContext({
    viewport,
    deviceScaleFactor: 1,
    serviceWorkers: 'block',
  })
  const { headers, types } = JSON.parse(readFileSync('routes.json', 'utf8'))
  const requested = []
  const errors = []
  await session.route('**/*', (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const path = url.pathname === '/' ? '/index.html' : url.pathname
    if (
      request.method() !== 'GET' ||
      url.origin !== origin ||
      url.search ||
      !Object.hasOwn(types, path)
    ) {
      errors.push('unexpected request')
      return route.abort()
    }
    requested.push(path)
    return route.fulfill({ path: 'site' + path, headers, contentType: types[path] })
  })
  page = await session.newPage()
  page.setDefaultTimeout(35000)
  evidence.errors = errors
  evidence.requested = requested
  page.on('pageerror', () => errors.push('page-error'))
  await page.addInitScript({
    content: '(' + installTiming.toString() + ')();(' + observe.toString() + ')()',
  })
  evidence.loadStart = performance.now()
  await page.goto(origin)
  await page.waitForFunction(
    () =>
      globalThis.flightTrace.adapters.length ||
      globalThis.document.body?.dataset.flight === 'active',
  )
  const adapters = await page.evaluate(() => globalThis.flightTrace.adapters)
  evidence.adapters = adapters.map(adapterInfo)
  if (mode === 'reject') {
    assert(adapters.length && !hardware(adapters), 'Expected a rejected software adapter')
    evidence.rejected = true
    evidence.result = 'cpu-rejected'
    return
  }
  if (real && !gl) assert(hardware(adapters), 'Software or unverified adapter')
  checkpoint('flight-startup')
  await page.waitForFunction(() => globalThis.flightTrace.times.length >= 12)
  const startup = await page.evaluate(() => {
    const canvas = globalThis.document.getElementById('space')
    return {
      width: canvas.width,
      height: canvas.height,
      backend: canvas.dataset.backend,
      sha: globalThis.document.documentElement.dataset.build,
      ready: globalThis.performance.getEntriesByName('flight-ready')[0].startTime,
      isolated: globalThis.crossOriginIsolated,
    }
  })
  evidence.startup = startup
  evidence.canvas = await canvasProof(page)
  assert.equal(startup.backend, evidence.requestedBackend)
  assert.equal(evidence.canvas.backend, startup.backend)
  evidence.backend = startup.backend
  assert(Number.isFinite(startup.ready) && startup.ready > 0)
  assert(evidence.canvas.sameCanvas && evidence.canvas.live && !evidence.canvas.mixed)
  if (gl) assert.equal(adapters.length, 0)
  assert.equal(startup.sha, sha)
  assert(startup.isolated && startup.width === viewport.width && startup.height === viewport.height)
  const initial = await orbitState(page)
  assert.equal(initial.altitudeKm, 400)
  assert(initial.speedKmS > 7.6 && initial.speedKmS < 7.8)
  evidence.orbit = [initial]
  const readings = [initial.fuelKg]
  assert.equal(readings[0], 18000)
  evidence.readings = readings
  const before = await gpuProcess(browser)
  if (mode === 'reject-gl') {
    assert.equal(evidence.canvas.unmasked.renderer, 'software')
    evidence.finalCanvas = await canvasProof(page)
    evidence.finalGraphics = await graphics(browser)
    evidence.process = processEvidence(before, await gpuProcess(browser))
    assert(
      !flightGL(
        evidence.canvas,
        evidence.finalCanvas,
        evidence.graphics,
        evidence.finalGraphics,
        evidence.process,
        adapters,
      ),
    )
    evidence.rejected = true
    evidence.result = 'cpu-rejected'
    return
  }
  evidence.burnWindows = []
  checkpoint('burns')
  const dwell = (n) =>
    page.evaluate(
      (count) =>
        new Promise((done) => {
          function next() {
            if (--count === 0) done()
            else globalThis.requestAnimationFrame(next)
          }
          globalThis.requestAnimationFrame(next)
        }),
      n,
    )
  for (let burn = 0; burn < 2; burn++) {
    if (burn === 1) {
      checkpoint('stream')
      await page.waitForFunction(
        () =>
          globalThis.flightTrace.uploads.some(
            (t) =>
              t.mip === 0 &&
              t.width === 8192 &&
              t.bytes === t.width * t.height &&
              t.y + t.height === 4096,
          ),
        undefined,
        { timeout: 55000 },
      )
      await dwell(8)
    }
    checkpoint(burn ? 'second' : 'first')
    await page.keyboard.down('Space')
    await page.waitForFunction(
      () => globalThis.document.querySelector('.thrust').textContent === '100%',
    )
    const activeStart = performance.now()
    await dwell(real ? 120 : 14)
    evidence.burnWindows.push([activeStart, performance.now()])
    await page.keyboard.up('Space')
    await page.waitForFunction(
      () => globalThis.document.querySelector('.thrust').textContent === '0%',
    )
    await dwell(real ? 90 : 10)
    const state = await orbitState(page)
    evidence.orbit.push(state)
    readings.push(state.fuelKg)
    assert(readings.at(-1) < readings.at(-2))
  }
  const trace = await page.evaluate(() => {
    globalThis.flightTrace.timer = globalThis.endTiming()
    globalThis.flightTrace.finished = true
    return globalThis.flightTrace
  })
  evidence.loadEnd = performance.now()
  trace.adapters = trace.adapters.map(adapterInfo)
  save('flight.json', trace)
  checkpoint('trace')
  assert(!trace.hidden && !trace.overflow)
  assert(timedInput(trace.inputs))
  evidence.inputs = trace.inputs
  evidence.maps = requested.filter((p) => p.startsWith('/worlds/earth/'))
  assert.deepEqual(evidence.maps.toSorted(), [
    '/worlds/earth/cloud.webp',
    '/worlds/earth/day-4096.webp',
    '/worlds/earth/day-8192.webp',
    '/worlds/earth/lights-4096.bin',
    '/worlds/earth/lights-8192.bin',
  ])
  evidence.stages = summarize(trace)
  evidence.timer = timingStats(trace.timer, trace.times)
  evidence.gpuDurationMs = evidence.timer.observedP95Ms
  evidence.largeCopies = earthRows(trace.uploads)
  assert(evidence.largeCopies.every(Boolean))
  assert(
    ['/craft.bin', '/earth-detail.bin', '/catalogue/hyg-4.4.bin'].every((path) =>
      requested.includes(path),
    ),
  )
  evidence.finalCanvas = await canvasProof(page)
  evidence.finalGraphics = await graphics(browser)
  evidence.process = processEvidence(before, await gpuProcess(browser))
  assert(
    evidence.finalCanvas.backend === evidence.backend &&
      evidence.finalCanvas.sameCanvas &&
      evidence.finalCanvas.live &&
      !evidence.finalCanvas.mixed,
  )
  if (real) {
    evidence.flightSampleCount = samples.length
    evidence.flightSensorError = !!evidence.sensorError
    evidence.activity = evidence.burnWindows.map(([first, last]) =>
      activity(samples, evidence.idleEnd, first, last),
    )
  }
  // Preserve both images and counter results even if the final hardware
  // identity or activity test fails. These draws are outside the trace.
  checkpoint('flight-pixels')
  const orbit = await page.screenshot({ path: output + '/orbit.png' })
  await page.keyboard.down('Space')
  await page.waitForFunction(
    () => globalThis.document.querySelector('.thrust').textContent === '100%',
  )
  await dwell(6)
  const burn = await page.screenshot({ path: output + '/burn.png' })
  await page.keyboard.up('Space')
  assert.deepEqual(errors, [])
  assert(!orbit.equals(burn))
  if (real) {
    checkpoint('flight-device')
    if (gl) {
      assert.equal(
        evidence.attempts.at(-1).graphics.devices[0].deviceId,
        evidence.graphics.devices[0].deviceId,
      )
      assert(
        flightGL(
          evidence.canvas,
          evidence.finalCanvas,
          evidence.graphics,
          evidence.finalGraphics,
          evidence.process,
          trace.adapters,
        ),
      )
    } else {
      assert(
        hardware(trace.adapters) &&
          [evidence.graphics, evidence.finalGraphics].every(
            (g) =>
              corroborated(g) &&
              g.gl === 'nvidia' &&
              g.stack.renderer === 'nvidia' &&
              g.stack.vendor === 'nvidia',
          ) &&
          evidence.graphics.devices[0].deviceId === evidence.finalGraphics.devices[0].deviceId &&
          evidence.process.stable &&
          evidence.process.cpuAdvanced &&
          evidence.process.bound,
      )
    }
    checkpoint('activity')
    assert(!evidence.flightSensorError && evidence.activity.every((a) => a?.verified))
  } else if (gl) {
    assert.equal(evidence.canvas.unmasked.renderer, 'software')
  } else {
    assert(!hardware(trace.adapters))
  }
  checkpoint('flight-pixels')
  // The API can accept submissions while the compositor shows only the HUD.
  // Look for the lit limb and hull away from all text in this fixed chase view.
  evidence.pixels = []
  for (const image of [orbit, burn]) {
    const pixels = await page.evaluate(async (encoded) => {
      const bytes = Uint8Array.from(globalThis.atob(encoded), (s) => s.charCodeAt(0))
      const bmp = await globalThis.createImageBitmap(new globalThis.Blob([bytes]))
      const { width, height } = bmp
      const ctx = new globalThis.OffscreenCanvas(width, height).getContext('2d')
      ctx.drawImage(bmp, 0, 0)
      bmp.close()
      const { data } = ctx.getImageData(0, 0, width, height)
      let blue = 0
      let bright = 0
      for (let y = Math.floor(height * 0.36); y < height * 0.76; y++)
        for (let x = Math.floor(width * 0.18); x < width * 0.65; x++) {
          const i = 4 * (width * y + x)
          if (data[i + 2] > 55 && data[i + 2] - data[i] > 25) blue++
          if (data[i] > 105 && data[i + 1] > 95) bright++
        }
      return { blue, bright, area: width * height }
    }, image.toString('base64'))
    evidence.pixels.push(pixels)
    assert(
      pixels.blue > 0.001 * pixels.area && pixels.bright > 0.0003 * pixels.area,
      'Blank or unexpected flight view',
    )
  }
  evidence.flightErrors = errors.length
  checkpoint('observatory')
  await visit(page, browser, output, evidence, real)
  evidence.verified = real
  evidence.result = (real ? 'hardware-' : 'cpu-') + evidence.backend
  evidence.completed = true
}
try {
  await run()
  delete evidence.failure
} catch {
  process.exitCode = 1
  save('summary.json', evidence)
  if (page && !existsSync(output + '/flight.json')) {
    // Preserve successful phases of a partial run without exposing driver strings.
    try {
      const trace = await page.evaluate(() => globalThis.flightTrace)
      trace.adapters = trace.adapters.map(adapterInfo)
      save('flight.json', trace)
    } catch {
      evidence.traceUnavailable = true
    }
  }
  if (page && !existsSync(output + '/orbit.png')) {
    try {
      const path = output + '/orbit.png'
      await page.screenshot({ path, timeout: 4000 })
      evidence.diagnosticImage = true
    } catch {
      evidence.diagnosticImage = false
    }
  }
} finally {
  sensor?.kill()
  await browser?.close().catch(() => {})
  save('summary.json', evidence)
}
