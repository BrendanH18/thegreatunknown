import { expect, test } from '@playwright/test'
import { openReturn, press } from '../m4-flight/menu'
import { reachable } from '../m6-onboarding/view'
import { lowDetail } from './lowDetail'
import { touchViewport } from './touch'

for (const touch of [false, true]) {
  test.describe(touch ? 'compact touch' : 'keyboard', () => {
    test.use(touch ? touchViewport(375, 667) : touchViewport(1280, 720, false))

    test('Earth Return keeps the prepared approach and restores the lesson on Cancel', async ({
      page,
    }) => {
      test.setTimeout(180_000)
      await lowDetail(page)
      const lesson = page.locator('.tgu > .lesson')
      const stage = (value: string) =>
        expect(lesson).toHaveAttribute('data-stage', value, { timeout: 45_000 })
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      await page.goto('/play')
      await press(button('Start tutorial'), touch)
      await stage('scan')
      if (touch) {
        await page.locator('.scan').tap()
        await stage('collect')
        await page.locator('.scan').tap()
        await stage('orbit')
      }
      const pause = page.locator('.pause')
      const pauseBox = (await pause.boundingBox())!
      const panel = await openReturn(page, touch)
      await expect(lesson).toBeHidden()
      await expect(pause).toBeHidden()
      await press(button('Prepare return'), touch)
      await expect(panel).toHaveAttribute('data-phase', 'prepared', { timeout: 60_000 })
      await expect(panel).toHaveAccessibleDescription(/Cancel keeps the orbit paused/)

      // The paused lesson previously invited this input and discarded the transfer.
      if (touch) {
        await page.touchscreen.tap(
          pauseBox.x + pauseBox.width / 2,
          pauseBox.y + pauseBox.height / 2,
        )
      } else {
        await expect(button('Transfer')).toBeFocused()
        for (let press = 0; press < 5; press++) await page.keyboard.press('Escape')
        await expect(button('Cancel')).toBeFocused()
      }
      await expect(panel).toHaveAttribute('data-phase', 'prepared')
      await expect(lesson).toBeHidden()
      await expect(pause).toBeHidden()
      await reachable(button('Transfer'))
      await reachable(button('Cancel'))
      if (touch) await button('Cancel').tap()
      else await page.keyboard.press('Enter')

      await expect(panel).toBeHidden()
      await expect(page.locator('#space')).toBeFocused()
      await expect(page.locator('.factor')).toHaveText('Paused')
      await stage('pause')
      await expect(lesson).toBeVisible()
      await reachable(button('Resume'))
      if (touch) await button('Resume').tap()
      else await page.keyboard.press('Escape')
      await expect(page.locator('.factor')).toHaveText('1×')
      await stage(touch ? 'orbit' : 'scan')
      await expect(lesson).toBeVisible()
    })
  })
}

test('a silent Earth Return download blames the connection and the retry works', async ({
  page,
}) => {
  test.setTimeout(150_000)
  await lowDetail(page)
  await page.goto('/play?mode=sol')
  const panel = await openReturn(page, false)
  const library = '**/assets/contact-*.js'
  // Never answer. Only the game's own limit can end this request.
  await page.route(library, () => {})
  const requested = page.waitForRequest(library)
  await panel.getByRole('button', { name: 'Prepare return' }).click()
  await requested
  await expect(panel).toHaveAttribute('data-phase', 'refused', { timeout: 40_000 })
  await expect(panel).toContainText('The connection stopped responding. Your orbit is paused.')
  // Cancel must take effect while the same request is still silent.
  await panel.getByRole('button', { name: 'Try again' }).click()
  await page.waitForRequest(library)
  await panel.getByRole('button', { name: 'Cancel' }).click()
  await expect(panel).toBeHidden({ timeout: 1000 })
  await page.unroute(library)
  await openReturn(page, false)
  await panel.getByRole('button', { name: 'Prepare return' }).click()
  await expect(panel).toHaveAttribute('data-phase', 'prepared', { timeout: 60_000 })
})

test('Earth Return can be retried once a failing server recovers', async ({ page }) => {
  test.setTimeout(150_000)
  await lowDetail(page)
  await page.goto('/play?mode=sol')
  const panel = await openReturn(page, false)
  const library = '**/assets/contact-*.js'
  await page.route(library, (route) => route.fulfill({ status: 503, body: 'Unavailable' }))
  await panel.getByRole('button', { name: 'Prepare return' }).click()
  await expect(panel).toHaveAttribute('data-phase', /refused|unavailable/, { timeout: 40_000 })
  await expect(panel).toContainText('Descent checks could not finish. Your orbit is paused.')
  await expect(panel).not.toContainText('connection')
  await page.unroute(library)
  await panel.getByRole('button', { name: 'Try again' }).click()
  await expect(panel).toHaveAttribute('data-phase', 'prepared', { timeout: 60_000 })
})
