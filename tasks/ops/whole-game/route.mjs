// Exercise ordinary production builds. Each key must yield the requested
// instrument state in a subsequent completed draw, even on a slow driver.
// node tasks/ops/whole-game/route.mjs <dist> <SHA> <gl|gpu|webkit> <high|low> <output>
import assert from 'node:assert/strict'
import { log } from 'node:console'
import { writeFile } from 'node:fs/promises'
import { performance } from 'node:perf_hooks'
import { argv } from 'node:process'
import { chromium, webkit } from '@playwright/test'
import { preview } from 'vite'

function measure(preset) {
  const w = globalThis
  w.localStorage.setItem('thegreatunknown.settings.v1', JSON.stringify({ preset, scale: 1 }))
  const now = () => w.performance.now()
  const rows = []
  let pending, acquired
  const trace = (w.flightFrames = { rows, draws: 0, failed: false })
  w.document.addEventListener('visibilitychange', () => {
    if (w.document.hidden) trace.failed = true
  })
  for (const edge of ['keydown', 'keyup'])
    w.addEventListener(
      edge,
      (event) => {
        if (
          !pending ||
          event.code !== pending.code ||
          edge !== pending.edge ||
          pending.start !== undefined
        )
          return
        if (!event.isTrusted) trace.failed = true
        pending.start = now()
      },
      true,
    )
  w.expectFlightFrame = (condition) => {
    if (pending) throw Error('Concurrent input')
    pending = condition
  }
  function submitted() {
    trace.draws++
    const row = pending
    if (row?.start === undefined || row.draw !== undefined) return
    if (w.document.querySelector(row.selector)?.textContent !== row.value) return
    row.draw = now()
    row.index = trace.draws
    return () => {
      row.observed = now()
      rows.push(row)
      pending = null
    }
  }
  const gl = w.WebGL2RenderingContext.prototype
  const arrays = gl.drawArrays
  gl.drawArrays = function (...args) {
    const result = arrays.apply(this, args)
    if (
      args[2] !== 3 ||
      this.canvas.id !== 'space' ||
      this.getParameter(this.DRAW_FRAMEBUFFER_BINDING)
    )
      return result
    const finish = submitted()
    if (finish) {
      const fence = this.fenceSync(this.SYNC_GPU_COMMANDS_COMPLETE, 0)
      if (!fence) throw Error('Missing WebGL fence')
      const poll = () => {
        const status = this.clientWaitSync(fence, 0, 0)
        if (status === this.TIMEOUT_EXPIRED) return w.setTimeout(poll, 8)
        this.deleteSync(fence)
        if (status === this.WAIT_FAILED || this.isContextLost()) trace.failed = true
        finish()
      }
      w.setTimeout(poll, 8)
    }
    return result
  }
  const surface = w.GPUCanvasContext?.prototype,
    queue = w.GPUQueue?.prototype
  if (!surface || !queue) return
  const acquire = surface.getCurrentTexture,
    submit = queue.submit
  surface.getCurrentTexture = function (...args) {
    const tex = acquire.apply(this, args)
    if (this.canvas.id === 'space') acquired = this.getConfiguration().device.queue
    return tex
  }
  queue.submit = function (...args) {
    const result = submit.apply(this, args)
    if (acquired === this) {
      acquired = null
      const finish = submitted()
      if (finish)
        this.onSubmittedWorkDone().then(finish, () => {
          trace.failed = true
        })
    }
    return result
  }
}
const [, , dir, revision, engine, preset, file] = argv
assert(
  file &&
    ['gl', 'gpu', 'webkit'].includes(engine) &&
    ['low', 'high'].includes(preset) &&
    /^[a-f0-9]{40}$/.test(revision),
)
const server = await preview({ build: { outDir: dir }, preview: { host: '127.0.0.1', port: 0 } })
let browser
try {
  const args = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']
  if (engine === 'gpu')
    args.push('--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader')
  else args.push('--disable-blink-features=WebGPU', '--disable-webgpu')
  browser = engine === 'webkit' ? await webkit.launch() : await chromium.launch({ args })
  const viewport = preset === 'low' ? { width: 390, height: 844 } : { width: 960, height: 600 }
  const page = await browser.newPage({ viewport })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(measure, preset)
  const t = performance.now()
  await page.goto(server.resolvedUrls.local[0] + 'play?mode=sol')
  await page.waitForSelector('body[data-flight=active]')
  const ready = performance.now() - t
  const startFuel = await page.locator('.fuel').textContent()
  const key = page.keyboard
  let count = 0
  async function frame(code, selector, value, edge = 'keydown') {
    await page.evaluate((c) => globalThis.expectFlightFrame(c), { code, selector, value, edge })
    if (code === 'Space') {
      if (edge === 'keydown') await key.down(code)
      else await key.up(code)
    } else await key.press(code)
    await page.waitForFunction(
      (n) => globalThis.flightFrames.failed || globalThis.flightFrames.rows.length === n,
      ++count,
      { polling: 10, timeout: 60000 },
    )
    assert(!(await page.evaluate(() => globalThis.flightFrames.failed)))
  }
  await key.down('w')
  await frame('Space', '.thrust', '100%')
  assert.notEqual(await page.locator('.fuel').textContent(), startFuel)
  await key.up('w')
  await frame('Space', '.thrust', '0%', 'keyup')
  for (const view of ['cockpit', 'chase']) await frame('KeyV', '.cycleView span', view)
  await key.press('n')
  const chart = page.getByRole('dialog', { name: 'System chart' })
  await chart.getByRole('searchbox').waitFor()
  await chart.getByText('Return to flight').click()
  await chart.waitFor({ state: 'detached' })
  await frame('Escape', '.factor', 'Paused')
  await frame('Escape', '.factor', '1×')
  const elapsed = performance.now() - t
  const info = await page.evaluate(() => {
    const doc = globalThis.document
    const c = doc.querySelector('#space')
    return {
      revision: doc.documentElement.dataset.build,
      backend: c.dataset.backend,
      viewport: { width: c.width, height: c.height },
      rate: doc.querySelector('.factor').textContent,
      thrust: doc.querySelector('.thrust').textContent,
      hidden: doc.hidden,
    }
  })
  assert.deepEqual(info, {
    revision,
    backend: engine === 'gpu' ? 'webgpu' : 'webgl2',
    viewport,
    rate: '1×',
    thrust: '0%',
    hidden: false,
  })
  const trace = await page.evaluate(() => globalThis.flightFrames)
  assert(!trace.failed && trace.rows.length === 6)
  let prior = 0,
    draw = 0
  for (const row of trace.rows) {
    assert(
      row.index > draw && row.start >= prior && row.draw >= row.start && row.observed >= row.draw,
    )
    prior = row.observed
    draw = row.index
  }
  assert.deepEqual(errors, [])
  const result = { ...info, engine, preset, browser: browser.version(), ready, elapsed, ...trace }
  await writeFile(file, JSON.stringify(result, null, 2))
  log(
    engine,
    preset,
    revision.slice(0, 8),
    Math.round(ready),
    Math.round(elapsed),
    trace.rows.map((r) => Math.round(r.observed - r.start)).join(' '),
  )
} finally {
  await browser?.close()
  await server.close()
}
