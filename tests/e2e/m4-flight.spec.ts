import { expect, test } from '@playwright/test'
import { openReturn } from '../m4-flight/menu'

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

test('backing out of Earth Return leaves the original flight playable', async ({ page }) => {
  test.setTimeout(60_000)
  await page.goto('/play')
  const panel = await openReturn(page, true)
  await panel.getByRole('button', { name: 'Back' }).tap()
  await expect(panel).toBeHidden()
  await expect(page.locator('#space')).toBeFocused()
  await expect(page.locator('.factor')).toHaveText('Paused')
  await page.keyboard.press('Escape')
  await expect(page.locator('.factor')).toHaveText('1×')
  await page.keyboard.press('Escape')
  await expect(page.locator('.factor')).toHaveText('Paused')
  await expect(panel).toBeHidden()
  await expect(page.locator('#return-transfer')).toBeHidden()
})

test('a fresh Earth orbit keeps the query that opened the game at the root', async ({ page }) => {
  test.setTimeout(90_000)
  // Only the exact ?sound=check opens the sound test. Extra fields start flight.
  await page.goto('/?sound=check&x=1')
  const url = page.url()
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 30_000 })
  await page.keyboard.press('p')
  await expect(page.locator('.flight')).toContainText(/prograde/i)
  const tap = (name: string) => page.getByRole('button', { name, exact: true }).tap()
  await tap('Flights')
  await tap('Earth Return')
  await tap('Fresh orbit')
  await tap('Start fresh')
  await expect(page.getByRole('button', { name: 'Prepare return' })).toBeVisible({
    timeout: 30_000,
  })
  await expect(page).toHaveURL(url)
})
