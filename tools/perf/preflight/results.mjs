// Run from the trusted clean Boat checkout. Never load code from the results.
import { Buffer } from 'node:buffer'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { lstatSync, readdirSync, readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { createRequire } from 'node:module'
import { argv, stdout } from 'node:process'
import { activity, earthRows, flightGL, supported, timedInput } from '../hardware/proof.mjs'
import { hardware, summarize } from '../hardware/trace.mjs'
import { corroborated } from '../hardware/browser.mjs'
import { timingStats } from '../hardware/timing.mjs'

const require = createRequire(import.meta.url)
const playwright = createRequire(
  createRequire(require.resolve('@playwright/test')).resolve('playwright'),
)
const { PNG } = require(join(dirname(playwright.resolve('playwright-core')), 'lib/utilsBundle.js'))

const known = ['summary.json', 'flight.json', 'orbit.png', 'burn.png', 'hole.png']
export function readResults(dir) {
  assert(lstatSync(dir).isDirectory())
  function read(file, cap) {
    const path = join(dir, file)
    const stat = lstatSync(path)
    assert(stat.isFile() && stat.nlink === 1 && stat.size > 0 && stat.size <= cap)
    return readFileSync(path)
  }
  const bytes = {}
  let checks = ''
  for (const name of known) {
    if (!readdirSync(dir).includes(name)) continue
    const data = read(name, name.endsWith('.png') ? 16777216 : 1048576)
    bytes[name] = data
    checks += createHash('sha256').update(data).digest('hex') + '  ./' + name + '\n'
  }
  assert.deepEqual(readdirSync(dir).sort(), ['CHECKSUMS', ...Object.keys(bytes)].sort())
  assert(bytes['summary.json'] && read('CHECKSUMS', 1024).equals(Buffer.from(checks)))
  return bytes
}

function png(image, { width, height }) {
  assert(image.length > 32 && image.readUInt32BE(16) === width && image.readUInt32BE(20) === height)
  const decoded = PNG.sync.read(image, { checkCRC: true })
  assert(decoded.width === width && decoded.height === height)
  return decoded.data
}

function flightImage(image, viewport) {
  const data = png(image, viewport)
  const { width, height } = viewport
  let blue = 0,
    bright = 0
  for (let y = Math.floor(height * 0.36); y < height * 0.76; y++)
    for (let x = Math.floor(width * 0.18); x < width * 0.65; x++) {
      const i = 4 * (width * y + x)
      assert.equal(data[i + 3], 255)
      if (data[i + 2] > 55 && data[i + 2] - data[i] > 25) blue++
      if (data[i] > 105 && data[i + 1] > 95) bright++
    }
  const area = width * height
  assert(blue > area * 0.001 && bright > area * 0.0003)
  return { blue, bright, area }
}

function native(r, t) {
  const gl = r.backend === 'webgl2'
  const { drivers, card, selected, utility } = r.vulkan
  assert(
    ['egl', 'glx'].includes(selected) &&
      drivers.some((d) => d.name === selected && d.status === 'ok'),
  )
  assert(utility === true && card.model.startsWith('NVIDIA ') && card.memoryMiB > 0 && card.version)
  const a = r.attempts.at(-1)
  assert(a.visible === true && a.failure === null && a.choice === r.choice)
  assert(['angle', 'surfaceless', 'angle-gl', 'surfaceless-gl'].includes(r.choice))
  assert.equal(r.choice.endsWith('-gl'), gl)
  assert.equal(a.graphics.devices[0].deviceId, r.graphics.devices[0].deviceId)
  assert(r.process.stable === true && r.process.cpuAdvanced === true && r.process.bound === true)
  if (gl) {
    assert(supported(a.graphics))
    assert(flightGL(r.canvas, r.finalCanvas, r.graphics, r.finalGraphics, r.process, t.adapters))
  } else {
    assert(hardware(t.adapters) && hardware([a.adapter]))
    for (const g of [a.graphics, r.graphics, r.finalGraphics]) {
      assert(
        corroborated(g) &&
          g.gl === 'nvidia' &&
          g.stack.renderer === 'nvidia' &&
          g.stack.vendor === 'nvidia',
      )
      assert.equal(g.devices[0].deviceId, r.graphics.devices[0].deviceId)
    }
  }
  assert(r.flightSensorError === false && r.samples.length <= 1000)
  assert(Number.isSafeInteger(r.flightSampleCount) && r.flightSampleCount <= r.samples.length)
  const samples = r.samples.slice(0, r.flightSampleCount)
  assert.equal(r.burnWindows.length, 2)
  let boundary = r.idleEnd
  for (const [i, [start, end]] of r.burnWindows.entries()) {
    assert(start > boundary && end > start && end < r.loadEnd)
    boundary = end
    const proof = activity(samples, r.idleEnd, start, end)
    assert(proof?.verified)
    assert.deepEqual(proof, r.activity[i])
  }
}

function checkHole(r, bytes, real) {
  const h = r.hole
  if (!h.completed) {
    assert(h.verified === false && h.failure)
    return
  }
  assert.equal(h.verified, real)
  assert.equal(r.errors.length, 0)
  assert(h.live && !h.hidden && h.backend === r.backend && !h.failure)
  assert(r.requested.includes('/v1.r32f') && r.requested.includes('/lens.bin'))
  assert.equal(h.times.length, real ? 60 : 8)
  assert(h.times.every((n, i) => Number.isFinite(n) && n > (h.times[i - 1] ?? 0)))
  const { width, height } = r.viewport
  const data = png(bytes['hole.png'], r.viewport)
  const side = Math.floor(Math.min(width, height) * 0.4)
  let dark = 0,
    lit = 0
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++) {
      const i =
        4 * ((y + Math.ceil((height - side) / 2)) * width + x + Math.ceil((width - side) / 2))
      if (Math.max(data[i], data[i + 1], data[i + 2]) < 45) dark++
      if (data[i] > 125 && data[i] > data[i + 2]) lit++
    }
  assert.deepEqual(h.pixels, { dark, lit, area: side * side })
  assert(lit > side * side * 0.001 && dark > side * side * 0.01)
  if (real) {
    assert(h.process.stable && h.process.cpuAdvanced && h.process.bound)
    assert(
      h.backend === 'webgl2'
        ? h.unmasked.vendor === 'nvidia' && h.unmasked.renderer === 'nvidia'
        : h.hardwareAdapter,
    )
    const proof = activity(r.samples, r.idleEnd, h.start, h.end)
    assert(proof?.verified && h.start > r.loadEnd)
    assert.deepEqual(proof, h.activity)
  }
}

