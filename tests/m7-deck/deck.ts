import { readFile, writeFile } from 'node:fs/promises'
import { expect, test, type Locator } from '@playwright/test'

test('pilot retries the lens, frames a real observation and takes home a PNG', async ({
  page,
}, info) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const touch = info.project.use.hasTouch
  const press = (item: Locator) => (touch ? item.tap() : item.click())
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const deck = page.getByRole('dialog', { name: 'Observatory', exact: true })
  const timeout = { timeout: 60000 }
  async function shot(step: string) {
    await page.screenshot({ path: info.outputPath(step + '.png') })
    const state = await deck.evaluate((node) => {
      const view = node.querySelector('canvas')!
      const blocked: string[] = []
      for (const item of node.querySelectorAll('button,a')) {
        const r = item.getBoundingClientRect()
        if (!r.width || !r.height) continue
        if (r.width < 44 || r.height < 44) blocked.push(item.outerHTML)
        // The horizontal target list can scroll. All primary controls must fit.
        if (item.closest('nav')) continue
        for (const x of [r.left + 4, r.right - 4])
          for (const y of [r.top + 4, r.bottom - 4])
            if (!item.contains(document.elementFromPoint(x, y))) blocked.push(item.outerHTML)
      }
      return {
        build: document.documentElement.dataset.build,
        backend: view.dataset.backend,
        viewport: [innerWidth, innerHeight, devicePixelRatio],
        size: [view.width, view.height],
        rect: [view.clientWidth, view.clientHeight],
        state: (node as HTMLElement).innerText,
        blocked,
      }
    })
    await writeFile(info.outputPath(step + '.json'), JSON.stringify(state, null, 2))
    expect(state.rect).toEqual(state.viewport.slice(0, 2))
    expect(state.blocked).toEqual([])
    return state
  }
  await page.goto('/play?mode=sol')
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', timeout)
  if (touch) {
    await press(button('Settings'))
    await press(page.locator('label.palette'))
    await press(page.locator('label.reducedMotion'))
    await press(button('Done'))
  }
  await page.screenshot({ path: info.outputPath('flight.png') })
  if (!touch) await page.route('**/v1.r32f', (route) => route.abort(), { times: 1 })
  await press(page.locator('.flights'))
  await press(button('Observatory'))
  await expect(deck).toHaveAttribute('data-target', 'hole', timeout)
  if (!touch) {
    await expect(deck).toHaveAttribute('data-phase', 'error', timeout)
    await shot('error')
    await press(button('Try again'))
  }
  await expect(deck).toHaveAttribute('data-phase', 'ready', timeout)
  await expect(button('Black hole')).toBeFocused()
  await expect(button('Black hole')).toHaveAttribute('aria-pressed', 'true')
  if (touch) {
    await expect(button('Play motion')).toBeVisible()
    await expect(deck).toHaveAttribute('data-palette', 'colorblind')
  } else await press(button('Pause motion'))
  const first = await shot('opening')
  await expect(deck).toContainText('Remote model')
  await expect(deck).toContainText('Sandbox seed 0')
  const { width, height } = page.viewportSize()!
  const x = width / 2,
    y = height / 2
  const center = () => page.screenshot({ clip: { x: x - 50, y: y - 24, width: 100, height: 48 } })
  const before = await center()
  if (touch) {
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: x + 45, y: y - 20 }],
    })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await cdp.detach()
  } else await page.keyboard.press('ArrowRight')
  await expect.poll(async () => !(await center()).equals(before), { timeout: 20000 }).toBe(true)
  if (touch) await press(button('Zoom in'))
  else await page.keyboard.press('=')
  await expect(deck.locator('.zoom')).toHaveText('1.41×')
  await press(button('Dark sky'))
  await expect(button('Dark sky')).toHaveAttribute('aria-pressed', 'true')
  await shot('alternate')
  await press(button('Reset view'))
  await expect(button('Dark sky')).toHaveAttribute('aria-pressed', 'false')
  await expect(deck.locator('.zoom')).toHaveText('1.00×')
  await press(button('Hide controls'))
  await expect(button('Black hole')).toBeHidden()
  await shot('folded')
  await press(button('Show controls'))
  await press(button('Capture PNG'))
  const link = deck.getByRole('link', { name: 'Download PNG' })
  await expect(link).toBeVisible(timeout)
  await shot('capture')
  const downloading = page.waitForEvent('download')
  await press(link)
  const path = info.outputPath('observation.png')
  await (await downloading).saveAs(path)
  const png = await readFile(path)
  expect(png.subarray(1, 4).toString()).toBe('PNG')
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual(first.size)
  expect(png.length).toBeGreaterThan(20000)
  await press(button('Sun'))
  await expect(deck).toHaveAttribute('data-target', 'sun')
  await expect(button('Sun')).toBeFocused()
  await expect(button('Sun')).toHaveAttribute('aria-pressed', 'true')
  await expect(link).toBeHidden()
  if (info.project.name === 'landscape') {
    // Check label wrapping and tap targets with the real short and long legends.
    for (const name of [
      'Sun',
      'Jupiter',
      'Pulsar',
      'Rogue planet',
      'Eyeball world',
      'Ringed world',
      'Nebula',
    ]) {
      if (name !== 'Sun') await press(button(name))
      await expect(deck.locator('h2')).toHaveText(name)
      await expect(deck).toHaveAttribute('data-phase', 'ready', timeout)
      await expect(button(name)).toBeFocused()
      await shot(name)
    }
  }
  if (touch) await press(button('Close observatory'))
  else await page.keyboard.press('Escape')
  await expect(deck).toHaveCount(0)
  await expect(page.locator('#space')).toBeFocused()
  expect(errors).toEqual([])
})
