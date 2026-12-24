/* global window, navigator, document, WebGL2RenderingContext, GPUDevice, GPUTexture */
import assert from 'node:assert/strict'
import { log } from 'node:console'
import { mkdir, writeFile } from 'node:fs/promises'
import { chromium, webkit } from '@playwright/test'
import { build, preview } from 'vite'
import { measureSamples } from './samples.mjs'

const out = 'artifacts/w2/targets-r2'
const outDir = out + '-site'
const input = 'tools/targets/index.html'
await mkdir(out, { recursive: true })
await build({ configFile: false, build: { outDir, rolldownOptions: { input } } })
const server = await preview({
  configFile: false,
  build: { outDir },
  preview: { host: '127.0.0.1', port: 4197, strictPort: true },
})

// Independent API trace of full-size colour/depth attachments. Exclude
// the browser's canvas, W5 sampled textures and the fixed 512 px shadow.
function trace(mode) {
  const live = new Map()
  const events = []
  let peak = 0,
    createdPeak = 0,
    framebuffers = 0
  function event(op, object, bytes, format) {
    if (op === 'create') live.set(object, bytes)
    else if (!live.delete(object)) return
    const total = [...live.values()].reduce((a, b) => a + b, 0)
    peak = Math.max(peak, total)
    if (op === 'create') createdPeak = Math.max(createdPeak, total)
    events.push({ op, format, bytes, total })
  }
  window.trace = {
    events,
    read() {
      const snapshot = {
        peak,
        createdPeak,
        live: live.size,
        framebuffers,
        bytes: events.at(-1)?.total ?? 0,
      }
      createdPeak = 0
      return snapshot
    },
  }
  function hook(proto, key, before) {
    const method = proto[key]
    proto[key] = function (...args) {
      const result = method.apply(this, args)
      return before.call(this, result, ...args) ?? result
    }
  }
  if (mode === 'webgpu') {
    hook(GPUDevice.prototype, 'createTexture', (t) => {
      if (
        t.width === 512 ||
        (!['rgba16float', 'rg11b10ufloat'].includes(t.format) && !t.format.startsWith('depth'))
      )
        return
      event(
        'create',
        t,
        t.width * t.height * t.sampleCount * (t.format === 'rgba16float' ? 8 : 4),
        t.format,
      )
    })
    hook(GPUTexture.prototype, 'destroy', function () {
      event('delete', this)
    })
  } else {
    Object.defineProperty(navigator, 'gpu', { value: undefined })
    const gl = WebGL2RenderingContext.prototype
    hook(gl, 'createFramebuffer', () => {
      framebuffers++
    })
    hook(gl, 'deleteFramebuffer', () => {
      framebuffers--
    })
    if (mode === 'reduced') {
      hook(gl, 'getParameter', (v, key) => (key === gl.MAX_TEXTURE_SIZE ? 4096 : v))
      hook(gl, 'getInternalformatParameter', () => new Int32Array())
    }
    hook(gl, 'texStorage2D', function (_, target, levels, format, w, h) {
      if (
        w === 512 ||
        target !== gl.TEXTURE_2D ||
        ![gl.RGBA16F, gl.R11F_G11F_B10F, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT32F].includes(
          format,
        )
      )
        return
      event(
        'create',
        this.getParameter(gl.TEXTURE_BINDING_2D),
        w * h * (format === gl.RGBA16F ? 8 : 4),
        format,
      )
    })
    hook(gl, 'renderbufferStorageMultisample', function (_, target, n, format, w, h) {
      const actual = this.getRenderbufferParameter(target, gl.RENDERBUFFER_SAMPLES)
      if (actual !== n) throw new Error(`GL rounded ${n} samples to ${actual}`)
      event(
        'create',
        this.getParameter(gl.RENDERBUFFER_BINDING),
        w * h * n * (format === gl.RGBA16F ? 8 : 4),
        format,
      )
    })
    for (const key of ['deleteTexture', 'deleteRenderbuffer'])
      hook(gl, key, (_, resource) => event('delete', resource))
  }
}
const low = { width: 1920, height: 1080, preset: 'low' }
const high = { width: 2560, height: 1440, preset: 'high' }
const phone = { width: 390, height: 844, preset: 'low' }
async function run(browser, mode) {
  const compact = mode === 'webkit' || mode === 'reduced'
  const { width, height } = compact ? phone : high
  const diagnostic = await browser.newPage()
  await diagnostic.goto('http://127.0.0.1:4197/')
  const counts = await diagnostic.evaluate(measureSamples, mode)
  await diagnostic.close()
  log(mode, 'samples', JSON.stringify(counts))
  const supported = mode === 'reduced' ? [1] : counts.supported
  const compactSamples = mode === 'reduced' ? [] : counts.packed
  const page = await browser.newPage({ viewport: { width, height } })
  const errors = []
  page.on('pageerror', (e) => {
    errors.push(e.message)
    log(e)
  })
  page.on('console', (m) => {
    if (m.type() === 'error') {
      log(m.text())
      errors.push(m.text())
    }
  })
  await page.addInitScript(trace, mode)
  await page.goto('http://127.0.0.1:4197/' + input)
  await page.waitForFunction(() => !!window.fixture)
  const frames = []
  const captures = new Map()
  let peak = 0
  async function draw(label, options, capture = true) {
    const stats = await page.evaluate(
      (o) => ({ ...window.fixture.draw(o), trace: window.trace.read() }),
      options,
    )
    const { preset, dpr = 1 } = options
    const { width, height, sampleCount } = stats
    const msaa = sampleCount > 1
    const stride = stats.hdrFormat === 'rg11b10ufloat' ? 8 : 12
    const scene = width * height * (msaa ? sampleCount + 1 : 1) * stride
    const bytes = scene + width * height * 4 + stats.shadowBytes
    peak = Math.max(peak, scene)
    frames.push({ label, ...stats })
    log(
      mode,
      label,
      stats.maxTextureSize,
      stats.antiAliasing,
      stats.aaFallback,
      stats.targetBytes,
      stats.trace,
    )
    assert.equal(stats.backend, mode === 'webgpu' ? 'webgpu' : 'webgl2')
    assert.equal(stats.requestedWidth, options.width * dpr)
    assert.equal(stats.requestedHeight, options.height * dpr)
    assert.deepEqual(stats.canvas, [width, height])
    assert.equal(stats.resourceWidth, width)
    assert.equal(stats.resourceHeight, height)
    assert.equal(stats.sizeFallback, options.reason ?? 'none')
    assert.equal(width, Math.floor(options.width * stats.effectiveScale))
    assert.equal(height, Math.floor(options.height * stats.effectiveScale))
    if (!options.reason) {
      assert.equal(width, options.width * dpr)
      assert.equal(height, options.height * dpr)
    }
    const limit = { low: 48, medium: 80, high: 176, ultra: 256 }[preset] * 1024 ** 2
    assert.equal(stats.targetLimitBytes, limit)
    const native = supported
      .filter((n) => width * height * (16 + (n > 1 ? n * 12 : 0)) + 2 * 1024 ** 2 <= limit)
      .at(-1)
    const compact =
      compactSamples
        .filter((n) => n > 1 && width * height * (12 + n * 8) + 2 * 1024 ** 2 <= limit)
        .at(-1) ?? 0
    assert.equal(sampleCount, Math.max(native, compact))
    assert.equal(stats.hdrFormat, compact > native ? 'rg11b10ufloat' : 'rgba16float')
    assert.equal(stats.resourcePreset, preset)
    assert.equal(stats.targetBytes, bytes)
    assert.ok(stats.peakTargetBytes <= stats.targetLimitBytes)
    // A lifetime peak alone could hide two overlapping smaller allocations.
    assert.ok(stats.trace.createdPeak <= scene)
    assert.equal(
      stats.resourceBytes,
      stats.geometryBytes + stats.textureBytes + stats.reservedBytes + bytes,
    )
    if (!label.startsWith('downgrade')) assert.ok(!stats.storageOverBudget)
    assert.ok(stats.trace.peak <= peak)
    assert.equal(stats.trace.bytes, scene - (msaa && mode === 'webgpu' ? width * height * 4 : 0))
    if (capture) {
      const png = await page.screenshot({
        clip: { x: 0, y: 0, width, height },
        path: out + '/' + mode + '-' + label + '.png',
      })
      if (label === 'hero' || label === 'high0') captures.set(preset, png)
      if (label === 'return0' || label === 'high1') assert.ok(png.equals(captures.get(preset)))
    }
    return stats
  }
  const first = compact ? phone : low
  const ready = () => page.waitForFunction(() => window.fixture.ready())
  await draw('cold', first, false)
  await ready()
  const hero = await draw('hero', first)
  if (mode !== 'webgpu') {
    const attrs = await page.evaluate(() =>
      document.querySelector('canvas').getContext('webgl2').getContextAttributes(),
    )
    assert.equal(attrs.depth, false)
    assert.equal(attrs.antialias, false)
  }
  await draw('seat', { ...first, seat: true })
  if (mode === 'reduced') {
    assert.equal(hero.maxTextureSize, 4096)
    assert.equal(hero.aaFallback, 'device')
    await draw('device', { width: 5120, height: 640, preset: 'low', reason: 'device' }, false)
    await draw('bounded', { ...high, preset: 'low', reason: 'budget' }, false)
  } else if (!compact) {
    assert.equal(hero.aaFallback, 'budget')
    for (let cycle = 0; cycle < 2; cycle++) {
      const swap = await draw('replace' + cycle, { ...low, preset: 'high' }, false)
      assert.ok(swap.overlapBytes > 0)
      await ready()
      const full = await draw('high' + cycle, high)
      assert.equal(full.resized, high.width * high.height * 4 + 2 * 1024 ** 2)
      assert.equal(full.aaFallback, full.sampleCount === 4 ? 'none' : 'budget')
      assert.equal(full.earthDetail, 'full')
      await draw('cockpit' + cycle, { ...high, seat: true }, cycle === 0)
      if (cycle === 1) {
        // Same W5 tier and geometry. Move the camera a fraction of a pixel
        // across panel seams and nozzle rims, then compare affordable 4x.
        for (const preset of ['high', 'ultra']) {
          for (let i = 0; i < 6; i++) {
            const label = 'motion-' + preset + '-' + i
            const moving = await draw(
              label,
              { ...high, preset, yaw: i * 0.0002, keepSize: true },
              false,
            )
            assert.equal(moving.earthDetail, 'full')
            await page.screenshot({
              clip: { x: 980, y: 865, width: 600, height: 320 },
              path: out + '/' + mode + '-' + label + '.png',
            })
          }
        }
      }
      await draw('downgrade' + cycle, low, false)
      await ready()
      const returned = await draw('return' + cycle, low, cycle === 0)
      assert.equal(returned.earthDetail, 'compact')
      assert.ok(!returned.storageOverBudget)
    }
  }
  for (let i = 0; i < 3; i++) {
    // Refit on preset changes without another resize, then rotate the
    // same tablet and return to the capped phone. Keep compact W5 maps.
    const tablet = { width: 1024, height: 1366, dpr: 2, preset: 'low', reason: 'budget' }
    await draw('tablet' + i, tablet, false)
    await draw('landscape' + i, { ...tablet, width: 1366, height: 1024 }, false)
    await draw('saved' + i, { ...high, preset: 'low', reason: 'budget' }, false)
    await draw('restore' + i, { ...high, preset: 'medium', keepSize: true }, false)
    await draw('scaled' + i, { ...high, preset: 'medium', dpr: 1.5, reason: 'budget' }, false)
    await draw('compact' + i, { ...phone, dpr: 3, reason: 'dpr' }, false)
  }
  const release = await page.evaluate(async (lose) => {
    const r = window.fixture.renderer
    let loss
    if (lose) {
      const gl = document.querySelector('canvas').getContext('webgl2')
      gl.getExtension('WEBGL_lose_context').loseContext()
      loss = await r.lost
    }
    r.dispose()
    await new Promise((resolve) => window.setTimeout(resolve, 100))
    return { ...r.stats(), loss, trace: window.trace.read(), events: window.trace.events }
  }, mode === 'webgl2')
  await writeFile(
    out + '/' + mode + '.json',
    JSON.stringify({ version: browser.version(), counts, frames, release }, null, 2),
  )
  log(mode, 'release', release.loss, release.trace)
  assert.equal(release.resourceBytes, 0)
  assert.equal(release.trace.live, 0)
  assert.equal(release.trace.framebuffers, 0)
  assert.deepEqual(errors, [])
  await page.close()
}

