import { expect, test, type Page } from '@playwright/test'
import { reachable } from '../m6-onboarding/view'

test.use({ hasTouch: true })

async function openControls(page: Page, landing: boolean) {
  await page.addInitScript(() => {
    localStorage.setItem(
      'thegreatunknown.settings.v1',
      JSON.stringify({ preset: 'low', scale: 0.5 }),
    )
  })
  await page.goto(landing ? '/play?seed=42&body=moon&lat=0&lon=0' : '/play')
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 60000 })
  if (landing) await expect(page.locator('.landingDeck:visible .ldBody')).toHaveText('Moon')
  await page.getByRole('button', { name: 'Controls', exact: true }).tap()
  await expect(page.locator('.axes:visible button')).toHaveCount(14)
}

async function checkSound(page: Page) {
  const sound = page.getByRole('group', { name: 'Flight sound' })
  const silent = sound.getByRole('button', { name: 'Fly silent' })
  const enable = sound.getByRole('button', { name: 'Enable sound' })
  // A momentary engine command is already over by the time a tap returns.
  await page.evaluate(() => {
    document.addEventListener(
      'pointerdown',
      (event) => {
        const key = event.target instanceof Element && event.target.closest('.axes button, .ldCut')
        if (key) document.body.dataset.steered = key.textContent
      },
      true,
    )
  })
  await reachable(enable)
  await reachable(silent)
  const bar = (await sound.boundingBox())!
  const tray = (await page.locator('.tgu:visible > section').boundingBox())!
  expect(bar.y + bar.height).toBeLessThanOrEqual(tray.y)
  await silent.tap()
  await expect(sound).toHaveAttribute('data-phase', 'silent')
  await sound.getByRole('button', { name: /Sound options/ }).tap()
  await reachable(enable)
  await enable.tap()
  await expect(sound).toHaveAttribute('data-phase', 'enabled')
  await expect(page.locator('body')).not.toHaveAttribute('data-steered', /.*/)
}

for (const [width, height] of [
  [390, 844],
  [844, 390],
  [1366, 768],
] as const) {
  test(`all landing commands stay reachable with sound at ${width}×${height}`, async ({ page }) => {
    test.setTimeout(90000)
    await page.setViewportSize({ width, height })
    await openControls(page, true)
    if (process.env.LANDING_CAPTURE)
      await page.screenshot({ path: process.env.LANDING_CAPTURE + '/moon-' + width + '.png' })
    const tray = page.locator('.tgu:visible > section')
    expect(await tray.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
    for (const key of await tray.locator('.axes button').all()) await reachable(key)
    if (width === 390) await checkSound(page)
  })
}

test('sound taps leave the engine alone above the safe-area flight controls', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'Safe-area overrides use Chromium emulation')
  test.setTimeout(90000)
  await page.setViewportSize({ width: 375, height: 812 })
  const session = await page.context().newCDPSession(page)
  await session.send('Emulation.setSafeAreaInsetsOverride', {
    insets: { top: 44, bottom: 34, left: 0, right: 0 },
  })
  await openControls(page, false)
  await expect(page.locator('.tgu:visible')).toHaveCSS('top', '44px')
  await expect(page.locator('.tgu:visible')).toHaveCSS('bottom', '34px')
  if (process.env.LANDING_CAPTURE)
    await page.screenshot({ path: process.env.LANDING_CAPTURE + '/orbit-375.png' })
  await checkSound(page)
  await expect(page.locator('.thrust')).toHaveText('0%')
})
