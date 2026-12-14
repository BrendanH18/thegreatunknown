/* global window, document, getComputedStyle, CanvasRenderingContext2D */
import { chromium, webkit, expect } from '@playwright/test'
import { createServer } from 'vite'
import { mkdir } from 'node:fs/promises'
import { log } from 'node:console'

const out = 'artifacts/w8/orbit-r2'
await mkdir(out, { recursive: true })
const server = await createServer({ configFile: false, server: { host: '127.0.0.1', hmr: false } })
await server.listen()

// Independently measure the canvas commands in CSS pixels. Use the drawn
// planet limb as a ruler. No production code or fixture-specific projector.
function observe() {
  const proto = CanvasRenderingContext2D.prototype
  let path = []
  for (const key of ['beginPath', 'lineTo', 'createRadialGradient', 'stroke']) {
    const original = proto[key]
    proto[key] = function (...args) {
      if (this.canvas.closest('.tgu-orbit')) {
        if (key === 'beginPath') path = []
        if (key === 'lineTo') path.push(args)
        if (key === 'createRadialGradient') window.limb = args.slice(3)
        if (key === 'stroke' && path.length > 2) window.stroke = path
      }
      return original.apply(this, args)
    }
  }
}

async function run(browser, [size, width, height]) {
  const mobile = size !== 'desktop'
  const id = browser.browserType().name() + '-' + size
  const page = await browser.newPage({
    viewport: { width, height },
    hasTouch: mobile,
    isMobile: mobile,
    deviceScaleFactor: mobile ? 2 : 1,
  })
  const errors = []
  page.on('pageerror', (e) => {
    errors.push(e.message)
    log(e.stack)
  })
  page.setDefaultTimeout(8000)
  await page.addInitScript(observe)
  const button = (name) => page.getByRole('button', { name, exact: true })
  const press = (loc) => (mobile ? loc.tap() : loc.press('Enter'))
  const forecast = page.locator('.forecast')
  const pick = page.getByLabel('Planned burn')
  const leg = page.getByLabel('Forecast leg')
  const time = page.locator('input[name=time]')
  const execute = button('Execute next burn')
  const screenshot = async (name) => {
    await page.screenshot({ path: out + '/' + id + '-' + name + '.png' })
    const clipped = await page.evaluate(() =>
      [
        ...document.querySelectorAll(
          '.tgu-orbit,.tgu-orbit section,.editor,.legend,.geometry,.tgu-orbit aside',
        ),
      ]
        .filter(
          (e) =>
            e.scrollWidth > e.clientWidth + 1 ||
            (!e.classList.contains('editor') && e.scrollHeight > e.clientHeight + 1),
        )
        .map((e) => [e.className, e.clientHeight, e.scrollHeight]),
    )
    expect(clipped).toEqual([])
  }
  try {
    await page.goto(server.resolvedUrls.local[0] + 'tools/orbit-review/')
    await page.waitForFunction(() => !!window.review)
    await page.locator('#space').focus()
    if (mobile) {
      await press(button('Open map'))
      await press(page.getByRole('button', { name: /^Orbit/ }))
    } else await page.keyboard.press('m')
    await expect(forecast).toContainText('Forecast ready')
    const recipe = await page.evaluate(() =>
      window.review.capture.map((n) => ({ ...n, time: n.time - window.review.epoch })),
    )
    for (const [i, burn] of recipe.entries()) {
      if (i) {
        await press(button('+ New'))
        await expect(time).toBeFocused()
        await expect(time).toBeInViewport({ ratio: 0.99 })
      }
      for (const [field, value] of Object.entries(burn))
        await page.locator('input[name=' + field + ']').fill(String(value))
      await press(button('Add burn'))
      await expect(forecast).toContainText(`${i + 1} of ${i + 1} burns covered`)
      await expect(execute).toBeEnabled()
      await expect(pick).toBeFocused()
      await expect(pick).toBeInViewport({ ratio: 0.99 })
      await expect(time).toBeInViewport({ ratio: 0.99 })
    }
    await expect(page.locator('.ticks i')).toHaveCount(3)
    const contrast = await button('Update burn').evaluate((el) => {
      const luminance = (color) =>
        color
          .match(/\d+/g)
          .slice(0, 3)
          .reduce((sum, value, i) => {
            const v = value / 255
            return (
              sum +
              [0.2126, 0.7152, 0.0722][i] *
                (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
            )
          }, 0)
      const style = getComputedStyle(el)
      return (
        ((luminance(style.color) + 0.05) / (luminance(style.backgroundColor) + 0.05)) *
        Number(style.opacity)
      )
    })
    expect(contrast).toBeGreaterThan(4.5)
    await expect(pick.locator('option').first()).toHaveText('Burn 1 · +0:01:00')
    await expect(page.locator('.legend')).toContainText('Planes unfolded')
    await expect(page.locator('.approach')).toContainText('5983 km')
    await pick.selectOption('0')
    await expect(leg).toHaveValue('0')
    await expect(page.locator('.geometry')).toContainText('6771 km')
    await screenshot('earth')
    const beforeZoom = await page.evaluate(() => window.limb[2])
    await press(button('Close-up'))
    await page.waitForFunction((previous) => window.limb[2] > 1.5 * previous, beforeZoom)
    const geometry = await page.evaluate(() => {
      const [cx, cy, r] = window.limb
      const flight = window.review.read().flight
      const earthKm = flight.primary.body.radius / 1000
      const points = flight.trajectory.points.filter((p) => p.frameId === 'earth')
      const chart = document.querySelector('.tgu-orbit canvas').getBoundingClientRect()
      const projected = window.stroke.map(([x, y], i) => {
        const p = points[i]
        const { x: u, y: v, z: w } = p.position
        const km = (Math.hypot(x - cx, y - cy) * earthKm) / r
        return {
          errorMetres: Math.abs(1000 * km - Math.hypot(u, v, w)),
          offset: p.time - flight.time,
          seconds: Math.round(p.time - flight.time),
          km,
          x: x + chart.x,
          y: y + chart.y,
        }
      })
      return {
        earthKm,
        count: points.length,
        actual: projected.length,
        limb: r,
        minimum: Math.min(...projected.map((p) => p.km)),
        maxErrorMetres: Math.max(...projected.map((p) => p.errorMetres)),
        pinned: projected.filter((p) => [60, 809, 1507].includes(p.seconds)),
      }
    })
    log(id, JSON.stringify({ ...geometry, contrast }))
    expect(geometry.actual).toBe(geometry.count)
    expect(geometry.minimum).toBeGreaterThan(geometry.earthKm)
    expect(geometry.maxErrorMetres).toBeLessThan(0.001)
    const [start, , a, b] = geometry.pinned
    expect(Math.round(a.km)).toBe(8752)
    expect(Math.round(b.km)).toBe(12267)
    await screenshot('departure')
    if (size === 'phone' && browser.browserType() === chromium) {
      const cdp = await page.context().newCDPSession(page)
      const touch = (type, point) =>
        cdp.send('Input.dispatchTouchEvent', {
          type,
          touchPoints: point ? [{ x: point.x, y: point.y }] : [],
        })
      await touch('touchStart', start)
      await touch('touchMove', a)
      await touch('touchMove', b)
      await touch('touchEnd')
    } else {
      await page.mouse.move(start.x, start.y)
      await page.mouse.down()
      await page.mouse.move(b.x, b.y, { steps: 5 })
      await page.mouse.up()
    }
    await expect(page.locator('.validation')).toContainText('Unsaved')
    await expect(execute).toBeDisabled()
    const offset = Number(await time.inputValue())
    expect(Math.abs(offset - 1507)).toBeLessThan(100)
    expect(
      await page.evaluate(() => window.review.read().flight.nodes[0].time - window.review.epoch),
    ).toBe(60)
    if (size === 'phone' || size === 'desktop') {
      for (const sample of [a, b]) {
        await time.fill(String(sample.offset))
        await expect(page.locator('.geometry')).toContainText(
          'Radius ' +
            Math.round(sample.km) +
            ' km · Altitude ' +
            Math.round(sample.km - geometry.earthKm) +
            ' km',
        )
        // Also show the millisecond entry a pilot can comfortably read.
        await time.fill(sample.offset.toFixed(3))
        await expect(page.locator('.geometry')).toContainText(
          'Radius ≈' +
            Math.round(sample.km) +
            ' km · Altitude ≈' +
            Math.round(sample.km - geometry.earthKm) +
            ' km',
        )
        await screenshot('sample-' + sample.seconds)
      }
    }
    await time.fill('809')
    await expect(page.locator('.geometry')).toContainText(/Altitude ≈23\d\d km/)
    await screenshot('cursor')
    const slider = page.getByRole('slider', { name: 'Adjust time' })
    await slider.press('ArrowRight')
    await expect(time).toHaveValue('810')
    await press(button('Reset'))
    await expect(time).toHaveValue('60')
    await expect(time).toBeInViewport({ ratio: 0.99 })
    await pick.selectOption('2')
    await expect(leg).toHaveValue('1')
    await expect(page.locator('.route')).toContainText('Moon radius')
    await expect(button('Close-up')).toHaveAttribute('aria-pressed', 'true')
    await screenshot('moon')
    await press(button('Close-up'))
    await expect(button('Close-up')).toHaveAttribute('aria-pressed', 'false')
    await screenshot('arrival')
    await page.locator('[name=radial]').fill('1')
    await press(button('Update burn'))
    await expect(pick).toBeFocused()
    await expect(execute).toBeEnabled()
    await expect(pick).toHaveValue('2')
    await expect(time).toBeInViewport({ ratio: 0.99 })
    expect(await page.evaluate(() => window.review.read().flight.nodes[2].radial)).toBe(1)
    await press(button('Return to flight'))
    await expect(page.locator('#space')).toBeFocused()
    const timings = await page.evaluate(() => window.review.timings)
    log(id, 'ready play.update n / max ms', timings.length, Math.max(...timings), 'drag T+', offset)
    expect(errors).toEqual([])
  } catch (e) {
    await page.screenshot({ path: out + '/' + id + '-error.png' })
    log(await page.locator('body').innerText())
    throw e
  } finally {
    await page.close()
  }
}
try {
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch()
    try {
      for (const profile of [
        ['desktop', 1440, 900],
        ['phone', 390, 844],
        ['mini', 320, 568],
        ['landscape', 568, 320],
        ['tablet', 820, 1180],
      ])
        await run(browser, profile)
    } finally {
      await browser.close()
    }
  }
} finally {
  await server.close()
}
