import { expect, test } from '@playwright/test'
import { button, flight, listen, signal, states, touchTarget } from '../m6-sound/listen'

test.beforeEach(async ({ page }) => listen(page))

test('Settings and the speaker share one explicit sound choice, including after interruption', async ({
  page,
}, info) => {
  const sound = await flight(page)
  const settings = page.getByRole('dialog', { name: 'Settings' })
  const volume = settings.getByRole('slider', { name: 'Volume' })
  const enable = settings.getByRole('button', { name: 'Enable sound' })
  const mute = settings.getByRole('button', { name: 'Mute sound' })
  const resume = settings.getByRole('button', { name: 'Resume sound' })
  await button(page, 'Settings').tap()
  await volume.press('ArrowLeft')
  await expect(settings).toHaveCSS('transform', 'none')
  await touchTarget(enable)
  await enable.evaluate((b: HTMLButtonElement) => b.click())
  const { x, y, width, height } = (await enable.boundingBox())!
  await page.mouse.move(x + width / 2, y + height / 2)
  await page.mouse.down()
  await page.mouse.move(x - 20, y)
  await page.mouse.move(x + width / 2, y + height / 2)
  await page.mouse.up()
  expect(await states(page)).toEqual([])
  await page.screenshot({ path: info.outputPath('sound-preferences.png') })
  await enable.press('Enter')
  await expect(mute).toBeFocused()
  await expect(page.locator('.flight-sound')).toHaveAttribute('data-phase', 'enabled')
  await button(page, 'Done').tap()
  await signal(page, 'enabled in Settings', true)
  await page.evaluate(() => window.devices[0]!.suspend())
  await expect(sound).toHaveAttribute('data-phase', 'interrupted')
  await button(page, 'Settings').tap()
  await resume.tap()
  await expect(mute).toBeVisible()
  expect(await states(page)).toEqual(['running'])
  await mute.tap()
  await expect.poll(() => states(page)).toEqual(['closed'])
  await volume.press('Home')
  await expect(enable).toBeHidden()
  await expect(settings).toContainText('Raise the volume')
  await button(page, 'Done').tap()
  const speaker = button(page, 'Volume is zero in Settings · Sound options')
  await touchTarget(speaker)
  await speaker.tap()
  await expect(sound.getByRole('status')).toHaveText('Volume is zero in Settings')
  await button(page, 'Settings').tap()
  await volume.press('End')
  await expect(enable).toBeVisible()
  expect(await states(page)).toEqual(['closed'])
  await enable.tap()
  await expect(mute).toBeVisible()
  await button(page, 'Done').tap()
  await expect(sound).toHaveAttribute('data-phase', 'enabled')
  await button(page, 'Mute').tap()
  await expect.poll(() => states(page)).toEqual(['closed', 'closed'])
})

test('a mouse can hold Thrust through touch consent, interruption, resume and mute', async ({
  page,
}, info) => {
  const sound = await flight(page)
  const thrust = page.getByRole('button', { name: /^Thrust/ })
  const gauge = page.locator('.thrust')
  await button(page, 'Controls').tap()
  await thrust.hover()
  await page.mouse.down()
  await expect(gauge).toHaveText('100%')
  await button(page, 'Enable sound').tap()
  await expect(sound).toHaveAttribute('data-phase', 'enabled')
  await expect(thrust).toHaveClass(/held/)
  await expect(gauge).toHaveText('100%')
  await page.screenshot({ path: info.outputPath('held.png') })
  await page.evaluate(() => window.devices[0]!.suspend())
  await expect(sound).toHaveAttribute('data-phase', 'interrupted')
  await button(page, 'Resume sound').tap()
  await expect(sound).toHaveAttribute('data-phase', 'enabled')
  await button(page, 'Mute').tap()
  await expect.poll(() => states(page)).toEqual(['closed'])
  await expect(thrust).toHaveClass(/held/)
  await expect(gauge).toHaveText('100%')
  await page.mouse.up()
  await expect(gauge).toHaveText('0%')
})

test('leave and return, lost capture and scripted presses cannot grant sound', async ({ page }) => {
  const sound = await flight(page)
  const enable = button(page, 'Enable sound')
  await enable.evaluate((node: HTMLButtonElement) => {
    for (const type of ['pointerdown', 'pointerup', 'click']) {
      node.dispatchEvent(new PointerEvent(type, { pointerType: 'touch', bubbles: true }))
    }
    node.click()
  })
  const box = (await enable.boundingBox())!
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x, y + box.height)
  await page.mouse.move(x, y)
  await page.mouse.up()
  await expect(sound).toHaveAttribute('data-phase', 'fresh')
  await enable.evaluate((node) => {
    node.addEventListener(
      'gotpointercapture',
      (event) => node.releasePointerCapture((event as PointerEvent).pointerId),
      { once: true },
    )
  })
  await page.mouse.down()
  await page.mouse.move(x + 1, y)
  await page.mouse.move(x, y)
  await page.mouse.up()
  await expect(sound).toHaveAttribute('data-phase', 'fresh')
  expect(await states(page)).toEqual([])
  await enable.tap()
  await expect(sound).toHaveAttribute('data-phase', 'enabled')
  expect(await states(page)).toEqual(['running'])
  // A repeat on the new speaker must never grant consent.
  await button(page, 'Mute').dblclick()
  await expect.poll(() => states(page)).toEqual(['closed'])
  await expect(sound).toHaveAttribute('data-phase', 'silent')
  if (!(await enable.isVisible()))
    await sound.getByRole('button', { name: /Sound options/ }).press('Enter')
  await enable.press('Space')
  await expect(sound).toHaveAttribute('data-phase', 'enabled')
  await button(page, 'Mute').press('Enter')
  await expect.poll(() => states(page)).toEqual(['closed', 'closed'])
})

