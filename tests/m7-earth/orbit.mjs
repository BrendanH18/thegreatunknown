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
      })
    } finally {
      await browser.close()
    }
  }
} finally {
  await server.close()
}
