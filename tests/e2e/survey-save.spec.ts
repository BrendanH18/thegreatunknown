import { expect, test, type Page } from '@playwright/test'
import { advance, installClock } from '../lunar/clock'
import { flightStorage } from './flightStorage'
import { lowDetail, open } from './lowDetail'
import { touchViewport } from './touch'

const ready = { timeout: 60_000 }
const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' })

async function reviewMoonFlight(page: Page, advice: RegExp) {
  await button(page, 'Flights').tap()
  await button(page, 'New & saved flights').tap()
  await button(page, 'New flight').tap()
  await page.getByRole('radio', { name: 'Sandbox' }).check()
  await button(page, /^Sandbox · Earth/).tap()
  const review = page.getByRole('alertdialog')
  await expect(review).toBeVisible()
  await page.screenshot({ path: test.info().outputPath('leave-moon.png') })
  await expect(review).toHaveAccessibleDescription(advice)
  await expect(review).not.toContainText(/Disengage|Wait for touchdown/i)
  await expect(button(page, 'Cancel')).toBeFocused()
  await button(page, 'Cancel').tap()
  await expect(page.locator('.flight-menu .autosave')).toContainText(advice)
  await button(page, 'Return to flight').tap()
}

async function target(page: Page, name: string) {
  await button(page, 'Select target').tap()
  await button(page, name).tap()
}

test.use(touchViewport(390, 720))

test('Moon practice saves on stable ground, then in open space after launch', async ({ page }) => {
  test.setTimeout(300_000)
  const save = page.locator('.saveWait')
  const launch = button(page, 'Launch')
  const slot = async () => (await flightStorage(page, 'sandbox'))?.slot
  await page.addInitScript(installClock)
  await open(page, '/play?seed=1&body=moon&lat=15&lon=112')
  await expect(save).toHaveText('Saves after landing', ready)
  await page.reload()
  await expect(save).toHaveText('Saves after landing', ready)
  expect((await slot())?.digest).toBeUndefined()
  await page.locator('.ldSettle').tap()
  await advance(page, 120)
  await expect(save).toHaveText('Saves after landing')
  await page.locator('.ldPace').tap()
  await advance(page, 4800, '.ldLaunch:not([hidden])', 'Launch')
  await expect(launch).toBeVisible(ready)
  await expect.poll(slot, ready).toMatchObject({ frame: 'moon', landed: true })
  const landed = await slot()
  for (const interrupted of [true, false]) {
    await launch.tap()
    await advance(page, 5 * 60)
    await expect(save).toHaveText('Saves in open space')
    await expect(save).toHaveCSS('color', 'rgb(211, 229, 243)')
    expect(await slot()).toEqual(landed)
    if (interrupted) {
      await page.reload()
      await expect(launch).toBeVisible(ready)
      expect(await slot()).toEqual(landed)
    }
  }
  await button(page, 'Zero rates').tap()
  await advance(page, 4 * 60)
  await button(page, 'Auto ▾').tap()
  await button(page, 'To orbit').tap()
  await expect(page.locator('.ldStatus')).toHaveText('To orbit')
  await page.locator('.ldPace').tap()
  await page.locator('.ldPace').tap()
  await advance(page, 60 * 60, '.saveWait:empty')
  await expect.poll(slot, ready).toMatchObject({ frame: 'moon', landed: false })
  expect((await slot())!.fuel!).toBeLessThan(landed!.fuel!)
})

test('an interrupted docking keeps the last orbit until the ship is captured', async ({ page }) => {
  test.setTimeout(240_000)
  await page.addInitScript(installClock)
  await open(page)
  await target(page, 'Moon')
  const slot = async () => (await flightStorage(page, 'sol'))?.slot
  await expect.poll(slot, ready).toMatchObject({ target: 'moon' })
  const save = page.locator('.saveWait')
  for (const interrupted of [true, false]) {
    await button(page, 'Flights').tap()
    await button(page, 'Space stations').tap()
    await button(page, 'Guided approach').tap()
    await expect(save).toHaveText('Dock or close to save')
    await expect(save).toBeInViewport({ ratio: 1 })
    await expect(save).toHaveCSS('color', 'rgb(211, 229, 243)')
    const orbit = await slot()
    await advance(page, 5 * 60)
    expect(await slot()).toEqual(orbit)
    if (interrupted) {
      await page.reload()
      await expect(button(page, 'Select target')).toHaveAccessibleDescription('Moon', ready)
      expect(await slot()).toEqual(orbit)
    }
  }
  await button(page, 'Pace').tap()
  await button(page, 'Pace').tap()
  await advance(page, 120 * 60, '.dpCapture:enabled')
  await button(page, 'Capture').tap()
  await expect.poll(slot, ready).toMatchObject({ berth: 'earth' })
  await expect(save).toBeHidden()
  await page.reload()
  await expect(button(page, 'Depart')).toBeVisible(ready)
})

