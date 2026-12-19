/* global window */
// node tests/m7-earth/orbit.mjs on Boat
import assert from 'node:assert/strict'
import { log } from 'node:console'
import { chromium } from '@playwright/test'
import { createServer } from 'vite'

const server = await createServer({ configFile: false, server: { host: '127.0.0.1', port: 0 } })
await server.listen()
try {
  for (const backend of ['gl', 'gpu']) {
    const browser = await chromium.launch({
      args: [
        '--enable-unsafe-swiftshader',
        '--use-angle=swiftshader',
        ...(backend === 'gpu'
          ? ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader']
          : []),
      ],
    })
    try {
      const page = await browser.newPage()
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      page.on('console', (m) => {
        if (m.type() === 'error') errors.push(m.text())
      })
      await page.goto(server.resolvedUrls.local[0] + 'tests/m7-earth/orbit.html?' + backend)
      const result = await page.evaluate(() => window.result)
      assert.deepEqual(errors, [])
      assert.equal(result.backend, backend)
      const { fallback, blend, west, east, screen, polar, cloud, decks } = result
      for (const { level, up, dusk, low, high, seam } of [result.fitted, result.baked]) {
        // At 45° every ray points up. Daylight stays blue across the
        // frame, dims away from the horizon and thins with altitude.
        assert(up.cool > 0.98 && up.blue > 6 && level.blue > up.blue * 2)
        assert(high.blue < up.blue * 0.3)
        // The low Sun must not turn the whole sky into an amber band.
        assert(dusk.cool > 0.8 && dusk.blue > dusk.red * 1.5 && low.red < 24)
        // A 200 m step through the outer shell must not flash the limb.
        assert(seam < 1000)
      }
      // The hot core stays narrow through promotion and follows the
      // moving Sun. A blue upper column survives above the warm band.
      for (const dawn of [fallback, blend, west, east]) {
        assert(dawn.gold > 100 && dawn.gold < 2000)
        assert(dawn.blue > 350)
        assert(dawn.green < 30)
      }
      assert(Math.abs(west.x - fallback.x) < 35 && Math.abs(west.x - blend.x) < 35)
      assert(east.x - west.x > 150)
      // A white background should be partly attenuated in the dark
      // limb. An additive shell only gives transparent or opaque pixels.
      assert(screen.partial > 500)
      assert(polar.green > 500 && cloud.green < 30)
      assert(cloud.change > 10000)
      assert(decks.every((changed) => changed > 1000))
      log(backend, {
        dawn: [west.x, east.x],
        attenuated: screen.partial,
        aurora: polar.green,
        weather: cloud.change,
        decks,
        daylight: [result.fitted.up.cool, result.baked.up.cool],
      })
    } finally {
      await browser.close()
    }
  }
} finally {
  await server.close()
}
