import { expect, test, type Page } from '@playwright/test'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

async function start(page: Page) {
  test.setTimeout(120_000)
  const errors: string[] = []
  const downloads: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('download', (file) => downloads.push(file.suggestedFilename()))
  await page.goto('/play?mode=sol')
  await expect(page.locator('#space')).toBeFocused({ timeout: 60_000 })
  return () => {
    expect(errors).toEqual([])
    expect(downloads).toEqual([])
  }
}

test('a running flight returns from either camera without uncovering the pause tray', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.addInitScript(() => {
    localStorage.setItem(
      'thegreatunknown.settings.v1',
      JSON.stringify({ preset: 'low', scale: 0.5 }),
    )
  })
  const check = await start(page)
  await button(page, 'Fly silent').click()
  const view = page.locator('.cycleView')
  const initial = await view.boundingBox()
  await page.keyboard.press('v')
  await expect(view.locator('span')).toHaveText('cockpit')
  expect(await view.boundingBox()).toEqual(initial)
  await page.keyboard.press('v')
  await expect(view.locator('span')).toHaveText('chase')

  await page.keyboard.press('b')
  await expect(button(page, 'Capture')).toBeFocused()
  await button(page, 'Close').click()
  await expect(page.locator('#space')).toBeFocused()
  await expect(page.locator('.factor')).toHaveText('1×')
  await page.keyboard.press('p')
  await expect(page.locator('.state small').last()).toHaveText('prograde')
  await page.keyboard.press(']')
  await expect(page.locator('.factor')).toHaveText('2×')
  await expect(page.locator('.state small').last()).toHaveText('manual')
  await expect(page.locator('.mission')).toContainText('Attitude hold released')
  await page.keyboard.press('[')
  await expect(page.locator('.factor')).toHaveText('1×')

  for (const name of ['Photograph', 'Observatory']) {
    await button(page, 'Flights').click()
    await button(page, name).click()
    const exit = button(page, name === 'Photograph' ? 'Close' : 'Close observatory')
    await expect(exit).toBeVisible({ timeout: 30_000 })
    await expect(page.locator('.factor')).toHaveText('Paused')
    // Inspect the return before a later frame can correct the layout.
    // Focus and the credits strip must agree with the restored time warp.
    const state = await exit.evaluate((button: HTMLButtonElement) => {
      button.click()
      return {
        flight: document.activeElement === document.querySelector('#space'),
        rate: document.querySelector('.factor')?.textContent,
        credits: document.querySelector('#credits')?.getBoundingClientRect().height,
      }
    })
    expect(state).toEqual({ flight: true, rate: '1×', credits: 0 })
  }
  check()
})

test('a paused flight lends its real frame to the camera and gets the same view back', async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 560 })
  const check = await start(page)
  const settings = () => page.evaluate(() => localStorage.getItem('thegreatunknown.settings.v1'))
  const saved = await settings()
  const hud = page.locator('.factor')
  const stats = page.locator('pre.telemetry')
  await page.keyboard.press('Backquote')
  await button(page, 'Pause').click()
  await expect(hud).toHaveText('Paused')
  // Both visits must use the same catalogue for the restored-frame check.
  await expect(stats).toContainText(/skyDistantStars [1-9]/, { timeout: 15_000 })
  async function open() {
    await button(page, 'Flights').click()
    await button(page, 'Photograph').click()
    await expect(button(page, 'Capture')).toBeFocused()
    await expect(hud).toBeHidden()
    await expect(stats).toBeHidden()
    await expect(page.getByRole('group', { name: /Exterior camera/ })).toBeVisible()
  }
  await open()
  const field = page.getByRole('slider', { name: 'Field of view' })
  const exposure = page.getByRole('slider', { name: 'Exposure' })
  const frame = page.locator('#space')
  await expect(stats).toContainText(/earth\s+status ready\s+detail 1\s/, { timeout: 30_000 })
  await expect(stats).toContainText('craftFinish baked', { timeout: 30_000 })
  // Compare only the scene. The control panels sit outside this crop.
  const pixels = () => page.screenshot({ clip: { x: 160, y: 165, width: 440, height: 237 } })
  const original = await pixels()
  async function changed(before: Buffer) {
    await expect.poll(async () => !(await pixels()).equals(before)).toBe(true)
    const after = await pixels()
    expect(after.equals(before)).toBe(false)
    return after
  }
  await page.keyboard.press('ArrowRight')
  const turned = await changed(original)
  await page.keyboard.press('=')
  await expect(field).toHaveValue('48')
  const zoomed = await changed(turned)
  await exposure.press('End')
  await expect(exposure).toHaveAttribute('aria-valuetext', '+2.0 EV')
  const bright = await changed(zoomed)
  await button(page, 'Hide ship').click()
  const landscape = await changed(bright)
  await page.keyboard.press('h')
  await expect(button(page, 'Show controls')).toBeVisible()
  await expect.poll(() => frame.boundingBox()).toEqual({ x: 0, y: 0, width: 760, height: 560 })
  await page.keyboard.press('h')
  await button(page, 'Capture').click()
  await expect(button(page, 'Download PNG')).toBeEnabled({ timeout: 30_000 })
  await expect(page.getByRole('slider')).toHaveCount(0)
  await button(page, 'Retake').click()
  await expect(button(page, 'Capture')).toBeFocused()
  await expect(button(page, 'Download PNG')).toBeDisabled()
  await expect.poll(async () => (await pixels()).equals(landscape)).toBe(true)
  await button(page, 'Reset view').click()
  await expect(field).toHaveValue('51')
  await expect(exposure).toHaveValue('0')
  await expect.poll(async () => (await pixels()).equals(original)).toBe(true)
  await button(page, 'Hide ship').click()
  await exposure.press('Home')
  await field.press('Home')
  await expect(exposure).toHaveAttribute('aria-valuetext', '-2.0 EV')
  await expect(field).toHaveValue('12')
  await page.keyboard.press('v')
  await page.keyboard.press('w')
  await page.keyboard.press('Escape')
  await expect(frame).toBeFocused()
  await expect(hud).toBeVisible()
  await expect(hud).toHaveText('Paused')
  await expect(stats).toBeVisible()
  await expect(stats).toContainText(/photograph .*visible false/)
  await expect(stats).not.toContainText('vehicle hidden')
  await expect(button(page, 'Change view · chase')).toBeVisible()
  expect(await frame.evaluate((el) => el.style.transform)).toBe('')
  expect(await settings()).toBe(saved)
  await open()
  await expect(button(page, 'Hide ship')).toBeVisible()
  await expect.poll(async () => (await pixels()).equals(original)).toBe(true)
  await button(page, 'Close').click()
  await button(page, 'Resume').click()
  await expect(hud).toHaveText('1×')
  check()
})

