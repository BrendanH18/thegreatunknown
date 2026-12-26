import { expect, test, type Page } from '@playwright/test'

async function draws(page: Page) {
  const text = await page.locator('pre.telemetry').textContent()
  return Number(text?.match(/draws (\d+)/)?.[1])
}

async function ticks(page: Page) {
  const text = await page.locator('pre.telemetry').textContent()
  return Number(text?.match(/^ticks\s+ticks (\d+)/m)?.[1])
}

test('a planner regains focus, aborts and recovers after renderer loss', async ({
  page,
  browser,
}, info) => {
  const failures: string[] = []
  page.on('pageerror', (error) => failures.push(error.message))
  await page.goto('/play?mode=sol')
  const active = () =>
    expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 30000 })
  await active()
  const canvas = page.locator('#space')
  const gpu = info.project.name === 'gpu'
  await expect(canvas).toHaveAttribute('data-backend', gpu ? 'webgpu' : 'webgl2')
  await page.keyboard.press('Backquote')
  await page.keyboard.press('m')
  const chart = page.getByRole('dialog', { name: 'Orbit planner' })
  const speed = chart.locator('input[name="prograde"]')
  const time = chart.locator('input[name="time"]')
  await expect(time).toBeEnabled({ timeout: 30000 })
  await time.fill('65')
  await speed.fill('24')
  await chart.getByRole('button', { name: 'Add burn' }).click()
  const execute = chart.getByRole('button', { name: 'Execute next burn' })
  await expect(execute).toBeEnabled({ timeout: 30000 })
  const pane = page.locator('pre.telemetry')
  await expect(pane).toContainText(/held true.*skipped [1-9]/)
  const before = await draws(page)
  expect(before).toBeGreaterThan(0)

  // This automation session forces visibility. Test the focus handoff here.
  // A separate, unmodified Chromium tab checks the real visibility transitions.
  const focused = () => chart.evaluate((dialog) => dialog.contains(document.activeElement))
  expect(await focused()).toBe(true)
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: false })
  const foreground = await page.context().newPage()
  await foreground.bringToFront()
  await expect.poll(() => page.evaluate(() => document.hasFocus())).toBe(false)
  await page.bringToFront()
  await foreground.close()
  await expect.poll(() => page.evaluate(() => document.hasFocus())).toBe(true)
  expect(await focused()).toBe(true)
  await expect(speed).toHaveValue('24')
  await expect(execute).toBeEnabled()
  await page.screenshot({ path: info.outputPath('resumed.png') })
  const paused = await ticks(page)
  await expect(page.locator('.fuel')).toContainText('18000')
  await execute.click()
  await expect(page.locator('.objective')).toContainText('Burn armed', { timeout: 12000 })
  // The scrollable debug pane covers the guidance button at this size.
  await page.keyboard.press('Backquote')
  await expect(pane).toBeHidden()
  await page.getByRole('button', { name: 'Abort burn', exact: true }).click({ timeout: 12000 })
  await expect(page.locator('.objective')).toContainText('Burn aborted · 24.000 m/s remaining', {
    timeout: 12000,
  })
  await expect(page.locator('.thrust')).toHaveText('0%')
  await page.keyboard.press('Backquote')
  await expect(pane).toBeVisible()
  await expect(pane).toContainText('held false')
  await page.keyboard.press('m')
  await expect(speed).toHaveValue('24')
  await expect(pane).toContainText('held true')
  // Steering alone can spend propellant before ignition. The C206
  // rotation command has unit Euclidean norm or less, so its component
  // sum is at most sqrt(3). Allow for whole-kg HUD rounding.
  const seconds = ((await ticks(page)) - paused) / 60
  expect(seconds).toBeGreaterThanOrEqual(0)
  expect(seconds).toBeLessThan(60)
  const maxSteeringKg = (seconds * Math.sqrt(3) * 2 * 1500) / (300 * 9.80665)
  const tank = async () => parseInt(await page.locator('.mass').innerText())
  const fuel = await tank()
  expect(fuel).toBeLessThanOrEqual(18000)
  expect(18000 - fuel).toBeLessThanOrEqual(maxSteeringKg + 0.5)
  await expect(pane).toContainText(/mainKgS 0\s+translationKgS 0\s/)
  console.log({ seconds, maxSteeringKg, fuel })
  const prior = await draws(page)
  await page.screenshot({ path: info.outputPath('cancelled.png') })

  if (gpu) {
    // Three ignores GPUDevice.destroy() because the owner requested it.
    // Exercise the actual unexpected-loss listener in this disposable process.
    const control = await browser.newBrowserCDPSession()
    await control.send('Browser.crashGpuProcess')
    await control.detach()
  } else {
    await canvas.evaluate((surface) => {
      const gl = (surface as HTMLCanvasElement).getContext('webgl2')
      const loss = gl?.getExtension('WEBGL_lose_context')
      if (!loss) throw new Error('WebGL loss injection unavailable')
      loss.loseContext()
    })
  }
  const retry = page.locator('#retry')
  await expect(retry).toBeVisible({ timeout: 15000 })
  await expect(retry).toBeFocused()
  await expect(chart).toHaveCount(0)
  await expect(canvas).toBeHidden()
  await expect(page.locator('.tgu')).toHaveCount(0)
  await page.screenshot({ path: info.outputPath('lost.png') })
  await retry.click()
  await page.getByRole('button', { name: 'Recover Sol Campaign', exact: true }).click()
  await active()
  await expect(canvas).toBeFocused()
  await expect(page.locator('.thrust')).toHaveText('0%')
  const recovered = await tank()
  expect(recovered).toBeGreaterThanOrEqual(fuel)
  expect(recovered).toBeLessThanOrEqual(18000)
  await expect(page.locator('.tgu')).toHaveCount(1)
  await expect(chart).toHaveCount(0)
  console.log({
    before,
    prior,
    restarted: await canvas.getAttribute('data-backend'),
  })
  await page.screenshot({ path: info.outputPath('recovered.png') })
  expect(failures).toEqual([])
})
