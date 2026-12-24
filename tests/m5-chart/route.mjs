import assert from 'node:assert/strict'
import console from 'node:console'
import { mkdir } from 'node:fs/promises'
import { argv } from 'node:process'
import { chromium } from '@playwright/test'
import { createServer } from 'vite'

const out = argv[2]
await mkdir(out)
const server = await createServer({ server: { port: 5176, hmr: false } })
await server.listen()
const browser = await chromium.launch()
try {
  for (const [width, height, deviceScaleFactor] of [
    [1280, 800, 1],
    [390, 844, 2],
  ]) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor })
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    // Read the actual CSS-coordinate draw calls to locate the caption at
    // each breakpoint. Leave the voyage, worker and input path unchanged.
    await page.addInitScript(() => {
      const ctx = globalThis.CanvasRenderingContext2D.prototype
      const { drawImage, fillText } = ctx
      ctx.drawImage = function (source, ...args) {
        if (this.canvas.closest('.tgu-atlas') && source.width === 1024) {
          globalThis.layer = args
          globalThis.labels = []
          globalThis.square = source
        }
        return drawImage.call(this, source, ...args)
      }
      ctx.fillText = function (text, x, y, ...args) {
        if (this.canvas.closest('.tgu-atlas') && globalThis.labels)
          globalThis.labels.push({ text, x, y, width: this.measureText(text).width })
        return fillText.call(this, text, x, y, ...args)
      }
    })
    try {
      await page.goto('http://127.0.0.1:5176/play?mode=sol')
      await page.locator('body[data-flight=active]').waitFor({ timeout: 60000 })
      await page.keyboard.press('g')
      const atlas = page.locator('.tgu-atlas')
      const canvas = atlas.locator('canvas')
      await atlas.locator('.sources').click()
      await page.getByRole('button', { name: 'Regions', exact: true }).click()
      await page.waitForFunction(() => globalThis.labels?.some((l) => l.text === 'Arm 1'))
      const labels = await page.evaluate(() => globalThis.labels)
      console.log({ width, labels, layer: await page.evaluate(() => globalThis.layer) })
      await canvas.screenshot({ path: out + '/' + width + '.png' })
      for (const a of labels)
        for (const b of labels)
          if (a !== b && Math.abs(a.y - b.y) < 22)
            assert.ok(a.x + a.width <= b.x || b.x + b.width <= a.x)
      const arm = labels.find((label) => label.text === 'Arm 1')
      await canvas.click({ position: { x: arm.x + 10, y: arm.y - 5 } })
      const id = await atlas.locator('.identity small').textContent()
      console.log({ width, id })
      assert.match(id, /^gen\/1\/494,-316,862\//)
      // Diffuse light above the bulge is not a destination.
      const box = await canvas.boundingBox()
      await canvas.click({ position: { x: box.width / 2, y: box.height * 0.18 } })
      assert.equal(await atlas.locator('.identity small').textContent(), id)
      await canvas.press('+')
      await page.waitForFunction(() => globalThis.layer[3] < 1024)
      const before = await page.evaluate(() => globalThis.layer)
      await canvas.press('ArrowLeft')
      await page.waitForFunction((sx) => globalThis.layer[0] < sx, before[0])
      await canvas.press('Escape')
      await atlas.waitFor({ state: 'detached' })
      assert.equal(await page.evaluate(() => globalThis.square.width), 0)
      assert.deepEqual(errors, [])
    } catch (error) {
      console.log(errors, (await page.locator('body').innerText()).slice(0, 800))
      await page.screenshot({ path: out + '/' + width + '-failure.png' })
      throw error
    } finally {
      await page.close()
    }
  }
} finally {
  await browser.close()
  await server.close()
}
