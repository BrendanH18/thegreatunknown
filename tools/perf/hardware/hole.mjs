// A separate optical view after the two timed burns. The paused flight and
// its proof are already sealed. Failure here never upgrades or erases them.
import assert from 'node:assert/strict'
import { performance } from 'node:perf_hooks'
import { activity, gpuProcess, identity, processEvidence } from './proof.mjs'
import { hardware } from './trace.mjs'

export async function visit(page, browser, output, report, real) {
  const hole = (report.hole = { completed: false, verified: false, failure: 'open' })
  const button = (name) => page.getByRole('button', { name, exact: true })
  const errors = report.errors.length
  page.setDefaultTimeout(6000)
  try {
    const before = await gpuProcess(browser)
    await button('Flights').click()
    const start = performance.now()
    await button('Observatory').click()
    hole.failure = 'ready'
    const deck = page.locator('dialog[open][data-target="hole"][data-phase="ready"]')
    await deck.waitFor({ timeout: 22000 })
    hole.loadMs = performance.now() - start
    const canvas = deck.locator('canvas')
    hole.failure = 'draw'
    hole.start = performance.now()
    const facts = await canvas.evaluate(
      async (c, { count, limit }) => {
        const times = []
        const w = globalThis
        await new Promise((resolve) => {
          const draw = () => {
            times.push(w.performance.now())
            if (times.length >= count) {
              c.removeEventListener('observatory-draw', draw)
              resolve()
            }
          }
          c.addEventListener('observatory-draw', draw)
          w.setTimeout(() => {
            c.removeEventListener('observatory-draw', draw)
            resolve()
          }, limit)
        })
        const backend = c.dataset.backend
        const gl = backend === 'webgl2' && c.getContext('webgl2')
        const ext = gl && gl.getExtension('WEBGL_debug_renderer_info')
        return {
          times,
          width: c.width,
          height: c.height,
          backend,
          hidden: w.document.hidden,
          vendor: ext && gl.getParameter(ext.UNMASKED_VENDOR_WEBGL),
          renderer: ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),
          adapters: w.flightTrace.adapters.slice(1),
          live: gl ? !gl.isContextLost() : !!c.getContext('webgpu')?.getConfiguration()?.device,
        }
      },
      // Rehearsal proves eight real draws on a CPU renderer. The native
      // profile still needs sixty draws within ten seconds.
      real ? { count: 60, limit: 10000 } : { count: 8, limit: 30000 },
    )
    hole.end = performance.now()
    const { vendor, renderer, adapters, ...state } = facts
    Object.assign(hole, state, {
      unmasked: identity(vendor, renderer),
      hardwareAdapter: hardware(adapters),
    })
    hole.process = processEvidence(before, await gpuProcess(browser))
    if (real) hole.activity = activity(report.samples, report.idleEnd, hole.start, hole.end)
    hole.failure = 'image'
    const shot = await page.screenshot({ path: output + '/hole.png' })
    hole.pixels = await page.evaluate(async (encoded) => {
      const w = globalThis
      const bmp = await w.createImageBitmap(
        new w.Blob([Uint8Array.from(w.atob(encoded), (s) => s.charCodeAt(0))]),
      )
      const side = Math.floor(Math.min(bmp.width, bmp.height) * 0.4)
      const ctx = new w.OffscreenCanvas(side, side).getContext('2d')
      ctx.drawImage(bmp, Math.floor((side - bmp.width) / 2), Math.floor((side - bmp.height) / 2))
      bmp.close()
      const { data } = ctx.getImageData(0, 0, side, side)
      let dark = 0,
        lit = 0
      for (let i = 0; i < data.length; i += 4) {
        if (Math.max(data[i], data[i + 1], data[i + 2]) < 45) dark++
        if (data[i] > 125 && data[i] > data[i + 2]) lit++
      }
      return { dark, lit, area: side * side }
    }, shot.toString('base64'))
    hole.failure = 'evidence'
    assert(hole.pixels.lit > hole.pixels.area * 0.001 && hole.pixels.dark > hole.pixels.area * 0.01)
    assert(
      report.errors.length === errors &&
        report.requested.includes('/v1.r32f') &&
        report.requested.includes('/lens.bin'),
    )
    assert(
      hole.backend === report.backend &&
        hole.live &&
        !hole.hidden &&
        hole.times.length === (real ? 60 : 8),
    )
    if (real) {
      assert(
        !report.sensorError &&
          hole.activity?.verified &&
          hole.process.stable &&
          hole.process.cpuAdvanced &&
          hole.process.bound,
      )
      assert(
        hole.backend === 'webgl2'
          ? hole.unmasked.vendor === 'nvidia' && hole.unmasked.renderer === 'nvidia'
          : hole.hardwareAdapter,
      )
    }
    hole.completed = true
    hole.verified = real
    delete hole.failure
  } catch {
    if (!hole.pixels)
      await page.screenshot({ path: output + '/hole.png', timeout: 3000 }).catch(() => {})
  }
}
