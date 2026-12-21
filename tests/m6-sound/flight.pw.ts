import { expect, test } from '@playwright/test'
import { button, flight, listen, signal, states, touchTarget } from './listen'

test.beforeEach(async ({ page }) => listen(page))

test('the ordinary deck stays silent until asked and reports only committed survey rewards', async ({
  page,
}, info) => {
  const sound = await flight(page)
  const enable = button(page, 'Enable sound')
  const scan = page.locator('.scan span')
  const log = page.locator('.objective')
  const stats = page.locator('pre.telemetry')
  const cue = (name: string) => expect(stats).toContainText('last ' + name)
  await touchTarget(enable)
  await touchTarget(button(page, 'Fly silent'))
  await touchTarget(page.locator('.scan'))
  expect(await page.locator('#space').evaluate((canvas) => canvas.clientHeight)).toBe(844)
  await page.screenshot({ path: info.outputPath('fresh.png') })
  await enable.evaluate((b: HTMLButtonElement) => b.click())
  await button(page, 'Fly silent').tap()
  await page.keyboard.press('v')
  await expect(page.locator('.tgu')).toHaveClass(/cockpit/)
  await page.keyboard.press('Escape')
  await expect(page.locator('.factor')).toHaveText('Paused')
  await page.keyboard.press('Escape')
  await expect(sound).toHaveAttribute('data-phase', 'silent')
  expect(await states(page)).toEqual([])
  await sound.getByRole('button', { name: /Sound options/ }).tap()
  await enable.tap()
  await expect(sound).toHaveAttribute('data-phase', 'enabled')
  await signal(page, 'orbit', true)
  await page.keyboard.press('Backquote')
  await page.keyboard.press('c')
  await expect(log).toContainText('Finish scanning Earth first')
  await cue('invalid')
  await page.keyboard.press('f')
  await expect(scan).toContainText('Cancel')
  await cue('scan')
  await page.keyboard.press('f')
  await expect(log).toHaveText('Scan cancelled')
  await expect(stats).toContainText('discoveries 0')
  await expect(scan).toHaveText('Scan')
  await page.keyboard.press('f')
  await expect(stats).toContainText('scene scan')
  await expect(scan).toHaveText('Collect', { timeout: 30000 })
  await expect(log).toHaveText(/^Earth · \d+ K · \+\d+ data$/)
  await expect(stats).toContainText('discoveries 1')
  await cue('discovery')
  await page.locator('.scan').tap()
  await expect(log).toContainText('Earth orbital dust · +2 resources')
  await expect(scan).toHaveText('Inspect')
  await cue('confirm')
  await page.keyboard.press('c')
  await expect(log).toHaveText('Earth already sampled')
  await cue('invalid')
  await page.keyboard.down('Space')
  await expect(stats).toContainText(/audio .*throttle 1\b/)
  await cue('ignition')
  await expect(page.locator('.mass')).not.toHaveText('18000 kg')
  await signal(page, 'paid cockpit thrust', true)
  await page.keyboard.up('Space')
  await page.keyboard.press('Backquote')
  await page.keyboard.press('Escape')
  await expect(sound.getByRole('status')).toHaveText('Flight paused')
  await signal(page, 'pause', false)
  await page.screenshot({ path: info.outputPath('paused.png') })
  await page.keyboard.press('Escape')
  await page.keyboard.press(',')
  const volume = page.locator('input[name=volume]')
  await volume.press('Home')
  await expect(page.locator('.flight-sound')).toHaveAttribute('data-phase', 'muted')
  await expect.poll(() => states(page)).toEqual(['closed'])
  await volume.press('End')
  await expect(page.locator('.flight-sound')).toHaveAttribute('data-phase', 'silent')
  await page.keyboard.press('Escape')
  await sound.getByRole('button', { name: /Sound options/ }).press('Enter')
  await expect(enable).toBeFocused()
  expect(await states(page)).toEqual(['closed'])
  await enable.press('Enter')
  await expect(sound).toHaveAttribute('data-phase', 'enabled')
  await signal(page, 'explicit restart', true)
  await button(page, 'Mute').tap()
  await expect.poll(() => states(page)).toEqual(['closed', 'closed'])
})

test('cancelled startup and real tab loss both need another deliberate gesture', async ({
  page,
  context,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'Chromium CDP disables Playwright focus emulation')
  const sound = await flight(page, '?sound=choice')
  await page.evaluate(() => {
    window.holdResume = true
  })
  await button(page, 'Enable sound').tap()
  await page.waitForFunction(() => !!window.finishResume)
  await sound.getByRole('button', { name: 'Cancel' }).tap()
  await page.evaluate(() => {
    window.holdResume = false
    window.finishResume!()
  })
  await expect.poll(() => states(page)).toEqual(['closed'])
  expect(await page.evaluate(() => !!window.meter)).toBe(false)
  await sound.getByRole('button', { name: /Sound options/ }).tap()
  await button(page, 'Enable sound').tap()
  await signal(page, 'after cancellation', true)
  const protocol = await context.newCDPSession(page)
  await protocol.send('Emulation.setFocusEmulationEnabled', { enabled: false })
  const other = await context.newPage()
  await other.bringToFront()
  // The automation session forces visibility. Check the real focus loss
  // here and test the document visibility path independently.
  await page.waitForFunction(
    () => !document.hasFocus() && window.devices.at(-1)?.state === 'closed',
    null,
    { polling: 100, timeout: 10000 },
  )
  await other.close()
  await page.bringToFront()
  await expect(sound).toHaveAttribute('data-phase', 'interrupted')
  await page.keyboard.press('v')
  await expect(page.locator('.tgu')).toHaveClass(/cockpit/)
  expect(await states(page)).toEqual(['closed', 'closed'])
  await button(page, 'Resume sound').tap()
  await signal(page, 'fresh resume', true)
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    Reflect.deleteProperty(document, 'hidden')
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect(sound).toHaveAttribute('data-phase', 'interrupted')
  await expect.poll(() => states(page)).toEqual(['closed', 'closed', 'closed'])
})

test('a paused swipe starting below the sound row returns to the credits', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'Uses native Chromium touch drags')
  await page.setViewportSize({ width: 320, height: 480 })
  await flight(page)
  await page.keyboard.press('Escape')
  await page.locator('.controls').tap()
  await page.locator('#credits summary').tap()
  const hud = page.locator('#hud')
  // A fling can stop on the sound status or in the following header gap.
  // Reproduce both start positions irrespective of compositor timing.
  const protocol = await page.context().newCDPSession(page)
  for (const top of [76, 96]) {
    await hud.evaluate((el, value) => {
      el.scrollTop = value
    }, top)
    await expect(hud).toHaveJSProperty('scrollTop', top)
    for (let i = 0; i <= 4; i++) {
      await protocol.send('Input.dispatchTouchEvent', {
        type: i ? 'touchMove' : 'touchStart',
        touchPoints: [{ x: 40, y: 39 + 40 * i }],
      })
    }
    await protocol.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect(hud).toHaveJSProperty('scrollTop', 0)
    await expect(page.locator('#credits')).toHaveJSProperty('open', true)
  }
  await protocol.detach()
  expect(await states(page)).toEqual([])
})
