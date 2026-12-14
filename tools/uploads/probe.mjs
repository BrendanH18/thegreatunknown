/* global window, GPUQueue, GPUTexture, GPUDevice, WebGL2RenderingContext */
import assert from 'node:assert/strict'
import { log } from 'node:console'
import { execFileSync } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { argv } from 'node:process'
import { chromium, webkit } from '@playwright/test'
import { build, preview } from 'vite'

function trace(gpu) {
  const calls = []
  const live = new Set()
  let destroyed = 0
  function hook(proto, key, observe) {
    const fn = proto[key]
    proto[key] = function (...args) {
      const result = fn.apply(this, args)
      observe.call(this, result, ...args)
      return result
    }
  }
  function record(format, level, y, width, height, stride, bytes) {
    if (
      bytes !== stride * height ||
      stride !== width * (format === 'r8unorm' || format === 6403 ? 1 : 4)
    )
      throw new Error('Unexpected stride')
    calls.push({ format, level, y, width, height, stride, bytes })
  }
  window.trace = {
    calls,
    stats: () => ({ destroyed, live: live.size }),
    start() {
      if (gpu) {
        hook(GPUDevice.prototype, 'createTexture', (t) => live.add(t))
        hook(GPUTexture.prototype, 'destroy', function () {
          if (live.delete(this)) destroyed++
        })
        hook(GPUQueue.prototype, 'writeTexture', (_, dst, data, layout, size) => {
          const { texture, mipLevel, origin } = dst
          const [w, h] = size
          record(texture.format, mipLevel, origin[1], w, h, layout.bytesPerRow, data.byteLength)
        })
      } else {
        const gl = WebGL2RenderingContext.prototype
        hook(gl, 'createTexture', (t) => live.add(t))
        hook(gl, 'deleteTexture', (_, t) => {
          if (live.delete(t)) destroyed++
        })
        hook(gl, 'texSubImage2D', function (_, target, level, x, y, w, h, format, type, data) {
          if (this.getParameter(this.UNPACK_ALIGNMENT) !== 1) throw new Error('unpack')
          record(format, level, y, w, h, w * (format === gl.RED ? 1 : 4), data.byteLength)
        })
      }
    },
  }
}

const out = 'artifacts/w2/uploads'
const input = 'tools/uploads/index.html'
const opts = { configFile: false, build: { outDir: out + '-site', rolldownOptions: { input } } }
await mkdir(out, { recursive: true })
await build(opts)
const server = await preview({
  ...opts,
  preview: { host: '127.0.0.1', port: 4199, strictPort: true },
})
try {
  for (const mode of argv.length > 2 ? argv.slice(2) : ['webgpu', 'webgl2', 'webkit']) {
    const browser =
      mode === 'webkit'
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
      const page = await browser.newPage({ viewport: { width: 768, height: 384 } })
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      page.on('console', (m) => {
        log(mode, m.text())
        if (m.type() === 'error') errors.push(m.text())
      })
      const refs = {}
      await page.exposeFunction('capture', async (label) => {
        const png = await page.screenshot({ path: out + '/' + mode + '-' + label + '.png' })
        log(mode, label, png.length)
        const key = label.startsWith('high') ? 'high' : 'low'
        if (label.endsWith('bulk')) refs[key] = png
        else assert.ok(png.equals(refs[key]), label)
      })
      await page.addInitScript(trace, mode === 'webgpu')
      await page.goto('http://127.0.0.1:4199/' + input)
      const stats = await page.evaluate((backend) => window.run(backend), mode)
      stats.api = await page.evaluate(() => window.trace.stats())
      stats.sha = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
      stats.version = browser.version()
      await writeFile(out + '/' + mode + '.json', JSON.stringify(stats, null, 2))
      const { frames, ...summary } = stats
      log(mode, summary)
      for (const label of new Set(frames.map((f) => f.label))) {
        const group = frames.filter((f) => f.label === label)
        const max = (key) => Math.max(...group.map((f) => f[key]))
        log(
          label,
          group.length,
          group.reduce((s, f) => s + f.bytes, 0),
          max('bytes'),
          max('gap'),
          max('submit'),
          max('wall'),
        )
      }
      assert.ok(!refs.low.equals(refs.high))
      assert.equal(stats.api.live, 0)
      assert.equal(stats.api.destroyed, 15)
      assert.deepEqual(errors, [])
    } finally {
      await browser.close()
    }
  }
} finally {
  await server.close()
}
