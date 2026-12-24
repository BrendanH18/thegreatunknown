import { expect, test } from '@playwright/test'
import { openReturn } from '../m4-flight/menu'
import { flightStorage } from './flightStorage'

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

test('Earth Return can start a fresh orbit after resuming a manual save', async ({ page }) => {
  test.setTimeout(150000)
  const tap = (name: string) => page.getByRole('button', { name, exact: true }).tap()
  await page.goto('/play?mode=sol')
  await tap('Flights')
  await tap('New & saved flights')
  await tap('Save flight')
  await expect(page.getByRole('button', { name: 'Load Sol Campaign' })).toBeEnabled()
  const saved = await flightStorage(page, 'sol')
  expect(saved?.manual.revision).toBe(1)
  await page.reload()
  await tap('Flights')
  await tap('Earth Return')
  await expect(page.locator('#return-transfer')).toContainText('Loaded flights')
  await tap('Fresh orbit')
  await tap('Start fresh')
  await expect(page.getByRole('button', { name: 'Prepare return' })).toBeVisible({ timeout: 30000 })
  await expect(page).toHaveURL('/play')
  expect(await flightStorage(page, 'sol')).toEqual(saved)
})

test('backing out of Earth Return leaves the original flight playable', async ({ page }) => {
  test.setTimeout(60_000)
  await page.goto('/play?mode=sol')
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

test('Start fresh leaves a shared Sandbox orbit for the Earth Return launch', async ({ page }) => {
  test.setTimeout(120000)
  await page.goto('/play?seed=42&body=moon')
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 60000 })
  const tap = (name: string) => page.getByRole('button', { name, exact: true }).tap()
  await tap('Flights')
  await tap('Earth Return')
  await tap('Fresh orbit')
  await tap('Start fresh')
  await expect(page.getByRole('button', { name: 'Prepare return' })).toBeVisible({ timeout: 30000 })
  await expect(page).toHaveURL('/play')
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
