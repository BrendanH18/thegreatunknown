import { readFile, writeFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'

test('a closed telescope releases its field after idle and can observe again', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const deck = page.getByRole('dialog', { name: 'Observatory', exact: true })
  const telemetry = page.locator('pre.telemetry')
  async function visit() {
    await button('Flights').click()
    await button('Observatory').click()
    await expect(deck).toHaveAttribute('data-target', 'hole')
    await expect(deck).toHaveAttribute('data-phase', 'ready', { timeout: 60000 })
    const retired = await deck.evaluateHandle((element) => ({
      element,
      buttons: [...element.querySelectorAll('button')],
    }))
    try {
      await button('Close observatory').click()
      expect(
        await retired.evaluate(({ element, buttons }) => ({
          connected: element.isConnected,
          canvas: !!element.querySelector('canvas'),
          actions: buttons.filter((item) => item.onclick).length,
        })),
      ).toEqual({ connected: false, canvas: false, actions: 0 })
    } finally {
      await retired.dispose()
    }
    await expect(page.locator('#space')).toBeFocused()
  }
  async function check(stars: number, flightTrims: number) {
    await page.keyboard.press('Backquote')
    await expect(telemetry).toContainText('stationStars ' + stars)
    await expect(telemetry).toContainText(
      new RegExp('stars   generation [^\\n]*cacheTrims ' + flightTrims + '\\b'),
    )
    await page.keyboard.press('Backquote')
    await expect(telemetry).toBeHidden()
  }
  // Exercise a closed and reopened instrument. The endurance runs use
  // the real clock and collect the heap separately.
  await page.clock.install()
  await page.goto('/play?mode=sol')
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 60000 })
  await button('Fly silent').click()
  await visit()
  await check(8281, 0)
  await page.clock.fastForward(4 * 60_000)
  await visit()
  await page.clock.fastForward(2 * 60_000)
  await check(8281, 1)
  await page.clock.fastForward(4 * 60_000)
  await check(0, 1)
  await visit()
  await check(8281, 1)
  await expect(button('Select target')).toHaveAccessibleDescription('Earth')
  expect(errors).toEqual([])
})

