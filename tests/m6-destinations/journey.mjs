// Run after the production build with OUT set to a fresh evidence directory.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { env } from 'node:process'
import { chromium, expect } from '@playwright/test'
import { preview } from 'vite'
import { previewHeaders } from '../../tools/server-policy.ts'

const out = env.OUT
if (!out) throw Error('Set OUT to a new directory')
await mkdir(out)
const server = await preview({
  configFile: false,
  preview: { host: '127.0.0.1', port: 4175, strictPort: true, headers: previewHeaders },
})
try {
  const browser = await chromium.launch({
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-webgpu'],
  })
  try {
    await reopen(browser)
    await journey(browser, 'unknown', 42, 'gen/1/0,10,0/0', 'TGU 0,10,0 0')
    await journey(browser, 'sandbox', 0, 'gen/1/10,0,0/0', 'TGU 10,0,0 0')
  } finally {
    await browser.close()
  }
} finally {
  await server.close()
}

// Hold only the next frame callbacks across the native inputs. Playwright's
// installed clock still replaces the browser timers after resume, which
// can stall later screenshots. Leave timestamps, timers and readback native.
async function betweenFrames(page, inputs) {
  const release = await page.evaluateHandle(async () => {
    const { window } = globalThis
    const request = window.requestAnimationFrame
    const cancel = window.cancelAnimationFrame
    const waiting = new Map()
    let id = 0
    window.requestAnimationFrame = (callback) => {
      waiting.set(--id, callback)
      return id
    }
    window.cancelAnimationFrame = (key) => {
      if (!waiting.delete(key)) cancel.call(window, key)
    }
    // Drain the frame already submitted by the flight loop.
    await new Promise((resolve) => request.call(window, resolve))
    return () => {
      window.requestAnimationFrame = request
      window.cancelAnimationFrame = cancel
      for (const callback of waiting.values()) window.requestAnimationFrame(callback)
    }
  })
  try {
    await inputs()
  } finally {
    await release.evaluate((resume) => resume())
    await release.dispose()
  }
}

async function reopen(browser) {
  const page = await browser.newPage({ viewport: { width: 850, height: 580 } })
  const button = (name) => page.getByRole('button', { name, exact: true })
  const atlas = page.locator('.tgu-atlas')
  const key = (k) => page.keyboard.press(k)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  try {
    await page.goto('http://127.0.0.1:4175/')
    await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 60000 })
    await key('g')
    for (const source of ['Binary stars', 'Survey targets']) {
      await button('Browse stars').click()
      await button(source).click()
      await expect(atlas.locator('.identity small')).toContainText('Unvisited')
      await button('Star details').click()
      await expect(atlas.locator('.starAddress')).toHaveText(/^gen\//)
      // Leave no flight frame between the two native cancels and the shortcut.
      await betweenFrames(page, async () => {
        await key('Escape')
        await expect(button('Star details')).toBeFocused()
        await key('Escape')
        await key('g')
      })
      await expect(atlas.locator('.identity small')).toHaveText('sun · Here')
      await expect(atlas.locator('canvas')).toBeFocused()
      await expect(button('Review jump')).toBeDisabled()
    }
    // A native dismissal can also leave the session in galaxy until redraw.
    await atlas.evaluate((dialog) => dialog.close())
    await expect(atlas).toBeVisible()
    await expect(atlas.locator('canvas')).toBeFocused()
    await key('Escape')
    await expect(page.locator('#space')).toBeFocused()
    await expect(page.locator('.tgu')).toBeVisible()
    await expect(page.locator('.tgu .mass')).toHaveText('18000 kg')
    expect(errors).toEqual([])
  } finally {
    await page.close()
  }
}

