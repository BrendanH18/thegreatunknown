import { expect, test } from '@playwright/test'

test('software notices are reachable and decoded correctly', async ({ page }) => {
  await page.goto('/?graphics')
  const notices = page.getByRole('navigation', { name: 'Software licenses' })
  await expect(notices.getByRole('link', { name: 'Rapier' })).toHaveAttribute(
    'href',
    '/licenses/rapier.txt',
  )
  await notices.getByRole('link', { name: 'Three.js' }).click()
  await expect(page).toHaveURL(/\/licenses\/three\.txt$/)
  await expect(page.locator('body')).toContainText('Copyright © 2010-2026 three.js authors')
})