export function verify(dir, sha, mode) {
  assert.match(sha, /^[a-f0-9]{40}$/)
  assert(['hardware', 'rehearse', 'rehearse-gl'].includes(mode))
  const real = mode === 'hardware'
  const bytes = readResults(dir)
  const r = JSON.parse(bytes['summary.json'])
  assert(r.schema === 2 && r.mode === mode && r.sha === sha)
  assert(r.completed === true && !('failure' in r) && r.verified === real)
  assert.equal(r.result, (real ? 'hardware-' : 'cpu-') + r.backend)
  assert(['webgl2', 'webgpu'].includes(r.backend))
  assert.equal(r.backend, r.requestedBackend)
  const { width, height } = r.viewport
  assert.deepEqual(r.viewport, real ? { width: 2560, height: 1440 } : { width: 960, height: 600 })
  const s = r.startup
  assert(
    s.isolated === true &&
      s.sha === sha &&
      s.backend === r.backend &&
      s.width === width &&
      s.height === height,
  )
  assert(Number.isFinite(s.ready) && s.ready > 0)
  for (const c of [r.canvas, r.finalCanvas])
    assert(c.sameCanvas === true && c.backend === r.backend && c.live === true && c.mixed === false)
  const t = JSON.parse(bytes['flight.json'])
  assert(t.finished === true && t.hidden === false && t.overflow === false && timedInput(t.inputs))
  assert.deepEqual(t.inputs, r.inputs)
  assert.deepEqual(t.adapters, r.adapters)
  assert.deepEqual(summarize(t), r.stages)
  assert.equal(r.flightErrors, 0)
  assert.equal(r.stack.playwright, '1.66.0')
  assert.equal(r.stack.three, '0.187.0')
  assert.match(r.browser, /^160\.0\.8195\.19$/)
  assert.deepEqual(timingStats(t.timer, t.times), r.timer)
  assert.equal(r.gpuDurationMs, r.timer.observedP95Ms)
  if (r.gpuDurationMs !== null)
    assert.equal(
      r.timer.source,
      r.backend === 'webgpu' ? 'timestamp-query' : 'EXT_disjoint_timer_query_webgl2',
    )
  assert.deepEqual(earthRows(t.uploads), r.largeCopies)
  assert(r.largeCopies.every(Boolean))
  for (const name of [
    'craft.bin',
    'earth-detail.bin',
    'catalogue/hyg-4.4.bin',
    'worlds/earth/day-4096.webp',
    'worlds/earth/day-8192.webp',
    'worlds/earth/lights-4096.bin',
    'worlds/earth/lights-8192.bin',
    'worlds/earth/cloud.webp',
  ])
    assert(r.requested.includes('/' + name))
  assert(
    r.orbit.length === 3 &&
      r.orbit[0].altitudeKm === 400 &&
      r.orbit[0].speedKmS > 7.6 &&
      r.orbit[0].speedKmS < 7.8,
  )
  assert(r.readings[0] === 18000 && r.readings.length === 3)
  for (const [i, o] of r.orbit.entries()) {
    assert(o.earth && o.normal && o.coasting && o.altitudeKm > 0 && o.speedKmS > 0)
    assert(o.fuelKg === r.readings[i] && o.fuelKg > 0 && (!i || o.fuelKg < r.readings[i - 1]))
  }
  const images = [bytes['orbit.png'], bytes['burn.png']]
  assert(!images[0].equals(images[1]))
  assert.deepEqual(
    images.map((image) => flightImage(image, r.viewport)),
    r.pixels,
  )
  if (real) native(r, t)
  else {
    assert.equal(r.backend, mode === 'rehearse-gl' ? 'webgl2' : 'webgpu')
    assert(r.vulkan.selected === 'swiftshader' && r.graphics.gl === 'software')
    assert(!hardware(t.adapters))
  }
  checkHole(r, bytes, real)
  return {
    sha,
    mode,
    backend: r.backend,
    verified: r.verified,
    hole: r.hole.completed,
    timer: r.timer,
  }
}
if (import.meta.main) stdout.write(JSON.stringify(verify(...argv.slice(2))) + '\n')
