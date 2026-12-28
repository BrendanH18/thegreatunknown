import { expect, test } from '@playwright/test'

test('a neutral standard pad selects holds once per press and keeps flight axes independent', async ({
  page,
}) => {
  await page.goto('http://127.0.0.1:5173/tools/target-view/')
  await expect(page.locator('#space')).toBeFocused()
  const result = await page.evaluate(() => {
    const buttons = Array.from({ length: 17 }, () => ({ value: 0, pressed: false }))
    const pad = {
      index: 0,
      id: 'test',
      connected: true,
      mapping: 'standard',
      axes: [0, 0, 0, 0],
      buttons,
    }
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad] })
    const { actions, read } = window.targetView
    function press(index: number, pressed: boolean) {
      buttons[index] = { pressed, value: Number(pressed) }
      return read()
    }
    // A button held on connection is unsafe until the first neutral sample.
    press(6, true)
    press(6, false)
    for (const index of [6, 15, 14, 11, 10]) {
      press(index, true)
      read()
      press(index, false)
    }
    press(7, true)
    press(4, true)
    press(12, true)
    const axes = press(6, true)
    return { actions, axes }
  })
  expect(result.actions).toEqual(
    ['damp', 'prograde', 'retrograde', 'target', 'manual', 'damp'].map((hold) => ({
      type: 'hold',
      hold,
    })),
  )
  expect(result.axes).toMatchObject({ roll: 1, surge: 1, throttle: 1 })
})

test('flight requires fresh input after handover and focus interruptions', async ({
  page,
}, info) => {
  // Shared software graphics exhausted 90 s at the final capture. Keep
  // the recovered pad state live through the screenshot at half render scale.
  test.setTimeout(150_000)
  await page.setViewportSize({ width: 640, height: 440 })
  await page.addInitScript(() => {
    localStorage.setItem('thegreatunknown.settings.v1', JSON.stringify({ scale: 0.5 }))
    const pads = [0, 1].map((index) => ({
      index,
      connected: true,
      id: 'test ' + index,
      mapping: 'standard',
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false })),
    }))
    Object.defineProperty(navigator, 'getGamepads', { value: () => pads })
  })
  await page.goto('/play?mode=sol')
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 30000 })
  const thrust = page.locator('.thrust')
  const stats = page.locator('.telemetry')
  const trigger = (index: number, value: number) =>
    page.evaluate(
      ([index, value]: [number, number]) => {
        Object.assign(navigator.getGamepads()[index]!.buttons[7]!, { value, pressed: value > 0.5 })
      },
      [index, value] as [number, number],
    )
  await page.keyboard.press('Backquote')
  await expect(stats).toContainText('padStatus ready')
  await trigger(1, 1)
  await expect(thrust).toHaveText('100%')
  await expect(stats).toContainText('padIndex 1')
  await trigger(0, 1)
  await expect(stats).toContainText('0 release/centre button 7')
  await trigger(1, 0)
  await expect(thrust).toHaveText('0%')
  await trigger(0, 0)
  await expect(stats).toContainText('padBlocked none')
  await trigger(0, 1)
  await expect(thrust).toHaveText('100%')
  await page.evaluate(() => {
    const gamepad = navigator.getGamepads()[0]
    for (const type of ['gamepaddisconnected', 'gamepadconnected'])
      window.dispatchEvent(Object.assign(new Event(type), { gamepad }))
  })
  await expect(thrust).toHaveText('0%')
  await expect(stats).toContainText('0 release/centre button 7')
  await trigger(0, 0)
  await expect(stats).toContainText('padBlocked none')

  for (const interruption of ['modal', 'Meta', 'blur', 'restore']) {
    await page.keyboard.down('Space')
    await trigger(1, 1)
    await expect(thrust).toHaveText('100%')
    await expect(stats).toContainText('padIndex 1')
    if (interruption === 'modal') {
      await page.keyboard.press('Comma')
      await expect(page.getByRole('dialog')).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(page.getByRole('dialog')).toHaveCount(0)
      await page.locator('#space').focus()
    } else if (interruption === 'Meta') {
      await page.keyboard.press('Meta')
    } else {
      await page.evaluate((blur) => {
        if (blur) {
          window.dispatchEvent(new Event('blur'))
          window.dispatchEvent(new Event('focus'))
        } else {
          window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }))
          window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))
        }
      }, interruption === 'blur')
    }
    // No Space release has reached the game. Auto-repeat must not start a burn.
    await page.keyboard.down('Space')
    await expect(stats).toContainText('1 release/centre button 7')
    await expect(thrust).toHaveText('0%')
    await page.keyboard.up('Space')
    await trigger(1, 0)
    await expect(stats).toContainText('padBlocked none')
  }
  await page.keyboard.down('Space')
  await expect(thrust).toHaveText('100%')
  await page.keyboard.up('Space')
  await expect(thrust).toHaveText('0%')
  await page.screenshot({ path: info.outputPath('recovered.png') })
})
