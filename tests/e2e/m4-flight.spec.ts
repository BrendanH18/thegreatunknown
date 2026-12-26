import { expect, test, type Page } from '@playwright/test'
import { openReturn } from '../m4-flight/menu'
import { autosaved } from './flightAutosave'
import { flightStorage } from './flightStorage'

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

async function freshOrbit(page: Page, loaded = false) {
  const tap = (name: string) => page.getByRole('button', { name, exact: true }).tap()
  await tap('Flights')
  await tap('Earth Return')
  if (loaded) await expect(page.locator('#return-transfer')).toContainText('Loaded flights')
  await tap('Fresh orbit')
  await tap('Start fresh')
  await expect(page.getByRole('button', { name: 'Prepare return' })).toBeVisible({ timeout: 30000 })
}

test('Earth Return can start a fresh orbit after resuming an autosaved flight', async ({
  page,
}) => {
  test.setTimeout(150000)
  const tap = (name: string) => page.getByRole('button', { name, exact: true }).tap()
  await page.goto('/play?mode=sol')
  await tap('Select target')
  await tap('Moon')
  await tap('Flights')
  await tap('New & saved flights')
  const saved = await autosaved(page, 'sol')
  expect(saved).toMatchObject({ frame: 'earth', target: 'moon' })
  await page.reload()
  await expect(page.getByRole('button', { name: 'Select target' })).toHaveAccessibleDescription(
    'Moon',
    { timeout: 60_000 },
  )
  await freshOrbit(page, true)
  await expect(page).toHaveURL('/play')
  expect((await flightStorage(page, 'sol'))?.slot).toEqual(saved)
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
  await freshOrbit(page)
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
  await freshOrbit(page)
  await expect(page).toHaveURL(url)
})
