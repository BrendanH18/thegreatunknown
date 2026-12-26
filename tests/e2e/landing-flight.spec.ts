import { expect, test, type Page } from '@playwright/test'
import { litArea } from './litArea'
import { flightStorage } from './flightStorage'

const ready = { timeout: 60000 }
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const deck = (page: Page) => page.locator('.landingDeck:visible')
const engine = /\/assets\/rapier-[\w-]+\.js(?:\?.*)?$/
async function capture(page: Page, view: string) {
  if (process.env.LANDING_CAPTURE)
    await page.screenshot({
      path: 'artifacts/expansion/landing/live/' + test.info().project.name + '-' + view + '.png',
    })
}
async function open(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem(
      'thegreatunknown.settings.v1',
      JSON.stringify({ preset: 'low', scale: 0.5 }),
    )
  })
  await page.goto('/play?mode=sol')
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', ready)
}

test('a hard landing offers a retry without losing an autosave-only guest flight', async ({
  page,
}) => {
  test.setTimeout(210000)
  await page.setViewportSize({ width: 844, height: 390 })
  await open(page)
  const choose = (name: string) => button(page, name).click()
  await page.getByRole('button', { name: /^Scan/ }).click()
  const read = () => flightStorage(page, 'sol')
  await expect.poll(async () => (await read())?.auto, ready).toMatchObject({ surveys: 1 })
  const saved = await read()
  expect(saved?.manual.revision).toBeUndefined()
  await choose('Flights')
  await choose('New & saved flights')
  await choose('Landing')
  await page.getByLabel('Seed', { exact: true }).fill('1')
  await page.getByRole('combobox', { name: 'World' }).selectOption('mars')
  await choose('Practice landing')
  await choose('Start flight')
  const surface = deck(page)
  await expect(surface.locator('.ldBody')).toHaveText('Mars', ready)
  const location = await surface.locator('.ldLocation').textContent()
  await choose('Manual')
  await expect(surface.locator('.ldManual')).toHaveAttribute('aria-pressed', 'true')
  await capture(page, 'mars-manual')
  await choose('Cut thrust')
  await expect(page.locator('.factor')).toHaveText('Paused', ready)
  await expect(surface).toHaveCount(0)
  const end = page.getByRole('dialog', { name: 'Flight ended' })
  await expect(end).toContainText('Hard landing')
  await expect(end).toContainText('Mars · Hull 0%')
  await expect(page.locator('.entry')).toContainText('Hull 0%')
  await expect(button(page, 'Load save')).toHaveCount(0)
  const recover = end.getByRole('button', { name: 'Recover', exact: true })
  await expect(recover).toHaveAccessibleDescription(/Sol Campaign · Earth orbit · 1 world surveyed/)
  await page.keyboard.press('Escape')
  await expect(end).toBeVisible()
  await expect(button(page, 'Resume')).toBeHidden()
  await capture(page, 'mars-impact')
  await choose('Try again')
  await expect(surface.locator('.ldBody')).toHaveText('Mars', ready)
  await expect(surface.locator('.ldLocation')).toHaveText(location!)
  await expect(page.locator('.factor')).toHaveText('1×')
  await expect(page.locator('.entry')).toContainText('Hull 100%')
  await choose('Flights')
  await choose('New & saved flights')
  await expect(page.locator('.flight-menu > .notice')).toContainText('Autosave paused to protect')
  await choose('Return to flight')
  await choose('Manual')
  await choose('Cut thrust')
  await expect(end).toBeVisible(ready)
  await choose('New flight')
  await expect(page.getByRole('region', { name: 'Start a new flight' })).toBeVisible()
  await expect(button(page, 'Save flight')).toBeHidden()
  await choose('Landing')
  await expect(button(page, 'Practice landing')).toBeEnabled(ready)
  await choose('Back')
  await expect(end).toBeVisible()
  expect(await read()).toEqual(saved)
  await recover.click()
  await expect(end).toHaveCount(0, ready)
  await expect(button(page, 'Select target')).toHaveAccessibleDescription('Earth')
  await choose('Flights')
  await choose('New & saved flights')
  await choose('Save flight')
  await expect(button(page, 'Load Sol Campaign')).toHaveAccessibleDescription(/1 world surveyed/)
  expect((await read())?.auto).toBeNull()
})