test('a second tab changes the slot before a survey and subsequent rewards stay visibly unsaved', async ({
  page,
  context,
}) => {
  test.setTimeout(180_000)
  await page.addInitScript(installClock)
  await open(page)
  await target(page, 'Moon')
  const read = () => flightStorage(page, 'sol')
  await expect.poll(read, ready).toMatchObject({ slot: { target: 'moon' } })
  const other = await context.newPage()
  try {
    await other.addInitScript(installClock)
    await lowDetail(other)
    await other.goto('/play')
    await expect(other.locator('body')).toHaveAttribute('data-flight', 'active', ready)
    await target(other, 'Mars')
    await expect.poll(read, ready).toMatchObject({ slot: { target: 'mars' }, auto: null })
    const newer = await read()
    await page.bringToFront()
    const warning = page.locator('.saveWait')
    // Even before the stale tab makes its next edit.
    await expect(warning).toContainText('Save changed')
    await target(page, 'Earth')
    await expect(page.locator('.scan')).toHaveAccessibleDescription(
      /Reload loses rewards.*cannot save/,
    )
    await button(page, /^Scan/).tap()
    await advance(page, 5 * 60)
    await expect(page.locator('.mission')).toContainText(/Unsaved.*\+4 data/)
    await expect(button(page, /^Collect/)).toHaveAccessibleDescription(/Save changed/)
    await button(page, /^Collect/).tap()
    await expect(page.locator('.mission')).toContainText(/Unsaved.*\+2 resources/)
    await advance(page, 10 * 60)
    await expect(warning).toContainText('Reload loses rewards')
    await page.screenshot({ path: test.info().outputPath('stale.png') })
    expect(await read()).toEqual(newer)
    await page.reload()
    await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', ready)
    await expect(warning).toBeHidden()
    await expect(button(page, 'Select target')).toHaveAccessibleDescription('Mars')
    expect((await read())?.slot.surveys).toBe(0)
  } finally {
    await other.close()
  }
})

test('a device storage failure stays visible until a verified retry', async ({ page }) => {
  test.setTimeout(120_000)
  await page.addInitScript(installClock)
  await open(page)
  const restore = await page.evaluateHandle(() => {
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (value, key) {
      if (key === 'sol') throw new DOMException('Full', 'QuotaExceededError')
      return put.call(this, value, key)
    }
    return () => {
      IDBObjectStore.prototype.put = put
    }
  })
  const warning = page.locator('.saveWait')
  await target(page, 'Moon')
  await expect(warning).toContainText('Check storage')
  await target(page, 'Earth')
  await expect(button(page, /^Scan/)).toHaveAccessibleDescription(/Reload risks rewards/)
  await button(page, /^Scan/).tap()
  await advance(page, 5 * 60)
  await button(page, /^Collect/).tap()
  await advance(page, 10 * 60)
  await expect(warning).toContainText('Check storage')
  await page.screenshot({ path: test.info().outputPath('storage.png') })
  await restore.evaluate((release) => release())
  await page.keyboard.press('Escape')
  await expect(warning).toBeHidden(ready)
  expect((await flightStorage(page, 'sol'))?.slot.surveys).toBe(1)
})

