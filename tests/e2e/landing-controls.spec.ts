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
  await page.goto(landing ? '/play?seed=42&body=moon&lat=0&lon=0' : '/play?mode=sol')
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 60000 })
  if (landing) await expect(page.locator('.landingDeck:visible .ldBody')).toHaveText('Moon')
  await page.getByRole('button', { name: 'Controls', exact: true }).tap()
  await expect(page.locator('.axes:visible button')).toHaveCount(14)
}

async function checkControls(page: Page, name: string) {
  if (process.env.LANDING_CAPTURE)
    await page.screenshot({
      path: `artifacts/expansion/landing/controls/${test.info().project.name}-${name}.png`,
    })
  // Sample one frame for all commands, including the corners beside other keys.
  const faults = await page.locator('.tgu:visible').evaluate((hud) => {
    const tray = hud.querySelector('section')!
    const area = hud.getBoundingClientRect()
    const blocked: string[] = []
    if (tray.scrollWidth > tray.clientWidth || tray.scrollHeight > tray.clientHeight)
      blocked.push('tray overflow')
    for (const button of hud.querySelectorAll('.axes button, .controls, .entry')) {
      const { x, y, width, height, right, bottom } = button.getBoundingClientRect()
      const clear = (u: number, v: number) =>
        button.contains(document.elementFromPoint(x + u, y + v))
      if (
        width < 44 ||
        height < 44 ||
        x < area.left ||
        y < area.top ||
        right > area.right ||
        bottom > area.bottom ||
        !clear(width / 2, height / 2) ||
        ![4, width - 4].every((u) => [4, height - 4].every((v) => clear(u, v)))
      )
        blocked.push(button.textContent)
    }
    return blocked
  })
  expect(faults, name).toEqual([])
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
  const speaker = sound.getByRole('button', { name: /Sound options/ })
  if (await speaker.isVisible()) await speaker.tap()
  await reachable(enable)
  await reachable(silent)
  const bar = (await sound.boundingBox())!
  const tray = (await page.locator('.tgu:visible > section').boundingBox())!
  expect(bar.y + bar.height).toBeLessThanOrEqual(tray.y)
  await silent.tap()
  await expect(sound).toHaveAttribute('data-phase', 'silent')
  await reachable(speaker)
  await speaker.tap()
  await reachable(enable)
  await enable.tap()
  await expect(sound).toHaveAttribute('data-phase', 'enabled')
  await expect(page.locator('body')).not.toHaveAttribute('data-steered', /.*/)
}

for (const [width, height] of [
  [320, 568],
  [390, 844],
  [844, 390],
  [1366, 768],
] as const) {
  test(`all landing commands stay reachable with sound at ${width}×${height}`, async ({ page }) => {
    test.setTimeout(90000)
    await page.setViewportSize({ width, height })
    await openControls(page, true)
    await checkControls(page, 'moon-' + width)
    if (width === 320) {
      await page.setViewportSize({ width, height: 480 })
      await checkControls(page, 'moon-320-short')
    }
    await reachable(page.locator('.landingDeck:visible .ldCut'))
    if (width === 1366) await expect(page.locator('.axes kbd:visible')).toHaveCount(14)
    if (width <= 390) await checkSound(page)
  })
}

for (const landing of [false, true]) {
  const scene = landing ? 'moon' : 'orbit'
  test(`sound taps leave the engine alone with safe insets in ${scene}`, async ({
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
    await openControls(page, landing)
    await expect(page.locator('.tgu:visible')).toHaveCSS('top', '44px')
    await expect(page.locator('.tgu:visible')).toHaveCSS('bottom', '34px')
    await checkControls(page, scene + '-375-safe')
    if (landing) {
      // Browser chrome can shorten the viewport while the tray stays open.
      await page.setViewportSize({ width: 375, height: 635 })
      await checkControls(page, 'moon-375-short-safe')
      await reachable(page.locator('.landingDeck:visible .ldCut'))
    }
    await checkSound(page)
    if (!landing) {
      await expect(page.locator('.thrust')).toHaveText('0%')
      await session.send('Emulation.setSafeAreaInsetsOverride', { insets: {} })
      await page.setViewportSize({ width: 320, height: 480 })
      await checkControls(page, 'orbit-320-short')
    }
  })
}
