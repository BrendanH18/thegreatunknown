/* global Image, document, window, navigator */
import assert from 'node:assert/strict'
import { log } from 'node:console'
import { mkdir, writeFile } from 'node:fs/promises'
import { chromium, webkit } from '@playwright/test'
import { build, preview } from 'vite'

const out = 'artifacts/w2/starlight'
const outDir = 'artifacts/w2/sky-site'
const input = 'tools/sky/index.html'
await mkdir(out, { recursive: true })
await build({ configFile: false, build: { outDir, rolldownOptions: { input } } })

async function measure({ data, base }) {
  const image = new Image()
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  async function pixels(bytes) {
    image.src = 'data:image/png;base64,' + bytes
    await image.decode()
    canvas.width = image.width
    canvas.height = image.height
    ctx.drawImage(image, 0, 0)
    return ctx.getImageData(0, 0, image.width, image.height).data
  }
  const rgba = await pixels(data)
  const reference = base && (await pixels(base))
  const { width, height } = canvas
  let sum = 0,
    peak = 0,
    centre = 0,
    brightened = 0,
    lower = 0,
    mass = 0,
    moment = 0,
    top = 0
  for (let i = 0; i < rgba.length; i += 4) {
    const max = Math.max(rgba[i], rgba[i + 1], rgba[i + 2])
    sum += max
    peak = Math.max(peak, max)
    const x = ((i / 4) % width) + 0.5 - width / 2
    if (Math.abs(x) < 4 && Math.abs(Math.floor(i / 4 / width) - height / 2) < 4) {
      centre = Math.max(centre, max)
      mass += Math.max(0, max - 20)
      moment += Math.max(0, max - 20) * x
    }
    if (reference && i < width * height && rgba[i + 1] !== reference[i + 1]) top++
    if (reference && rgba[i + 1] - reference[i + 1] > 12) {
      brightened++
      if (i > rgba.length * 0.92) lower++
    }
  }
  return {
    mean: sum / (width * height),
    peak,
    centre,
    brightened,
    lower,
    top,
    centroid: mass ? moment / mass : null,
  }
}