async function journey(browser, mode, seed, id, name) {
  const touch = mode === 'unknown'
  const viewport = touch ? { width: 390, height: 844 } : { width: 1280, height: 720 }
  const page = await browser.newPage({ viewport, hasTouch: touch, isMobile: touch })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  const path = (suffix) => join(out, mode + '-' + suffix)
  const capture = (stage) => page.screenshot({ path: path(stage + '.png') })
  const button = (label) => page.getByRole('button', { name: label, exact: true })
  const press = (label) => (touch ? button(label).tap() : button(label).click())
  const key = (k) => page.keyboard.press(k)
  const atlas = page.locator('.tgu-atlas')
  const identity = atlas.locator('.identity small')
  const fuel = atlas.locator('article .fuel')
  const quote = atlas.locator('article [role=status]')
  const ready = { timeout: 60000 }
  const receipt = { mode, seed, viewport, errors }

  async function galaxy() {
    if (touch) {
      await press('Open map')
      await press(/^Galaxy/)
    } else await key('g')
    await expect(atlas.locator('.sampleBar span')).toContainText('4049 local', ready)
  }
  async function find() {
    if (touch) await press('Browse stars')
    else {
      await key('Shift+Tab')
      await key('Shift+Tab')
      await expect(button('Browse stars')).toBeFocused()
      await key('Enter')
      await expect(button('Local stars')).toBeFocused()
      for (let i = 0; i < 5; i++) await key('Tab')
      await expect(button('Survey targets')).toBeFocused()
    }
    const picker = atlas.locator('.starPicker')
    await expect(picker).toBeVisible()
    if (touch) {
      await page.setViewportSize({ width: 320, height: 568 })
      expect(await picker.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
      await button('Open cell').scrollIntoViewIfNeeded()
      await expect(button('Open cell')).toBeInViewport({ ratio: 1 })
      await button('Local stars').scrollIntoViewIfNeeded()
      await page.setViewportSize(viewport)
    }
    expect(await picker.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    for (const label of ['Binary stars', 'Survey targets']) {
      const rect = await button(label).boundingBox()
      expect(rect.height).toBeGreaterThanOrEqual(44)
      expect(rect.x + rect.width).toBeLessThanOrEqual(viewport.width)
      expect(rect.y + rect.height).toBeLessThanOrEqual(viewport.height)
    }
    await capture('picker')
    if (touch) await press('Survey targets')
    else await key('Enter')
    await expect(atlas.locator('.sampleBar span')).toContainText('scan and dust range', ready)
    await expect(identity).toHaveText(id + ' · Unvisited')
    await expect(atlas.locator('.identity strong')).toHaveText(name)
    expect(await atlas.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  }
  async function collect() {
    await press('Select target')
    await press('World 1')
    await expect(page.locator('#target-name')).toHaveText('World 1')
    await press(/^Scan/)
    await expect(button(/^Collect/)).toBeVisible(ready)
    await press(/^Collect/)
    await expect(button(/^Inspect/)).toBeVisible(ready)
  }
  async function menu() {
    await press('Flights')
    await press('New & saved flights')
  }
  try {
    await page.goto('http://127.0.0.1:4175/')
    await expect(page.locator('#space')).toHaveAttribute('data-backend', 'webgl2', ready)
    await menu()
    await press('New flight')
    await page.getByLabel('Seed', { exact: true }).fill(String(seed))
    await page.locator('.launch[data-mode=' + mode + ']').click()
    await press('Start flight')
    await expect(page.locator('.flight-menu')).toHaveCount(0, ready)
    await expect(page.locator('#space')).toBeFocused(ready)
    if (mode === 'unknown') {
      await galaxy()
      await find()
      await expect(quote).toContainText('Unlock the jump drive first')
      await expect(button('Review jump')).toBeDisabled()
      await capture('locked')
      await press('Return to flight')
      await collect()
      await press('Flights')
      await press('Upgrades')
      await press('Review jump drive')
      await press('Buy upgrade')
      await expect(page.locator('.flight-journal .funds')).toContainText('2 data · 1 resource')
      await press('Return to flight')
    }
    await galaxy()
    await find()
    await expect(quote).toHaveText('Eligible for jump')
    const terms = await fuel.innerText()
    receipt.terms = terms
    await capture('selected')
    if (touch) await press('Review jump')
    else {
      const focused = () => button('Review jump').evaluate((b) => b.matches(':focus'))
      for (let i = 0; i < 12 && !(await focused()); i++) await key('Tab')
      await expect(button('Review jump')).toBeFocused()
      await key('Enter')
    }
    const review = page.getByRole('dialog', { name: 'Jump to ' + name + '?' })
    await expect(review.locator('p')).toContainText(id + ' ·')
    await expect(review.locator('p')).toContainText(terms)
    await expect(button('Cancel')).toBeFocused()
    await capture('review')
    await key('Escape')
    await expect(review).toBeHidden()
    await expect(identity).toHaveText(id + ' · Unvisited')
    await expect(fuel).toHaveText(terms)
    await press('Review jump')
    if (!touch) {
      // Cancel an admitted replacement and retry the same address without
      // letting the flight loop observe a panel change between Escape and G.
      const origin = await page.locator('#space').elementHandle()
      const staged = page.locator('body > canvas[inert]')
      await betweenFrames(page, async () => {
        await button('Confirm jump').press('Enter')
        await expect(quote).toHaveText('Jump requested · ' + id)
        await expect(staged).toHaveCount(1)
        await key('Escape')
        await key('g')
      })
      await expect(identity).toHaveText('sun · Here', ready)
      await expect(staged).toHaveCount(0, ready)
      expect(await origin.evaluate((el) => el.isConnected && el.id === 'space')).toBe(true)
      await expect(page.locator('.mass')).toHaveText('18000 kg')
      await press('Browse stars')
      await press('Survey targets')
      await expect(identity).toHaveText(id + ' · Unvisited', ready)
      await expect(fuel).toHaveText(terms)
      await press('Review jump')
      await expect(review.locator('p')).toContainText(terms)
    }
    await press('Confirm jump')
    await expect(atlas).toHaveCount(0, ready)
    await expect(page.locator('.mass')).toHaveText(touch ? '17500 kg' : '17833 kg', ready)
    await capture('arrived')
    await galaxy()
    await expect(identity).toHaveText(id + ' · Here')
    await press('Browse stars')
    await press('Survey targets')
    await expect(quote).toContainText('Drive cooling', ready)
    await expect(button('Review jump')).toBeDisabled()
    await expect(atlas.locator('.results button[data-id="' + id + '"]')).toHaveCount(0)
    await capture('cooling')
    await press('Return to flight')
    await collect()
    await capture('collected')
    await menu()
    await press('Save flight')
    await expect(page.locator('.flight-menu .notice')).toContainText(
      'Flight saved on this device',
      ready,
    )
    const download = page.waitForEvent('download')
    await press(touch ? 'Export The Great Unknown' : 'Export Sandbox')
    await (await download).saveAs(path('saved.json'))
    const saved = JSON.parse(await readFile(path('saved.json'), 'utf8'))
    const { snapshot, events } = saved.record.voyage
    const body = id + '/disk/p0'
    expect(snapshot.system.id).toBe(id)
    expect(snapshot.ship.frameId).toBe(body)
    expect(snapshot.ship.fuel).toBe(18000 - (touch ? 500 : 500 / 3))
    expect(snapshot.journal.sampled).toContain(body)
    expect(snapshot.journal.resources).toBe(touch ? 3 : 2)
    expect(events.filter((e) => e.kind === 'arrival').map((e) => e.systemId)).toEqual([id])
    receipt.journal = snapshot.journal
    expect(errors).toEqual([])
  } catch (error) {
    receipt.failure = await page.locator('body').innerText().catch(String)
    // A second readback failure must not replace the original error.
    await capture('failure').catch((cause) => {
      receipt.captureError = String(cause)
    })
    throw error
  } finally {
    await writeFile(path('receipt.json'), JSON.stringify(receipt, null, 2))
    await page.close()
  }
}
