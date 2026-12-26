import { expect, test } from '@playwright/test'
import { bundle, open } from '../fixtures/device'

test.beforeAll(bundle)

test('a rejected network reading left on Startup does not block another test', async ({ page }) => {
  await open(page)
  await page.selectOption('.mode', 'startup')
  const start = page.locator('form button')
  for (const field of ['.speed', '.rtt']) {
    await page.locator(field).fill('-2')
    await start.click()
    await expect(page.locator('form')).toBeVisible()
    await expect(page.locator('article')).toHaveCount(0)
  }
  await page.selectOption('.mode', 'native')
  await start.click()
  await expect(page.locator('.launch')).toBeVisible()
})
