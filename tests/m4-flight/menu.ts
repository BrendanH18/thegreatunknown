import { expect, type Locator, type Page } from '@playwright/test'

export function press(button: Locator, touch: boolean) {
  return touch ? button.tap() : button.click()
}

export async function openReturn(page: Page, touch: boolean) {
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 30000 })
  await press(page.getByRole('button', { name: 'Flights', exact: true }), touch)
  await press(page.getByRole('button', { name: 'Earth Return', exact: true }), touch)
  const panel = page.getByRole('region', { name: 'Earth Return' })
  await expect(panel).toHaveAttribute('data-phase', 'offer')
  await expect(panel.getByRole('button', { name: 'Prepare return' })).toBeVisible()
  return panel
}