test('touch keeps a real Space burn and cancellation retires pending permission', async ({
  page,
}) => {
  const sound = await flight(page)
  const gauge = page.locator('.thrust')
  await page.keyboard.down('Space')
  await expect(gauge).toHaveText('100%')
  await button(page, 'Fly silent').tap()
  await expect(sound).toHaveAttribute('data-phase', 'silent')
  await expect(page.locator('#space')).toBeFocused()
  expect(await states(page)).toEqual([])
  await page.evaluate(() => {
    window.holdResume = true
  })
  await sound.getByRole('button', { name: /Sound options/ }).tap()
  await button(page, 'Enable sound').tap()
  await page.waitForFunction(() => !!window.finishResume)
  await sound.getByRole('button', { name: 'Cancel' }).tap()
  await page.evaluate(() => {
    window.holdResume = false
    window.finishResume!()
  })
  await expect.poll(() => states(page)).toEqual(['closed'])
  await expect(sound).toHaveAttribute('data-phase', 'silent')
  await expect(gauge).toHaveText('100%')
  await expect(page.locator('.mass')).not.toHaveText('18000 kg')
  await page.keyboard.up('Space')
  await expect(gauge).toHaveText('0%')
})

test('a held pad must centre after reconnect and never releases a physical key', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const pad = {
      connected: true,
      id: 'standard fixture',
      index: 0,
      mapping: 'standard',
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false })),
    }
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad] })
  })
  const trigger = (value: number) =>
    page.evaluate((v) => {
      Object.assign(navigator.getGamepads()[0]!.buttons[7]!, { value: v, pressed: v > 0.5 })
    }, value)
  const connect = (connected: boolean) =>
    page.evaluate((connected) => {
      const gamepad = navigator.getGamepads()[0]!
      Object.assign(gamepad, { connected })
      const type = connected ? 'gamepadconnected' : 'gamepaddisconnected'
      window.dispatchEvent(Object.assign(new Event(type), { gamepad }))
    }, connected)
  await flight(page)
  const stats = page.locator('pre.telemetry')
  const gauge = page.locator('.thrust')
  await page.keyboard.press('Backquote')
  await expect(stats).toContainText('padStatus ready')
  await trigger(1)
  await expect(gauge).toHaveText('100%')
  await page.keyboard.down('Space')
  await connect(false)
  await expect(stats).toContainText('padStatus no pad')
  await expect(gauge).toHaveText('100%')
  await connect(true)
  await expect(stats).toContainText('0 release/centre button 7')
  await page.keyboard.up('Space')
  await expect(gauge).toHaveText('0%')
  await trigger(0)
  await expect(stats).toContainText('padStatus ready')
  await trigger(1)
  await expect(gauge).toHaveText('100%')
  await connect(false)
  await expect(gauge).toHaveText('0%')
  expect(await states(page)).toEqual([])
})

test('a second touch can drag away and tap again without losing the first burn', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'Multiple simultaneous contacts require Chromium CDP')
  const sound = await flight(page)
  await button(page, 'Controls').tap()
  const thrust = page.getByRole('button', { name: /^Thrust/ })
  const gauge = page.locator('.thrust')
  const a = (await thrust.boundingBox())!
  const b = (await button(page, 'Enable sound').boundingBox())!
  const first = { id: 1, x: a.x + a.width / 2, y: a.y + a.height / 2 }
  const second = { id: 2, x: b.x + b.width / 2, y: b.y + b.height / 2 }
  const cdp = await page.context().newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', ...touchPoints: (typeof first)[]) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
  await touch('touchStart', first)
  await expect(gauge).toHaveText('100%')
  await touch('touchStart', first, second)
  await touch('touchMove', first, { ...second, x: 20 })
  await touch('touchMove', first, second)
  await touch('touchEnd', second)
  await expect(sound).toHaveAttribute('data-phase', 'fresh')
  expect(await states(page)).toEqual([])
  await touch('touchStart', first, second)
  await touch('touchEnd', second)
  await expect(sound).toHaveAttribute('data-phase', 'enabled')
  expect(await states(page)).toEqual(['running'])
  await expect(thrust).toHaveClass(/held/)
  await expect(gauge).toHaveText('100%')
  await touch('touchEnd', first)
  await expect(gauge).toHaveText('0%')
  await cdp.detach()
})

test('restarting a flight after an interrupted Earth download never grants sound consent', async ({
  page,
}) => {
  const earth = '**/worlds/earth/**'
  await page.route(earth, (route) => route.abort())
  await expect(flight(page, '')).rejects.toThrow('Earth textures unavailable')
  await expect(page.getByRole('status')).toContainText('Earth imagery could not load')
  expect(await states(page)).toEqual([])

  await page.unroute(earth)
  await button(page, 'Restart flight').tap()
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 60000 })
  await expect(page.getByRole('group', { name: 'Flight sound' })).toHaveAttribute(
    'data-phase',
    'fresh',
  )
  expect(await states(page)).toEqual([])
  await button(page, 'Enable sound').tap()
  await signal(page, 'after a deliberate tap on the recovered flight', true)
})
