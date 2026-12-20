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
