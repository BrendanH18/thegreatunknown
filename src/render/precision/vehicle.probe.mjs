// Standalone production-build check. No fixture code ships with the app.
/* global Image, document, window, navigator */
import assert from 'node:assert/strict'
import { log } from 'node:console'
import { mkdir } from 'node:fs/promises'
import { chromium, webkit } from '@playwright/test'
import { build, preview } from 'vite'

const out = 'artifacts/w2/vehicle-r2'
const outDir = 'artifacts/w2/vehicle-site'
const input = 'src/render/precision/vehicle.html'
await mkdir(out, { recursive: true })
await build({ configFile: false, build: { outDir, rolldownOptions: { input } } })

async function measure(images) {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  const width = (canvas.width = window.innerWidth)
  const height = (canvas.height = window.innerHeight)
  const rgba = {}
  for (const [name, data] of Object.entries(images)) {
    const image = new Image()
    image.src = 'data:image/png;base64,' + data
    await image.decode()
    ctx.drawImage(image, 0, 0)
    rgba[name] = ctx.getImageData(0, 0, width, height).data
  }
  // Use one mask for every phase. Measuring only the pixels still bright
  // at night would mostly sample navigation lights and city lights.
  const rgb = { day: [0, 0, 0], hero: [0, 0, 0], umbra: [0, 0, 0] }
  let count = 0,
    left = width,
    right = -1,
    bottom = 0,
    lit = 0
  function changed(a, b, i) {
    for (let k = i; k < i + 3; k++) if (Math.abs(a[k] - b[k]) >= 12) return true
    return false
  }
  for (let i = 0; i < rgba.day.length; i += 4) {
    if (!changed(rgba.day, rgba.background, i)) continue
    const x = (i / 4) % width
    left = Math.min(left, x)
    right = Math.max(right, x)
    bottom = Math.floor(i / 4 / width)
    count++
    if (rgba.umbra[i] > 190) lit++
    for (const name of Object.keys(rgb)) {
      for (let k = 0; k < 3; k++) rgb[name][k] += rgba[name][i + k]
    }
  }
  for (const channels of Object.values(rgb)) for (let k = 0; k < 3; k++) channels[k] /= count
  const centre = 4 * (Math.floor(height / 2) * width + Math.floor(width / 2))
  let exhaust = 0
  for (let i = 4 * (bottom + 1) * width; i < rgba.day.length; i += 4) {
    if (rgba.burn[i + 2] - rgba.hero[i + 2] > 20) exhaust++
  }
  return {
    count,
    lit,
    exhaust,
    rgb,
    span: right - left + 1,
    jet: rgba.inside[centre + 2] - rgba.idle[centre + 2],
  }
}

async function check(browser, backend, phone) {
  const viewport = phone ? { width: 390, height: 844 } : { width: 1440, height: 900 }
  const page = await browser.newPage({ viewport })
  const id = backend + (phone ? '-phone' : '')
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
    if (['warning', 'error'].includes(m.type())) log(id, m.text())
  })
  if (backend === 'gl')
    await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }))
  await page.goto('http://127.0.0.1:4192/' + input)
  await page.waitForFunction(() => window.fixture?.world.stats().status === 'ready')
  const images = {}
  const views = {
    hero: {},
    dry: { burn: true, dry: true },
    burn: { burn: true },
    background: { light: 'day', hidden: true },
    day: { light: 'day' },
    umbra: { light: 'night' },
    cockpit: { light: 'night', seat: true },
    idle: { inside: true },
    inside: { inside: true, burn: true },
  }
  for (const [name, options] of Object.entries(views)) {
    const stats = await page.evaluate((o) => window.fixture.render(o), options)
    log(id, name, JSON.stringify(stats))
    assert.equal(stats.backend, backend === 'gpu' ? 'webgpu' : 'webgl2')
    assert.equal(stats.vehicleShadows, !phone && options.light !== 'night')
    assert.equal(stats.plume, !!options.burn && !options.dry)
    if (options.light === 'night') {
      assert.equal(stats.sunlight, 0)
      assert.equal(stats.planetshine, 0)
    }
    images[name] = (await page.screenshot({ path: out + '/' + id + '-' + name + '.png' })).toString(
      'base64',
    )
  }
  assert.ok(images.dry === images.hero)
  const result = await page.evaluate(measure, images)
  log('Summary', id, browser.version(), JSON.stringify(result))
  const { day, hero, umbra } = result.rgb
  const fraction = result.span / viewport.width
  assert.ok(phone ? fraction > 0.22 && fraction < 0.27 : fraction > 0.18 && fraction < 0.22)
  assert.ok(result.count > (phone ? 1200 : 12000) && result.lit > 0)
  for (let k = 0; k < 3; k++) {
    assert.ok(day[k] > 80 && hero[k] > 45)
    assert.ok(umbra[k] < 15 && umbra[k] < 0.25 * day[k] && umbra[k] < 0.5 * hero[k])
  }
  assert.ok(result.exhaust > 100)
  assert.ok(result.jet > 100)
  if (backend !== 'gpu')
    assert.equal(
      await page.evaluate(() => document.querySelector('canvas').getContext('webgl2').getError()),
      0,
    )
  await page.evaluate(() => window.fixture.renderer.dispose())
  assert.deepEqual(errors, [])
  await page.close()
}

const args = [
  '--enable-unsafe-webgpu',
  '--enable-unsafe-swiftshader',
  '--use-angle=swiftshader',
  '--enable-features=Vulkan',
  '--use-vulkan=swiftshader',
]
const server = await preview({
  configFile: false,
  build: { outDir },
  preview: { host: '127.0.0.1', port: 4192, strictPort: true },
})
try {
  for (const name of ['gl', 'gpu', 'webkit']) {
    const browser = name === 'webkit' ? await webkit.launch() : await chromium.launch({ args })
    try {
      if (name !== 'webkit') await check(browser, name, false)
      await check(browser, name, true)
    } finally {
      await browser.close()
    }
  }
} finally {
  await server.close()
}
