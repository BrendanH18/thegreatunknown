import { expect, test } from '@playwright/test'

test('the first Earth sample funds a drive quote and cancelling keeps the award', async ({
  page,
}) => {
  test.setTimeout(240_000)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const button = (name: string | RegExp) =>
    page.getByRole('button', { name, exact: typeof name === 'string' })
  await page.goto('/play?mode=sol')
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 30000 })
  await expect(button('Select target')).toHaveAccessibleDescription('Earth')
  await button(/^Scan/).click()
  await expect(button(/^Collect/)).toBeEnabled({ timeout: 30000 })
  await button(/^Collect/).click()
  await expect(button(/^Inspect/)).toBeEnabled()

  await button('Flights').click()
  await button('Upgrades').click()
  const journal = page.getByRole('dialog', { name: 'Flight journal' })
  const funds = journal.locator('.funds')
  await expect(funds).toHaveText('4 data · 2 resources')
  await button('Review jump drive').click()
  const quote = page.getByRole('dialog', { name: 'Jump drive · Level 1' })
  await expect(quote).toContainText('Spend 2 data · 1 resource')
  await button('Cancel').click()
  await expect(quote).toBeHidden()
  await expect(funds).toHaveText('4 data · 2 resources')
  await expect(button('Review jump drive')).toBeEnabled()
  await button('Surveyed 1').click()
  await button(/^Earth earth/).click()
  const entry = journal.getByRole('article', { name: 'Record details' })
  await expect(entry).toContainText('First survey in journal')
  await expect(entry).toContainText('Collected · +2 resources')
  await button('Return to flight').click()
  await expect(page.locator('#space')).toBeFocused()
  await expect(button(/^Inspect/)).toBeEnabled()
  expect(errors).toEqual([])
})
