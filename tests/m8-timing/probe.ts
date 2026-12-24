import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { chromium } from '@playwright/test'
import { build, preview } from 'vite'
import type { Timing } from '../../src/render/frameTimer'

// After the production build run "node tests/m8-timing/probe.ts". This instrumented build is
// separate from dist. The observer and the browser never leave loopback.
const output = 'artifacts/w2/m8-timing'
const outDir = output + '/build'
await mkdir(output, { recursive: true })
await build({
  build: { outDir },
  plugins: [
    {
      name: 'observe-real-draw',
      enforce: 'pre',
      transform(code, id) {
        if (!id.endsWith('/src/render/index.ts')) return
        assert.ok(code.includes('return renderer\n'))
        return (
          "import { observe } from '/tests/m8-timing/observe.ts'\n" +
          code.replace('return renderer\n', 'observe(renderer)\n  return renderer\n')
        )
      },
    },
  ],
})
const server = await preview({
  build: { outDir },
  preview: { host: '127.0.0.1', port: 4192 },
  // Use the normal isolation policy. The repository's dist check is for
  // the separate uninstrumented release, built before this probe.
})
async function probe(backend: 'webgpu' | 'webgl2', hideExtension = false) {
  const name = hideExtension ? 'webgl2-masked' : backend
  const args = ['--enable-unsafe-swiftshader', '--use-angle=swiftshader']
  if (backend === 'webgpu')
    args.push('--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader')
  const browser = await chromium.launch({ args })
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text())
      if (message.type() === 'error' || message.type() === 'warning') console.log(message.text())
    })
    if (backend === 'webgl2') {
      await page.addInitScript((mask) => {
        Object.defineProperty(navigator, 'gpu', { value: undefined })
        if (!mask) return
        const gl: { getExtension(name: string): unknown } = WebGL2RenderingContext.prototype
        const original = gl.getExtension
        gl.getExtension = function (extension: string) {
          if (extension === 'EXT_disjoint_timer_query_webgl2') return null
          return original.call(this, extension)
        }
      }, hideExtension)
    } else
      await page.addInitScript(() => {
        const encoder = GPUCommandEncoder.prototype
        const original = encoder.beginRenderPass
        encoder.beginRenderPass = function (descriptor) {
          if (descriptor.timestampWrites) performance.mark('stamped-pass')
          return original.call(this, descriptor)
        }
      })
    await page.goto('http://127.0.0.1:4192/play?mode=sol')
    await page.waitForFunction(() => document.body.dataset.observations, undefined, {
      timeout: 120000,
    })
    const result = await page.evaluate(() => {
      const canvas = document.querySelector<HTMLCanvasElement>('#space')!
      const info = JSON.parse(document.body.dataset.observations!)
      const build = document.documentElement.dataset.build
      if (info.backend === 'webgpu') {
        const context = canvas.getContext('webgpu') as GPUCanvasContext
        const device = context.getConfiguration()!.device
        return {
          ...info,
          build,
          software: device.adapterInfo.architecture === 'swiftshader',
          supported: device.features.has('timestamp-query'),
          stampedPasses: performance.getEntriesByName('stamped-pass').length,
        }
      }
      const gl = canvas.getContext('webgl2')!
      const debug = gl.getExtension('WEBGL_debug_renderer_info')
      const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2')
      return {
        ...info,
        build,
        software: !!debug && /swiftshader/i.test(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)),
        supported:
          !!ext && Number(gl.getQuery(ext.TIME_ELAPSED_EXT, ext.QUERY_COUNTER_BITS_EXT)) > 0,
      }
    })
    await page.screenshot({ path: output + '/' + name + '.png' })
    const evidence = JSON.stringify({ ...result, hideExtension, errors }, null, 2)
    console.log(evidence)
    await writeFile(output + '/' + name + '.json', evidence)
    assert.equal(result.backend, backend)
    assert.equal(result.software, true)
    assert.equal(result.earth, 'ready')
    assert.ok(result.stars > 0)
    assert.ok(result.draws >= 12)
    assert.deepEqual(errors, [])
    if (hideExtension) assert.equal(result.supported, false)
    assert.equal(result.timer, result.supported)
    const samples: (Timing & { observed: number })[] = result.samples
    if (backend === 'webgpu' && result.timer)
      assert.ok(result.stampedPasses >= 2 * samples.length, 'Expected offscreen and output stamps')
    assert.equal(samples.length, result.timer ? 12 : 0)
    let previous = -1
    for (const sample of samples) {
      assert.ok(sample.gpuFrame > previous && sample.gpuFrame < 12)
      assert.ok(sample.observed > sample.gpuFrame)
      assert.ok(!sample.gpuDisjoint && sample.gpuMs > 0 && Number.isFinite(sample.gpuMs))
      previous = sample.gpuFrame
    }
  } finally {
    await browser.close()
  }
}
try {
  for (const backend of ['webgpu', 'webgl2', 'webgl2-masked'] as const) {
    try {
      if (backend === 'webgl2-masked') await probe('webgl2', true)
      else await probe(backend)
    } catch (error) {
      console.error(backend, error)
      process.exitCode = 1
    }
  }
} finally {
  await server.close()
}
