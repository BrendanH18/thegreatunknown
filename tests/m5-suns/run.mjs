// Run in the integrated M5 tree. No server or navigable test route.
/* global window */
import assert from 'node:assert/strict'
import { log } from 'node:console'
import { argv } from 'node:process'
import { URL } from 'node:url'
import { chromium, expect } from '@playwright/test'
import { build } from 'vite'

const output = argv[2] || 'artifacts/w9/m5-release'
const result = await build({
  configFile: false,
  logLevel: 'error',
  build: { write: false, lib: { entry: 'tests/m5-suns/view.mjs', formats: ['es'] } },
})
const chunks = (Array.isArray(result) ? result[0] : result).output
const css = chunks.find((c) => c.fileName.endsWith('.css')).source
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.route('**/*', (route) => {
    const path = new URL(route.request().url()).pathname.slice(1)
    if (!path)
      return route.fulfill({
        contentType: 'text/html',
        body: `<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#07111f}canvas{display:block}${css}</style><canvas width="960" height="540"></canvas><dialog></dialog>`,
      })
    if (path === 'catalogue/hyg-4.4.bin') return route.fulfill({ path: 'public/' + path })
    const chunk = chunks.find((c) => c.fileName === path)
    if (!chunk) return route.abort()
    return route.fulfill({ contentType: 'application/javascript', body: chunk.code })
  })
  const button = (name) => page.getByRole('button', { name, exact: true })
  const search = page.getByRole('searchbox')
  const target = page.locator('.selection strong')
  const shot = (name) => page.screenshot({ path: output + '/' + name + '.png' })
  for (const pair of [false, true]) {
    await page.goto('https://suns.test/')
    const entry = chunks.find((c) => c.isEntry).fileName
    await page.evaluate(
      async ({ entry, pair }) => {
        window.rig = await (await import('/' + entry)).mount(pair)
      },
      { entry, pair },
    )
    for (const close of pair ? [false, true] : [false]) {
      const name = close ? 'companion' : pair ? 'pair' : 'sol'
      const frame = await page.evaluate((near) => window.rig.draw(near), close)
      log(name, JSON.stringify(frame))
      await shot(name)
      assert.equal(frame.skyStars, frame.expected)
      assert.ok(frame.skyStars > 0 && frame.skyExposure <= 0.1)
      assert.ok(frame.pixels.every(({ rgb }) => Math.max(...rgb) > 150))
    }
    const info = await page.evaluate(() => window.rig.open())
    await expect(button(pair ? 'System' : 'Inner')).toHaveAttribute('aria-pressed', 'true')
    if (pair) {
      log(info)
      assert.ok(info.au > 100)
      await button('Inner').click()
      await expect(button('Inner')).toHaveAttribute('aria-pressed', 'true')
      await shot('inner')
      await search.fill('companion')
      await expect(page.locator('.results button:visible')).toHaveCount(1)
      await search.press('Enter')
      await expect(target).toHaveText(info.name)
      assert.equal(await page.evaluate(() => window.rig.target()), info.id)
      await expect(button('System')).toHaveAttribute('aria-pressed', 'true')
      await expect(page.locator('.selection')).toContainText(info.au.toFixed(2) + ' AU')
      await expect(page.locator('.period')).toContainText(info.years.toFixed(1) + ' yr')
      await shot('system')
      const map = page.locator('dialog canvas')
      const scale = await map.getAttribute('aria-description')
      await button('Zoom out').click()
      await expect(map).not.toHaveAttribute('aria-description', scale)
      await button('Zoom in').click()
      await expect(map).toHaveAttribute('aria-description', scale)
      await button('Focus').click()
      await expect(page.locator('.epoch')).toContainText(info.name + ' frame')
      await page.setViewportSize({ width: 390, height: 844 })
      await button('System').click()
      await expect(button('System')).toHaveAttribute('aria-pressed', 'true')
      await shot('portrait')
    } else {
      await search.fill('Moon')
      await page.locator('.results button:visible').first().click()
      await expect(target).toHaveText('Moon')
    }
    await button('Clear target').click()
    await expect(target).toHaveText('No target')
    assert.equal(await page.evaluate(() => window.rig.target()), null)
    await button('Return to flight').click()
    await expect(page.locator('dialog')).toBeHidden()
    assert.equal(await page.evaluate(() => window.rig.dispose()), 0)
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