test.describe('touch camera', () => {
  test.use({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } })

  test('holds late stars through a cockpit shot, invalidates on rotation and resumes with the new sky', async ({
    page,
    browserName,
  }) => {
    let release!: () => void
    let requested = false
    const catalogue = new Promise<void>((resolve) => {
      release = resolve
    })
    await page.route('**/catalogue/bright-*.bin', async (route) => {
      requested = true
      await catalogue
      await route.continue()
    })
    const check = await start(page)
    const stats = page.locator('pre.telemetry')
    const tap = (name: string) => button(page, name).tap()
    try {
      await expect.poll(() => requested).toBe(true)
      await tap('Change view · chase')
      await page.keyboard.press('Backquote')
      await tap('Flights')
      await tap('Photograph')
      await expect(page.getByRole('group', { name: /Cockpit camera/ })).toBeVisible()
    } finally {
      release()
    }
    // The verified table has arrived. No new points may enter the view
    // while it is being composed, including on the direct shutter draw.
    await expect(stats).toContainText(/distantBytes [1-9]/, { timeout: 10_000 })
    await expect(stats).toContainText('skyDistantStars 0')
    const field = page.getByRole('slider', { name: 'Field of view' })
    if (browserName === 'chromium') {
      const cdp = await page.context().newCDPSession(page)
      const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', ...xs: number[]) =>
        cdp.send('Input.dispatchTouchEvent', {
          type,
          touchPoints: xs.map((x, id) => ({ x, y: 400, id })),
        })
      await touch('touchStart', 175)
      await touch('touchMove', 215)
      await touch('touchEnd')
      await touch('touchStart', 135, 255)
      await touch('touchMove', 95, 295)
      await touch('touchEnd')
      expect(Number(await field.inputValue())).toBeLessThan(51)
    }
    await tap('Hide cockpit')
    const fov = await field.inputValue()
    await tap('Capture')
    await expect(button(page, 'Download PNG')).toBeEnabled({ timeout: 30_000 })
    await expect(stats).toContainText(/photograph .*completed 1/)
    await expect(stats).toContainText('skyDistantStars 0')
    await page.setViewportSize({ width: 568, height: 320 })
    await expect(page.getByRole('dialog').getByRole('status')).toContainText('568 × 320 px')
    await expect(button(page, 'Download PNG')).toBeDisabled()
    await expect(field).toHaveValue(fov)
    await tap('Show cockpit')
    // A cutout and the landscape controls both reduce the width of the
    // header. Headless browsers report zero safe-area insets by default.
    await page.setViewportSize({ width: 844, height: 390 })
    await page.getByRole('dialog').evaluate((panel) => {
      panel.style.padding = '0 44px 21px'
    })
    await expect(page.getByRole('dialog').getByRole('status')).toContainText('844 × 390 px')
    await tap('Hide controls')
    await tap('Show controls')
    await tap('Close')
    await expect(page.locator('#space')).toBeFocused()
    await expect(stats).toContainText(/skyDistantStars [1-9]/)
    await page.keyboard.press('Backquote')
    await expect(button(page, 'Change view · cockpit')).toBeVisible()
    await expect(page.locator('.factor')).toHaveText('1×')
    check()
  })
})
