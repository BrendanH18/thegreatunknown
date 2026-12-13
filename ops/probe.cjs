// Run inside the base image with NODE_PATH pointing to its global Playwright.
const { chromium, firefox, webkit } = require('playwright')
const assert = require('node:assert/strict')

async function check(engine, name, options = {}) {
  const browser = await engine.launch(options)
  try {
    const page = await browser.newPage()
    const pixel = await page.evaluate(() => {
      const gl = document.createElement('canvas').getContext('webgl2')
      if (!gl) return null
      gl.clearColor(0.1, 0.3, 0.75, 1)
      gl.clear(gl.COLOR_BUFFER_BIT)
      const out = new Uint8Array(4)
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, out)
      return Array.from(out)
    })
    assert.ok(pixel && pixel.every((v, i) => Math.abs(v - [26, 77, 191, 255][i]) <= 1))
    console.log(name, browser.version(), 'WebGL2', pixel)
  } finally {
    await browser.close()
  }
}

async function run() {
  const args = ['--enable-unsafe-swiftshader']
  await check(chromium, 'Chromium', { args })
  await check(chromium, 'Chrome', { channel: 'chrome', args })
  await check(chromium, 'Edge', { channel: 'msedge', args })
  await check(webkit, 'WebKit')
  await check(firefox, 'Firefox')
}

run().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