test('keyboard survey and dust during a lunar hover stay marked on the open deck', async ({
  page,
}) => {
  test.setTimeout(240_000)
  await page.addInitScript(installClock)
  await open(page, '/play?seed=1&body=moon&lat=15&lon=112')
  const warning = page.locator('.saveWait')
  await expect(page.locator('.landingDeck:visible .ldBody')).toHaveText('Moon', ready)
  await expect(warning).toBeInViewport({ ratio: 1 })
  await expect(warning).toHaveText('Saves after landing')
  await expect(warning).toHaveCSS('color', 'rgb(211, 229, 243)')
  await expect(page.locator('#save-help')).toContainText('Land or reach open space')
  await page.screenshot({ path: test.info().outputPath('approach.png') })
  await page.locator('#space').focus()
  await page.keyboard.press('f')
  await advance(page, 5 * 60)
  await expect(warning).toHaveText('Survey unsaved · Land to save')
  await expect(warning).toHaveCSS('color', 'rgb(255, 202, 131)')
  await page.keyboard.press('c')
  await expect(warning).toHaveText('Sample unsaved · Land to save')
  await page.screenshot({ path: test.info().outputPath('deck.png') })
  await page.setViewportSize({ width: 320, height: 480 })
  for (const tray of [false, true]) {
    if (tray) await button(page, 'Controls').tap()
    await expect(warning).toBeInViewport({ ratio: 1 })
    const shield = await page.locator('.entry span').boundingBox()
    expect((await warning.boundingBox())!.y).toBeGreaterThanOrEqual(shield!.y + shield!.height - 1)
  }
  await page.screenshot({ path: test.info().outputPath('deck-tray.png') })
  await advance(page, 5 * 60)
  await expect(warning).toHaveText('Unsaved · Land to save rewards')
  await button(page, 'Close surface flight').tap()
  await expect(page.locator('.scan')).toHaveAccessibleName(/^Inspect/)
  await expect(page.locator('.scan')).toHaveAccessibleDescription(/Reload loses rewards/)
  await expect(warning).toHaveText('Land to save rewards')
  await expect(warning).toBeInViewport({ ratio: 1 })
  expect((await flightStorage(page, 'sandbox'))?.slot.surveys).toBeUndefined()

  await reviewMoonFlight(page, /Landing controls.*Rate.*Settle/)
  await button(page, 'Flights').tap()
  await button(page, 'Landing controls').tap()
  await button(page, 'Rate').tap()
  await page.locator('.ldSettle').tap()
  await page.locator('.ldPace').tap()
  await advance(page, 4800, '.landingDeck .ldLaunch:not([hidden])', 'Launch')
  await expect(button(page, 'Launch')).toBeVisible(ready)
  const saved = { landed: true, frame: 'moon', surveys: 1, samples: 1 }
  await expect
    .poll(async () => (await flightStorage(page, 'sandbox'))?.slot, ready)
    .toMatchObject(saved)
  await expect(warning).toBeHidden()
  await page.reload()
  await expect(button(page, 'Launch')).toBeVisible(ready)
  await button(page, 'Close surface flight').tap()
  await expect(page.locator('.scan')).toHaveAccessibleName(/^Inspect/)
  expect((await flightStorage(page, 'sandbox'))?.slot).toMatchObject(saved)
})

test('the switch advice takes a powered lunar hover to a safe save without cutting thrust', async ({
  page,
}) => {
  test.setTimeout(720_000)
  await page.setViewportSize({ width: 1366, height: 768 })
  await page.addInitScript(installClock)
  await open(page, '/play?seed=1&body=moon&lat=15&lon=112')
  await button(page, 'Cut thrust').tap()
  await button(page, 'Close surface flight').tap()
  const dialog = page.getByRole('dialog', { name: 'Autopilot' })
  await page.locator('.openAutopilot').tap()
  await dialog.getByText('Descend and hover', { exact: true }).tap()
  await dialog.getByRole('button', { name: 'Engage', exact: true }).tap(ready)
  await advance(page, 120 * 60, '.guidance', 'Hover 500 m')
  await expect(page.locator('.guidance')).toContainText('Hover 500 m')
  await button(page, /^Scan/).tap()
  await advance(page, 5 * 60)
  await button(page, /^Collect/).tap()
  await reviewMoonFlight(page, /Autopilot.*Climb to orbit.*Engage instead/)
  await page.locator('.openAutopilot').tap()
  await dialog.getByText('Climb to orbit', { exact: true }).tap()
  await dialog.getByRole('button', { name: 'Engage instead' }).tap(ready)
  await advance(page, 600 * 60, '.guidance[data-auto=coasting], .guidance[hidden]')
  // The climb can start to coast just below the highest terrain, too low to save.
  await advance(page, 30)
  await expect
    .poll(async () => (await flightStorage(page, 'sandbox'))?.slot, ready)
    .toMatchObject({ frame: 'moon', landed: false, surveys: 1, samples: 1 })
  await expect(page.getByRole('button', { name: 'Try again' })).toBeHidden()
})
