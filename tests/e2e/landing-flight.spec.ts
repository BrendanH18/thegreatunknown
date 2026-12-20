import { expect, test, type Page } from '@playwright/test'

const ready = { timeout: 60000 }
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const deck = (page: Page) => page.locator('.landingDeck:visible')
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
  await page.goto('/play')
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', ready)
}

test('a pilot lands a fresh Sandbox flight, saves, boards the same ship on a phone and takes off', async ({
  page,
  browser,
}) => {
  test.setTimeout(300000)
  const errors: string[] = []
  const watch = (p: Page) => p.on('pageerror', (e) => errors.push(e.message))
  watch(page)
  await page.setViewportSize({ width: 1024, height: 660 })
  await open(page)
  const choose = (name: string) => button(page, name).click()
  await choose('Flights')
  await choose('Landing controls')
  await expect(deck(page).locator('.ldBody')).toHaveText('Earth', ready)
  await choose('Close surface flight')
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
  await choose('Surface mark')
  await choose('Use here')
  await choose('Set mark')
  await expect(surface.locator('.ldBearing')).not.toBeEmpty()
  await surface.locator('.ldSettle').click()
  await surface.locator('.ldPace').click()
  await expect(surface.locator('.ldPace')).toHaveText('Pace 4×')
  await expect(button(page, 'Launch')).toBeVisible({ timeout: 160000 })
  const balance = await surface.locator('.ldFuel').innerText()
  expect(parseFloat(balance)).toBeLessThan(18000)
  await capture(page, 'parked')
  await choose('Flights')
  await choose('New & saved flights')
  await expect(surface).toHaveCount(0)
  await choose('Save flight')
  await expect(page.locator('.flight-menu .notice')).toContainText(
    'Flight saved on this device · Rev 1',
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
    const tap = (name: string) => button(resumed, name).tap()
    await tap('Flights')
    await tap('New & saved flights')
    await tap('Load Sandbox')
    await expect(resumed.getByRole('alertdialog')).toContainText('Seed 1 · Rev 1')
    await tap('Load flight')
    await expect(button(resumed, 'Launch')).toBeVisible(ready)
    const panel = deck(resumed)
    await expect(panel.locator('.ldBody')).toHaveText('Moon')
    await expect(panel.locator('.ldFuel')).toHaveText(balance)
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