test('load a saved orbit directly after losing a practice flight', async ({ page }) => {
  test.setTimeout(190000)
  await page.setViewportSize({ width: 1280, height: 800 })
  await open(page)
  const choose = (name: string) => button(page, name).click()
  await choose('Select target')
  await choose('Moon')
  await choose('Flights')
  await choose('New & saved flights')
  await choose('Save flight')
  await expect(page.locator('.flight-menu > .notice')).toContainText(
    'Flight saved on this device',
    ready,
  )
  await expect(button(page, 'Load Sol Campaign')).toBeEnabled()
  const saved = await page.locator('[data-slot=sol] .record').innerText()
  await choose('Landing')
  await page.getByLabel('Seed', { exact: true }).fill('1')
  await page.getByRole('combobox', { name: 'World' }).selectOption('mars')
  await choose('Practice landing')
  await choose('Start flight')
  await expect(deck(page).locator('.ldBody')).toHaveText('Mars', ready)
  await choose('Manual')
  await choose('Cut thrust')
  const end = page.getByRole('dialog', { name: 'Flight ended' })
  await expect(end).toBeVisible(ready)
  await expect(end.locator('select')).toHaveValue('sol')
  await expect(end.locator('.record')).toHaveText(saved)
  await expect(button(page, 'Load save')).toHaveAccessibleDescription(saved)
  await capture(page, 'ended-desktop')
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(button(page, 'Load save')).toBeInViewport({ ratio: 1 })
  await capture(page, 'ended-phone')
  await choose('Load save')
  await expect(end).toHaveCount(0, ready)
  await expect(page.locator('.factor')).toHaveText('1×')
  await expect(page.locator('.entry')).toContainText('Hull 100%')
  await expect(button(page, 'Select target')).toHaveAccessibleDescription('Moon')
  await choose('Flights')
  await choose('New & saved flights')
  await expect(page.locator('.flight-menu h2')).toHaveText('Sol Campaign')
  await expect(button(page, 'Load Sol Campaign')).toBeEnabled()
  await expect(page.locator('[data-slot=sol] .record')).toHaveText(saved)
})

test('the landing view retries an interrupted load while the pilot stays paused', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'Network fault in Chromium and stable Chrome')
  test.setTimeout(150000)
  let release!: () => void
  const paused = new Promise<void>((resolve) => {
    release = resolve
  })
  let attempts = 0
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route(/\/assets\/landingView-[\w-]+\.js(?:\?.*)?$/, async (route) => {
    if (++attempts !== 1) return route.continue()
    await paused
    await route.abort()
  })
  try {
    await page.setViewportSize({ width: 920, height: 620 })
    await open(page)
    const choose = (name: string) => button(page, name).click()
    await choose('Flights')
    await choose('New & saved flights')
    await choose('Landing')
    await page.getByLabel('Seed', { exact: true }).fill('1')
    await choose('Practice landing')
    await choose('Start flight')
    await expect(deck(page).locator('.ldBody')).toHaveText('Moon', ready)
    await expect.poll(() => attempts).toBe(1)
    await page.keyboard.press('Backquote')
    await page.keyboard.press('Escape')
    await expect(page.locator('.factor')).toHaveText('Paused')
    // Let incoming tiles and the hidden-globe retention pass finish. Either
    // can otherwise wake the backdrop and mask a missing retry.
    const pane = page.locator('pre.telemetry')
    await expect(pane).toContainText(/skipped [1-9]/, ready)
    let last = ''
    let since = 0
    await expect
      .poll(async () => {
        const reading = (await pane.textContent())?.match(/draws (\d+)/)?.[1]
        if (!reading) return 0
        if (reading !== last) {
          last = reading
          since = Date.now()
        }
        return Date.now() - since
      }, ready)
      .toBeGreaterThan(5500)
  } finally {
    release()
  }
  await expect.poll(() => attempts, { timeout: 15000 }).toBe(2)
  await expect(page.locator('pre.telemetry')).toContainText('landingGear true', ready)
  await expect(page.locator('.factor')).toHaveText('Paused')
  expect(errors).toEqual([])
})

test('an unavailable contact engine leaves time and flight controls working', async ({
  page,
  browserName,
}, info) => {
  test.skip(
    browserName !== 'chromium' || info.project.name === 'chrome',
    'Network fault in Chromium',
  )
  test.setTimeout(180000)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  let blocked = 0
  await page.route(engine, (route) => {
    blocked++
    return route.abort()
  })
  await page.setViewportSize({ width: 920, height: 620 })
  await open(page)
  const choose = (name: string) => button(page, name).click()
  await choose('Flights')
  await choose('New & saved flights')
  await choose('Landing')
  await page.getByLabel('Seed', { exact: true }).fill('1')
  await choose('Practice landing')
  await choose('Start flight')
  const surface = deck(page)
  await expect(surface.locator('.ldBody')).toHaveText('Moon', ready)
  await expect.poll(() => blocked).toBeGreaterThan(0)
  await surface.locator('.ldSettle').click()
  await surface.locator('.ldPace').click()
  await expect(button(page, 'Retry gear')).toBeVisible({ timeout: 95000 })
  await expect(surface.locator('.ldWarn')).toContainText('climb or retry')
  await expect(page.locator('.factor')).toHaveText('1×')
  await capture(page, 'offline')
  await choose('Manual')
  await page.getByRole('slider', { name: 'Throttle', exact: true }).press('End')
  await expect(surface.locator('.ldMotion')).toContainText('Up', ready)
  await expect
    .poll(async () => parseFloat(await surface.locator('.ldMotion b').first().innerText()), ready)
    .toBeGreaterThan(8)
  expect(errors).toEqual([])
})

