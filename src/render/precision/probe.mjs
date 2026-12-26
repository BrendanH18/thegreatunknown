// Boat-only optimized test entry. Neither dist nor the live app imports it.
/* global Image, document */
import assert from 'node:assert/strict'
import { log } from 'node:console'
import { createHash } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
import { chromium, webkit } from '@playwright/test'
import { build, preview } from 'vite'

const output = 'artifacts/w2/viewport'
const outDir = 'artifacts/w2/probe'
await build({
  configFile: false,
  publicDir: false,
  build: {
    outDir,
    emptyOutDir: true,
    lib: {
      entry: 'src/render/precision/scene.ts',
      formats: ['es'],
      fileName: () => 'scene.js',
    },
  },
})
await writeFile(
  outDir + '/index.html',
  `<!doctype html><meta charset="utf-8">
<link rel="icon" href="data:,"><body style="margin:0">
<canvas style="display:block"></canvas><button>Next</button><output></output>
<script type="module" src="/scene.js"></script>`,
)

// Decode the composited screenshot. Measure pixel centres, independently
// projecting the targets from known dimensions and a 60° vertical FOV.
async function measure({ data, h }) {
  const image = new Image()
  image.src = 'data:image/png;base64,' + data
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = 960
  canvas.height = 540
  const ctx = canvas.getContext('2d')
  ctx.drawImage(image, 0, 0)
  const rgba = ctx.getImageData(0, 0, 960, 540).data
  const focal = 270 * Math.sqrt(3)
  function locate(x, y, depth, width, match) {
    const cx = 480 + (focal * x) / depth
    const cy = 270 - (focal * y) / depth
    const span = (focal * width) / depth
    const reach = Math.ceil(span * 0.6) + 5
    let x0 = Infinity,
      x1 = -Infinity,
      y0 = Infinity,
      y1 = -Infinity,
      count = 0
    for (let j = Math.floor(cy) - reach; j <= cy + reach; j++) {
      for (let i = Math.floor(cx) - reach; i <= cx + reach; i++) {
        const k = 4 * (960 * j + i)
        if (!match(rgba[k], rgba[k + 1], rgba[k + 2])) continue
        count++
        x0 = Math.min(x0, i)
        x1 = Math.max(x1, i)
        y0 = Math.min(y0, j)
        y1 = Math.max(y1, j)
      }
    }
    const error = Math.hypot((x0 + x1 + 1) / 2 - cx, (y0 + y1 + 1) / 2 - cy)
    return { count, error, width: x1 - x0 + 1, height: y1 - y0 + 1, span }
  }
  // Reject half-covered edge samples (red ~202 with MSAA versus ~241 on the face).
  const plate = locate(-1.65, -0.9, 4, 1, (r, g, b) => r > 210 && g > 50 && g < 190 && b < 90)
  const radius = 6371000
  const centre = Math.sqrt((radius + h) ** 2 - (h / 10) ** 2)
  const green = (r, g, b) => g > 190 && g > r * 1.4 && g > b * 1.4
  function marker(x, y, size, lift) {
    const depth = centre - Math.sqrt(radius ** 2 - x ** 2 - y ** 2) - lift
    return locate(x - h / 10, y, depth, size, green)
  }
  const landmark =
    h < 20
      ? marker(2.25, 1.35, 0.4, 0.35)
      : h >= 1000 && h <= 1024
        ? marker(225, 135, 40, 0.35)
        : h === 7e6
          ? marker(1.5e6, 0.9e6, 240000, 0.35)
          : null
  // Include the unlit hemisphere (blue ~33 after ACES, clear sky ~9).
  const globe = h >= 2e8 ? locate(-h / 10, 0, centre, radius * 2, (r, g, b) => b > 20) : null
  return { plate, landmark, globe, centreBlue: rgba[4 * (960 * 270 + 480) + 2] }
}

async function check(browser, name, backend) {
  const clip = { x: 0, y: 0, width: 960, height: 540 }
  const page = await browser.newPage({ viewport: { width: 960, height: 600 } })
  const errors = []
  page.on('pageerror', (e) => {
    log(e)
    errors.push(e.message)
  })
  page.on('console', (msg) => {
    if (['warning', 'error'].includes(msg.type())) log(name, msg.text())
    if (msg.type() === 'error') errors.push(msg.text())
  })
  await page.goto('http://127.0.0.1:4174/')
  const seen = new Map()
  const samples = []
  await page.locator('output').waitFor({ state: 'visible', timeout: 10000 })
  for (;;) {
    const raw = await page.locator('output').textContent()
    if (raw === 'done') break
    const stats = JSON.parse(raw)
    assert.equal(stats.backend, backend)
    const { h, index } = stats
    const png = await page.screenshot({ clip, path: output + '/' + name + '-' + index + '.png' })
    const result = await page.evaluate(measure, { data: png.toString('base64'), h })
    log(name, JSON.stringify({ ...stats, ...result }))
    const { plate, landmark, globe } = result
    if (h <= 5e7) assert.ok(result.centreBlue > 50)
    assert.ok(plate.error < 0.75 && Math.abs(plate.span - plate.width) <= 1 && plate.count > 2600)
    if (landmark) assert.ok(landmark.error < 0.75 && Math.abs(landmark.span - landmark.width) <= 1)
    if (globe) {
      const { error, count, width, height } = globe
      const span = Math.max(2, globe.span)
      assert.ok(error < 1 && Math.abs(span - width) < 3 && Math.abs(span - height) < 3)
      assert.ok(count > 0.65 * width * height, 'hollow globe')
    }
    const hash = createHash('sha256').update(png).digest('hex')
    if (seen.has(h)) assert.equal(hash, seen.get(h), 'return screenshot at ' + h + ' m')
    seen.set(h, hash)
    samples.push(stats.submitMs)
    if (backend === 'webgl2') {
      assert.equal(
        await page.locator('canvas').evaluate((c) => c.getContext('webgl2').getError()),
        0,
      )
    }
    await page.getByRole('button').click()
    // A failed draw leaves the last reading in place.
    await page.waitForFunction(
      (last) => document.querySelector('output').textContent !== last,
      raw,
      { timeout: 10000 },
    )
  }
  assert.ok(seen.has(149597870700) && samples.length === 2 * seen.size - 1)
  assert.deepEqual(errors, [])
  samples.sort((a, b) => a - b)
  log(name, browser.version(), {
    backend,
    frames: samples.length,
    medianMs: samples[Math.floor(samples.length / 2)],
  })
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
  preview: { host: '127.0.0.1', port: 4174, strictPort: true },
})
try {
  for (const [name, engine, options, backend] of [
    ['chromium', chromium, { args }, 'webgpu'],
    ['chrome', chromium, { channel: 'chrome' }, 'webgl2'],
    ['webkit', webkit, {}, 'webgl2'],
  ]) {
    const browser = await engine.launch(options)
    try {
      await check(browser, name, backend)
    } finally {
      await browser.close()
    }
  }
} finally {
  await server.close()
}