test('pinch frames the telescope, the page still zooms and a stalled lens can recover', async ({
  page,
}, info) => {
  const phone = info.project.use.hasTouch
  const errors: string[] = []
  const aborts: string[] = []
  const steps: unknown[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('requestfailed', (request) => {
    if (request.url().endsWith('/v1.r32f')) aborts.push(request.failure()!.errorText)
  })
  const deck = page.getByRole('dialog', { name: 'Observatory', exact: true })
  const canvas = deck.locator('canvas')
  const zoom = deck.locator('.zoom')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const press = (name: string) => (phone ? button(name).tap() : button(name).click())
  async function open() {
    await press('Flights')
    await press('Observatory')
    await expect(deck).toHaveAttribute('data-target', 'hole')
  }
  async function record(stage: string) {
    steps.push({
      stage,
      ...(await canvas.evaluate((node) => ({
        build: document.documentElement.dataset.build,
        backend: node.dataset.backend,
        viewport: [innerWidth, innerHeight, devicePixelRatio],
        scale: visualViewport!.scale,
        zoom: document.querySelector('.observatory .zoom')?.textContent,
        caption: document.querySelector('.observatory .caption')?.textContent,
      }))),
    })
    await page.screenshot({ path: info.outputPath(stage + '.png') })
  }

  await page.goto('/play?mode=sol')
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 60000 })
  await press('Fly silent')
  if (phone) {
    await page.route('**/lens.bin', (route) => route.fulfill({ status: 503 }))
    await open()
  } else {
    // The first two requests never get headers. Dismiss one and let one expire.
    await page.route('**/v1.r32f', () => {}, { times: 2 })
    await Promise.all([page.waitForRequest('**/v1.r32f'), open()])
    await press('Close observatory')
    await expect(page.locator('#space')).toBeFocused({ timeout: 3000 })
    await expect.poll(() => aborts.length, { timeout: 5000 }).toBe(1)
    await Promise.all([page.waitForRequest('**/v1.r32f'), open()])
    await expect(deck).toHaveAttribute('data-phase', 'error', { timeout: 25000 })
    await expect(deck.getByRole('status')).toContainText('Black hole optics unavailable')
    await expect.poll(() => aborts.length).toBe(2)
    await record('timeout')
    await button('Try again').focus()
    await page.keyboard.press('Enter')
  }
  await expect(deck).toHaveAttribute('data-phase', 'ready', { timeout: 60000 })
  await expect(button('Black hole')).toBeFocused()
  await expect(deck).toContainText(phone ? 'approximate colours' : 'enhanced colour')
  await expect(zoom).toHaveText('1.00×')
  const cdp = await page.context().newCDPSession(page)
  const { width, height } = page.viewportSize()!
  const x = width / 2
  const y = height / 2
  const scale = () => page.evaluate(() => visualViewport!.scale)
  const pinch = (x: number, y: number, scaleFactor: number) =>
    cdp.send('Input.synthesizePinchGesture', {
      x,
      y,
      scaleFactor,
      gestureSourceType: 'mouse',
    })
  await record('ready')
  const centre = () => page.screenshot({ clip: { x: x - 70, y: y - 40, width: 140, height: 80 } })
  const before = await centre()
  if (phone) {
    // Specify the actual finger separation, independent of Chromium's gesture slop.
    const points = (half: number) => [
      { x: x - half, y, id: 1 },
      { x: x + half, y, id: 2 },
    ]
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(50) })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(90) })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  } else await pinch(x, y, 1.8)
  await expect.poll(async () => Number.parseFloat(await zoom.innerText())).toBeCloseTo(1.8, 1)
  expect(await scale()).toBe(1)
  await expect.poll(async () => (await centre()).equals(before)).toBe(false)
  await record('pinch')
  if (!phone) {
    await page.keyboard.press('0')
    // Exercise the WebKit event shape separately from Chromium's native pinch.
    const handled = await canvas.evaluate((node) => {
      function gesture(type: string, scale: number) {
        const event = Object.assign(new Event(type, { cancelable: true }), { scale })
        return !node.dispatchEvent(event)
      }
      return [
        gesture('gesturestart', 1),
        gesture('gesturechange', 1.2),
        gesture('gesturechange', 1.6),
        gesture('gestureend', 1.6),
      ]
    })
    expect(handled).toEqual([true, true, true, true])
    await expect(zoom).toHaveText('1.60×')
    await page.keyboard.press('0')
    await page.mouse.move(x, y)
    await page.mouse.wheel(0, -150)
    await expect(zoom).toHaveText('1.41×')
    await page.keyboard.down('Control')
    await page.mouse.wheel(0, -40)
    await page.keyboard.up('Control')
    await expect(zoom).toHaveText('2.11×')
    expect(await scale()).toBe(1)
    await page.keyboard.press('0')
    await page.keyboard.press('=')
    await expect(zoom).toHaveText('1.41×')
    await button('Black hole').dispatchEvent('keydown', {
      key: 'H',
      code: 'KeyH',
      modifierCapsLock: true,
    })
    await expect(button('Show controls')).toBeFocused()
    await page.keyboard.press('h')
    await expect(button('Hide controls')).toBeFocused()
    const unhandled = await deck.evaluate((node) =>
      [
        { key: '+', ctrlKey: true },
        { key: '0', metaKey: true },
        { key: 'H', ctrlKey: true },
      ].every((init) =>
        node.dispatchEvent(new KeyboardEvent('keydown', { ...init, cancelable: true })),
      ),
    )
    expect(unhandled).toBe(true)
    await expect(zoom).toHaveText('1.41×')
  }
  await press('Capture PNG')
  const link = deck.getByRole('link', { name: 'Download PNG' })
  await expect(link).toBeVisible()
  const [download] = await Promise.all([page.waitForEvent('download'), link.click()])
  const path = info.outputPath('capture.png')
  await download.saveAs(path)
  const png = await readFile(path)
  expect(png.subarray(1, 4).toString()).toBe('PNG')
  expect(png.length).toBeGreaterThan(20000)
  await press('Dismiss capture')
  if (!phone) {
    const rect = (await button('Close observatory').boundingBox())!
    await pinch(rect.x + rect.width / 2, rect.y + rect.height / 2, 1.5)
    await expect.poll(scale).toBeGreaterThan(1)
    await expect(zoom).toHaveText('1.41×')
    steps.push({ stage: 'outside', scale: await scale() })
    await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 1 })
  }
  await cdp.detach()
  if (phone) await press('Close observatory')
  else await page.keyboard.press('Escape')
  await expect(page.locator('#space')).toBeFocused()
  await expect(page.locator('.factor')).toHaveText('1×')
  await writeFile(
    info.outputPath('journey.json'),
    JSON.stringify({ steps, aborts, errors }, null, 2),
  )
  expect(errors).toEqual([])
})