test('a pilot lands a fresh Sandbox flight, saves, resumes on a phone and takes off', async ({
  page,
  browser,
}, info) => {
  test.setTimeout(300000)
  const errors: string[] = []
  const watch = (p: Page) => p.on('pageerror', (e) => errors.push(e.message))
  watch(page)
  // Stable Chrome retains the failed prefetch. Entry must fetch the same
  // engine again without reloading the page or changing the flight.
  const interrupted = info.project.name === 'chrome' || info.project.name === 'dev'
  let attempts = 0
  if (interrupted)
    await page.route(engine, (route) => (++attempts === 1 ? route.abort() : route.continue()))
  await page.setViewportSize({ width: 1024, height: 660 })
  await open(page)
  const choose = (name: string) => button(page, name).click()
  await choose('Pause')
  await choose('Flights')
  await choose('Landing controls')
  await expect(deck(page).locator('.ldBody')).toHaveText('Earth', ready)
  await expect(page.locator('.factor')).toHaveText('1×')
  await choose('Flights')
  await choose('Close landing controls')
  await expect(deck(page)).toHaveCount(0)
  await choose('Flights')
  await choose('New & saved flights')
  await choose('Landing')
  await page.getByLabel('Seed', { exact: true }).fill('1')
  await choose('Practice landing')
  await choose('Start flight')
  const surface = deck(page)
  await expect(surface.locator('.ldBody')).toHaveText('Moon', ready)
  await expect(surface.locator('.ldRate')).toHaveAttribute('aria-pressed', 'true')
  await capture(page, 'rate')
  await page.keyboard.press('Escape')
  await expect(surface).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(surface.locator('.ldRate')).toHaveAttribute('aria-pressed', 'true')
  await choose('Surface mark')
  await choose('Use here')
  await choose('Set mark')
  await expect(surface.locator('.ldBearing')).not.toBeEmpty()
  await surface.locator('.ldSettle').click()
  await surface.locator('.ldPace').click()
  await expect(surface.locator('.ldPace')).toHaveText('Pace 4×')
  await expect(button(page, 'Launch')).toBeVisible({ timeout: 160000 })
  await expect
    .poll(async () => (await flightStorage(page, 'sandbox'))?.auto, ready)
    .toMatchObject({ frame: 'moon', landed: true, mode: 'sandbox' })
  if (interrupted) expect(attempts).toBe(2)
  const balance = await surface.locator('.ldFuel').innerText()
  expect(parseFloat(balance)).toBeLessThan(18000)
  await expect
    .poll(() => litArea(page, { x: 810, y: 370, width: 130, height: 86 }), ready)
    .toBeGreaterThan(0.4)
  await capture(page, 'parked')
  await choose('Flights')
  await choose('New & saved flights')
  await expect(surface).toHaveCount(0)
  await choose('Save flight')
  await expect(page.locator('.flight-menu .notice')).toContainText(
    'Flight saved on this device',
    ready,
  )
  const storageState = await page.context().storageState({ indexedDB: true })
  const url = page.url()
  await page.close()

  const phone = await browser.newContext({
    storageState,
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 844 },
  })
  try {
    const resumed = await phone.newPage()
    watch(resumed)
    await resumed.goto(url)
    await expect(resumed.locator('body')).toHaveAttribute('data-flight', 'active', ready)
    await expect(button(resumed, 'Launch')).toBeVisible(ready)
    await expect(deck(resumed).locator('.ldFuel')).toHaveText(balance)
    const tap = (name: string) => button(resumed, name).tap()
    await tap('Flights')
    await tap('New & saved flights')
    await tap('Load Sandbox')
    await expect(resumed.getByRole('alertdialog')).toContainText(/Landed on Moon .*Saved today/)
    await tap('Load flight')
    await expect(button(resumed, 'Launch')).toBeVisible(ready)
    const panel = deck(resumed)
    await expect(panel.locator('.ldBody')).toHaveText('Moon')
    await expect(panel.locator('.ldFuel')).toHaveText(balance)
    // An upright launch pose used to point the camera at empty sky.
    // The sunlit ground should be visible beside the ship after loading.
    await expect
      .poll(() => litArea(resumed, { x: 12, y: 296, width: 74, height: 98 }), ready)
      .toBeGreaterThan(0.4)
    await capture(resumed, 'phone-parked')
    await tap('Launch')
    await expect(panel.locator('.ldRate')).toHaveAttribute('aria-pressed', 'true', ready)
    await expect(panel.locator('.ldMotion')).toContainText('Up', ready)
    await expect(panel.locator('.ldFuel')).not.toHaveText(balance, ready)
    await capture(resumed, 'phone-liftoff')
    await tap('Close surface flight')
    await expect(panel).toHaveCount(0)
    await tap('Flights')
    await tap('Landing controls')
    await expect(panel.locator('.ldBody')).toHaveText('Moon')
    await expect(panel.locator('.ldRate')).toHaveAttribute('aria-pressed', 'true')
    expect(errors).toEqual([])
  } finally {
    await phone.close()
  }
})
