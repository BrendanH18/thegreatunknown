import { expect, test } from '@playwright/test'
import { open } from './lowDetail'
import { touchViewport } from './touch'

test.use(touchViewport(390, 844))

test('the lunar altitude quote directs the pilot clear of Far Lantern before ignition', async ({
  page,
}, info) => {
  test.setTimeout(210_000)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const dialog = page.getByRole('dialog', { name: 'Autopilot' })
  const altitude = dialog.locator('input[name=altitude]')
  const engage = button('Engage')
  async function lower() {
    await button('Open map').tap()
    await page
      .locator('dialog.picker')
      .getByRole('button', { name: /^Autopilot/ })
      .tap()
    await dialog.getByText('Change altitude', { exact: true }).tap()
    await altitude.fill('104')
    await expect(dialog.locator('.verdict')).toHaveText('Circular orbit at 104 km')
  }
  async function capture(name: string) {
    if (process.env.FIELD_CAPTURE)
      await page.screenshot({ path: `artifacts/G127/${info.project.name}-${name}.png` })
  }

  await open(page, '/play?seed=42&body=moon')
  await lower()
  const instruction = dialog.getByText(/Far Lantern.*Flights → Space stations → Move clear/)
  await expect(instruction).toBeInViewport({ ratio: 0.99 })
  await expect(engage).toBeDisabled()
  await altitude.press('Enter')
  await expect(dialog).toBeVisible()
  await capture('blocked')
  await altitude.fill('4300')
  await expect(instruction).toContainText('may be in')
  await expect(engage).toBeEnabled()
  await altitude.fill('5000')
  await expect(engage).toBeEnabled()
  await expect(instruction).toHaveCount(0)
  await altitude.fill('104')
  await expect(instruction).toContainText('is in')
  await expect(engage).toBeDisabled()
  await button('Return to flight').tap()
  await button('Flights').tap()
  await button('Space stations').tap()
  await button('Move clear').tap()
  await button('Pace').tap()
  await button('Pace').tap()
  await expect(page.getByText(/Clear of arrays/)).toBeVisible({ timeout: 120_000 })
  await button('Close station').tap()
  await lower()
  await expect(instruction).toHaveCount(0)
  await expect(engage).toBeEnabled()
  await capture('clear')
  await engage.tap()
  await expect(page.locator('.guidance')).toHaveAttribute('data-auto', 'burning', {
    timeout: 30_000,
  })
})