async function unsupported(browser) {
  const flight = await preview({ preview: { host: '127.0.0.1', port: 4198, strictPort: true } })
  try {
    const page = await browser.newPage({ viewport: { width: 690, height: 390 } })
    const warnings = []
    page.on('console', (m) => {
      if (m.type() === 'warning') warnings.push(m.text())
    })
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'gpu', { value: undefined })
      const gl = WebGL2RenderingContext.prototype
      const get = gl.getExtension
      gl.getExtension = function (name) {
        if (/^EXT_color_buffer_(half_)?float$/i.test(name)) return null
        return get.call(this, name)
      }
    })
    await page.goto('http://127.0.0.1:4198/play?mode=sol')
    await page.locator('#retry').waitFor({ state: 'visible' })
    const reason = await page.locator('#status').innerText()
    log('unsupported', reason, warnings)
    assert.match(reason, /cannot render high dynamic range colour.*16-bit float colour support/)
    assert.match(warnings.join(' '), /HDRTargetUnsupportedError.*RGBA16F/)
    await page.screenshot({ path: out + '/unsupported.png' })
    await page.close()
  } finally {
    await flight.close()
  }
}
try {
  for (const mode of ['webgpu', 'webgl2', 'reduced', 'webkit', 'webkit-desktop']) {
    const browser = mode.startsWith('webkit')
      ? await webkit.launch()
      : await chromium.launch({
          args: [
            '--enable-unsafe-webgpu',
            '--enable-unsafe-swiftshader',
            '--use-angle=swiftshader',
            '--enable-features=Vulkan',
            '--use-vulkan=swiftshader',
          ],
        })
    try {
      if (mode === 'reduced') await unsupported(browser)
      await run(browser, mode)
    } finally {
      await browser.close()
    }
  }
} finally {
  await server.close()
}
