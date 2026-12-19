// Run against an unmodified production build. Synchronize the ends of the
// interval so frames queued on Chromium's GPU process also cost time.
import assert from 'node:assert/strict'
import { log } from 'node:console'
import { mkdir, writeFile } from 'node:fs/promises'
import { argv } from 'node:process'
import { chromium } from '@playwright/test'
import { preview } from 'vite'

const [, , outDir, output, preset = 'high', count = '60'] = argv
assert(outDir && output && ['high', 'low'].includes(preset))
assert(Number.isSafeInteger(+count) && +count >= 10)
const phone = preset === 'low'
const viewport = phone ? { width: 390, height: 844 } : { width: 960, height: 600 }
await mkdir(output, { recursive: true })
const server = await preview({ build: { outDir }, preview: { host: '127.0.0.1', port: 0 } })
let browser
try {
  browser = await chromium.launch({
    args: [
      '--disable-blink-features=WebGPU',
      '--enable-unsafe-swiftshader',
      '--use-angle=swiftshader',
    ],
  })
  const page = await browser.newPage({ viewport, isMobile: phone, hasTouch: phone })
  page.setDefaultTimeout(90000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.addInitScript((preset) => {
    globalThis.localStorage.setItem(
      'thegreatunknown.settings.v1',
      JSON.stringify({ preset, scale: 1 }),
    )
  }, preset)
  await page.goto(server.resolvedUrls.local[0])
  await page.waitForSelector('body[data-flight=active]')
  await page.keyboard.press('Backquote')
  const diagnostics = page.locator('.telemetry')
  await page.waitForFunction(
    (detail) => {
      const w = globalThis
      const report = w.document.querySelector('.telemetry')?.textContent ?? ''
      return (
        report.includes('earthDetail ' + detail) &&
        report.includes('earthStatus ready') &&
        /earth +status ready +detail 1 +maps 6/.test(report) &&
        w.performance.getEntriesByName('earth-detail').at(-1)?.detail === 'baked'
      )
    },
    phone ? 'compact' : 'full',
  )
  const report = await diagnostics.textContent()
  await writeFile(output + '/telemetry.txt', report)
  assert(report.includes('active ' + preset))
  await page.keyboard.press('Backquote')
  await diagnostics.waitFor({ state: 'hidden' })
  const run = await page.evaluate(async (frames) => {
    const w = globalThis
    const canvas = w.document.getElementById('space')
    const gl = canvas.getContext('webgl2')
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    const pixel = new Uint8Array(4)
    const frame = () => new Promise((resolve) => w.requestAnimationFrame(resolve))
    function sync() {
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
      if (gl.isContextLost() || gl.getError() || w.document.hidden) throw Error('Invalid run')
      return w.performance.now()
    }
    // A callback that only updated controls or HUD isn't a rendered
    // frame. Count the final fullscreen triangle on the default buffer.
    const times = [],
      waiting = [],
      finished = []
    const draw = gl.drawArrays
    let warm = 8,
      start
    gl.drawArrays = function (mode, first, count) {
      draw.call(this, mode, first, count)
      if (count !== 3 || gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING)) return
      if (warm > 0) warm--
      else if (start !== undefined && times.length < frames) {
        const at = w.performance.now()
        times.push(at - start)
        const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
        if (!fence) throw Error('Cannot observe completion')
        waiting.push({ fence, at })
      }
    }
    const startWarm = w.performance.now()
    while (warm) {
      await frame()
      if (w.performance.now() - startWarm > 30000) throw Error('Flight never warmed up')
    }
    start = sync()
    // A zero-timeout fence poll gives an upper bound on completion.
    // Stop submitting samples after the requested count. Subsequent
    // gameplay may continue while the sampled frames finish.
    while (finished.length < frames) {
      await frame()
      while (waiting.length) {
        const { fence, at } = waiting[0]
        const status = gl.clientWaitSync(fence, 0, 0)
        if (status === gl.TIMEOUT_EXPIRED) break
        if (status === gl.WAIT_FAILED) throw Error('Invalid GPU fence')
        gl.deleteSync(fence)
        finished.push(w.performance.now() - at)
        waiting.shift()
      }
      if (w.performance.now() - start > 120000) throw Error('Flight stopped drawing')
    }
    gl.drawArrays = draw
    const ms = w.performance.now() - start
    if (w.document.hidden || gl.isContextLost() || gl.getError()) throw Error('Invalid run')
    return {
      revision: w.document.documentElement.dataset.build,
      renderer: gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),
      width: canvas.width,
      height: canvas.height,
      readyMs: w.performance.getEntriesByName('flight-ready')[0].startTime,
      frames,
      ms,
      times,
      finished,
      fps: (frames * 1000) / ms,
    }
  }, +count)
  assert.match(run.renderer, /SwiftShader/)
  assert.equal(run.width, viewport.width)
  assert.equal(run.height, viewport.height)
  const { times, finished, ...summary } = run
  const gaps = times.map((at, i) => at - (times[i - 1] ?? 0)).sort((a, b) => a - b)
  const quantile = (q) => gaps[Math.ceil(gaps.length * q) - 1]
  const delays = finished.toSorted((a, b) => a - b)
  Object.assign(summary, {
    submissionMedianMs: quantile(0.5),
    submissionP95Ms: quantile(0.95),
    completionMedianMs: delays[Math.ceil(delays.length * 0.5) - 1],
    completionP95Ms: delays[Math.ceil(delays.length * 0.95) - 1],
    preset,
    browser: browser.version(),
  })
  log(summary)
  await page.screenshot({ path: output + '/orbit.png' })

  // Start the clock at the trusted click, excluding automation and scrolling.
  async function clickUntil(control, selector) {
    await control.evaluate((node) => {
      globalThis.performance.clearMarks('start-action')
      node.addEventListener(
        'click',
        (event) => {
          if (event.isTrusted) globalThis.performance.mark('start-action')
        },
        { once: true },
      )
    })
    await control.click()
    const done = await page.waitForFunction((selector) => {
      if (!globalThis.document.querySelector(selector)) return
      const clock = globalThis.performance
      return clock.now() - clock.getEntriesByName('start-action').at(-1).startTime
    }, selector)
    return done.jsonValue()
  }
  await page.keyboard.press('y')
  const pilot = page.locator('.tgu-autopilot')
  summary.moonMs = await clickUntil(
    pilot.locator('.places [value=moon]'),
    '.tgu-autopilot .engage:enabled',
  )
  assert.equal(await pilot.locator('h3').textContent(), 'Fly to Moon')
  const ready = pilot.locator('.quote[data-state=ready]')
  const first = await ready.textContent()
  await pilot.locator('.places [value=jupiter]').click()
  await pilot.locator('.quote[data-state=refused]').waitFor()
  summary.returnToMoonMs = await clickUntil(
    pilot.locator('.places [value=moon]'),
    '.tgu-autopilot .engage:enabled',
  )
  assert.equal(await ready.textContent(), first)
  await page.keyboard.press('Escape')
  await pilot.waitFor({ state: 'hidden' })
  await page.keyboard.press('m')
  const chart = page.locator('.tgu-orbit')
  await chart.locator('input[name=time]').fill('20000')
  await chart.locator('input[name=prograde]').fill('20')
  assert.equal(await chart.locator('input[name=time]').inputValue(), '20000')
  assert.equal(await chart.locator('input[name=prograde]').inputValue(), '20')
  try {
    summary.burnPlanMs = await clickUntil(chart.locator('.apply'), '.tgu-orbit .execute:enabled')
  } catch (error) {
    await writeFile(output + '/planner.txt', (await chart.textContent()) || '')
    await page.screenshot({ path: output + '/planner.png' })
    throw error
  }
  assert.match(await chart.locator('.forecast').textContent(), /Forecast ready.*1 of 1/)
  await page.keyboard.press('Escape')
  await chart.waitFor({ state: 'hidden' })
  // Match an actual Space press to the first completed draw after the
  // instrument reads full thrust. This includes the HUD update interval.
  await page.evaluate(() => {
    const w = globalThis
    const gl = w.document.getElementById('space').getContext('webgl2')
    const draw = gl.drawArrays
    const mark = (event) => {
      if (event.code !== 'Space' || !event.isTrusted) return
      w.removeEventListener('keydown', mark, true)
      const start = w.performance.now()
      gl.drawArrays = function (mode, first, count) {
        draw.call(this, mode, first, count)
        if (count !== 3 || gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING)) return
        if (w.document.querySelector('.thrust').textContent !== '100%') return
        gl.drawArrays = draw
        const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
        if (!fence) throw Error('Cannot observe thrust')
        function poll() {
          const status = gl.clientWaitSync(fence, 0, 0)
          if (status === gl.TIMEOUT_EXPIRED) return w.requestAnimationFrame(poll)
          gl.deleteSync(fence)
          if (status === gl.WAIT_FAILED || gl.isContextLost() || w.document.hidden)
            throw Error('Invalid thrust')
          w.performance.mark('burn-seen', { detail: w.performance.now() - start })
        }
        w.requestAnimationFrame(poll)
      }
    }
    w.addEventListener('keydown', mark, true)
  })
  await page.keyboard.down('Space')
  const burn = await page.waitForFunction(() => {
    const { document, performance } = globalThis
    if (
      document.querySelector('.thrust').textContent !== '100%' ||
      Number(document.querySelector('.fuel').textContent.match(/\d+/)[0]) >= 18000
    )
      return
    return performance.getEntriesByName('burn-seen')[0]?.detail
  })
  summary.thrustMs = await burn.jsonValue()
  await page.screenshot({ path: output + '/burn.png' })
  await page.keyboard.up('Space')
  await page.waitForFunction(
    () => globalThis.document.querySelector('.thrust').textContent === '0%',
  )
  assert.deepEqual(errors, [])
  await writeFile(output + '/flight.json', JSON.stringify({ ...summary, times, finished }))
  log({
    moonMs: summary.moonMs,
    returnToMoonMs: summary.returnToMoonMs,
    burnPlanMs: summary.burnPlanMs,
    thrustMs: summary.thrustMs,
  })
} finally {
  await browser?.close()
  await server.close()
}