async function inspect(browser, backend, viewport) {
  const id =
    browser.browserType() === webkit ? 'webkit' : backend + (viewport.width < 600 ? '-phone' : '')
  const page = await browser.newPage({ viewport })
  const errors = []
  page.on('pageerror', (e) => {
    errors.push(e.message)
    log(e.stack)
  })
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
    if (['warning', 'error'].includes(m.type())) log(id, m.text())
  })
  if (backend === 'gl')
    await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }))
  await page.goto('http://127.0.0.1:4195/' + input + '?' + backend)
  await page.waitForFunction(() => window.fixture?.world.stats().status === 'ready')
  const results = {
    version: browser.version(),
    viewport,
    cold: await page.evaluate(() => window.fixture.cold),
  }
  const images = {}
  for (const name of [
    'dawn-empty',
    'dawn',
    'roll',
    'day',
    'nadir',
    'night',
    'cockpit',
    'belt-empty',
    'belt',
    'inside-empty',
    'inside',
    'sun',
    'remote-empty',
    'remote',
  ]) {
    const stats = await page.evaluate((n) => window.fixture.flight(n), name)
    assert.equal(stats.backend, backend === 'gl' ? 'webgl2' : 'webgpu')
    images[name] = (await page.screenshot({ path: out + '/' + id + '-' + name + '.png' })).toString(
      'base64',
    )
    const pixel = await page.evaluate(measure, {
      data: images[name],
      base: name === 'roll' ? images.dawn : images[name + '-empty'],
    })
    log(id, name, stats.skyStars, stats.skyExposure, stats.submitMs, JSON.stringify(pixel))
    results[name] = { ...stats, ...pixel }
    if (name === 'dawn') results.cruise = await page.evaluate(() => window.fixture.cruise())
  }
  results.retired = await page.evaluate(() => window.fixture.switchToSpace())
  const samples = results.cruise.submission.toSorted((a, b) => a - b)
  const [slowest, frame] = Object.entries(results)
    .filter(([, value]) => typeof value.submitMs === 'number')
    .sort(([, a], [, b]) => b.submitMs - a.submitMs)[0]
  results.summary = {
    slowest,
    worstSubmitMs: frame.submitMs,
    movingMedianSubmitMs: (samples[5] + samples[6]) / 2,
    movingWorstSubmitMs: samples.at(-1),
    movingWorstIntervalMs: Math.max(...results.cruise.frames),
    peakBytes: results.retired.lifetimePeakBytes,
    uploadMisses: results.retired.uploadMisses,
  }
  log(id, 'flight', JSON.stringify(results.summary))
  for (const name of [
    'deep',
    'bright',
    'bare',
    'edge',
    'sirius',
    'visible',
    'shift1',
    'shift2',
    'shift3',
    'shift4',
    'blocked',
    'edge-visible',
    'edge-blocked',
  ]) {
    const stats = await page.evaluate((n) => window.fixture.render(n), name)
    assert.equal(stats.backend, backend)
    assert.equal(stats.hyg, 4048)
    images[name] = (await page.screenshot({ path: out + '/' + id + '-' + name + '.png' })).toString(
      'base64',
    )
    if (name === 'deep') results.timing = await page.evaluate(() => window.fixture.timing())
    const pixel = await page.evaluate(measure, {
      data: images[name],
    })
    log(id, name, JSON.stringify(pixel))
    results[name] = { ...stats, ...pixel }
  }
  results.deep.brightened = (
    await page.evaluate(measure, { data: images.deep, base: images.bare })
  ).brightened
  results.release = await page.evaluate(() => window.fixture.dispose())
  log(id, 'deep', JSON.stringify(results.deep), JSON.stringify(results.timing))
  await writeFile(out + '/' + id + '.json', JSON.stringify(results, null, 2))
  assert.deepEqual(errors, [])
  assert.equal(results.cold.skyDraws, 1)
  assert.equal(results.dawn.skyStars, 16384)
  assert.equal(results.dawn.skyCpuBytes, 1376396)
  assert.ok(results.dawn.skySubmittedStars > 0 && results.dawn.skySubmittedStars < 16384)
  assert.ok(results.dawn.brightened > 0)
  assert.equal(results.dawn.lower, 0)
  assert.ok(results.nadir.brightSurface > 0.95 && results.nadir.skyExposure < 0.07)
  assert.ok(
    results.day.brightSurface > 0 && results.day.brightSurface < results.nadir.brightSurface,
  )
  assert.ok(results.day.skyExposure > results.nadir.skyExposure && results.day.skyExposure < 0.25)
  assert.equal(results.night.skyExposure, 1)
  assert.ok(results.cockpit.cockpit)
  for (const field of [results.belt, results.inside]) {
    assert.ok(field.beltParticles > 0 && field.brightened > 0)
  }
  assert.ok(results.sun.details > 0 && results.sun.centre > 180)
  // A star behind the camera no longer washes out this view of Sirius.
  assert.equal(results.remote.sunInFrame, 0)
  assert.equal(results.remote.skyExposure, 1)
  assert.ok(results.remote.centre > 180 && results['remote-empty'].centre < 80)
  assert.ok(results.cruise.uploads.every((bytes) => bytes === 0))
  assert.equal(results.retired.skyCpuBytes, 0)
  assert.equal(results.retired.resourceBytes, 0)
  assert.ok(results.roll.brightened > 0 && results.roll.top === 0)
  assert.ok(results.bare.peak > 60 && results.bare.mean > results.edge.mean)
  assert.ok(results.bare.peak > results.bare.centre * 1.5)
  assert.ok(results.sirius.centre > 180)
  let last = results.visible.centroid
  for (let i = 1; i <= 4; i++) {
    const current = results['shift' + i].centroid
    assert.ok(current > last && Math.abs(current - i / 4) < 0.15)
    last = current
  }
  assert.ok(results.deep.brightened > 100 && results.deep.mean > results.bright.mean)
  for (const prefix of ['', 'edge-']) {
    assert.ok(results[prefix + 'visible'].centre > 120)
    assert.equal(results[prefix + 'blocked'].centre, 0)
  }
  const { before, memory, skyDraws } = results.release
  assert.equal(skyDraws, 0)
  assert.equal(before.geometries - memory.geometries, 2)
  assert.equal(before.textures - memory.textures, 4)
  await page.close()
}

const server = await preview({
  configFile: false,
  build: { outDir },
  preview: { host: '127.0.0.1', port: 4195, strictPort: true },
})
const browser = await chromium.launch({
  args: [
    '--enable-unsafe-webgpu',
    '--enable-unsafe-swiftshader',
    '--use-angle=swiftshader',
    '--enable-features=Vulkan',
    '--use-vulkan=swiftshader',
  ],
})
try {
  for (const backend of ['gl', 'gpu'])
    for (const viewport of [
      { width: 1440, height: 900 },
      { width: 390, height: 844 },
    ])
      await inspect(browser, backend, viewport)
  const safari = await webkit.launch()
  try {
    await inspect(safari, 'gl', { width: 390, height: 844 })
  } finally {
    await safari.close()
  }
} finally {
  await browser.close()
  await server.close()
}
