import { expect, test, type Page } from '@playwright/test'
import { autosaved } from './flightAutosave'
import { flightStorage } from './flightStorage'
import { open } from './lowDetail'

const ready = { timeout: 60_000 }
const unknown = 'Exploration · The Great Unknown'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

async function flights(page: Page) {
  await button(page, 'Flights').click(ready)
  await button(page, 'New & saved flights').click()
  await expect(button(page, 'New flight')).toBeEnabled(ready)
}

async function saveSandbox(page: Page) {
  await open(page, '/play?mode=sandbox')
  await button(page, 'Select target').click()
  await button(page, 'Moon').click()
  await flights(page)
  return autosaved(page, 'sandbox')
}

async function startFlight(page: Page, mode: 'sol' | 'unknown', seed: number) {
  await button(page, 'New flight').click()
  await page.getByLabel('Seed', { exact: true }).fill(String(seed))
  await page.locator(`.launch[data-mode=${mode}]`).click()
  await button(page, 'Start flight').click()
  await expect(page.locator('dialog.flight-menu')).toHaveCount(0, ready)
}

test('refresh after New flight asks again before replacing an older seed', async ({ page }) => {
  test.setTimeout(150_000)
  await open(page, '/play?mode=unknown&galaxy=7')
  await flights(page)
  const original = await autosaved(page, 'unknown')
  const sandbox = await saveSandbox(page)
  await startFlight(page, 'unknown', 42)
  await expect(button(page, 'Select target')).toHaveAccessibleDescription('World 1', ready)
  expect((await flightStorage(page, 'unknown'))?.slot).toEqual(original)
  await page.reload()
  await expect(button(page, 'Continue ' + unknown)).toBeFocused(ready)
  await button(page, 'Start over…').click()
  await expect(page.locator('#status')).toContainText('Seed 42')
  await expect(button(page, 'Start flight')).toHaveAccessibleDescription(/Seed 7/)
  expect((await flightStorage(page, 'unknown'))?.slot).toEqual(original)
  expect((await flightStorage(page, 'sandbox'))?.slot).toEqual(sandbox)
})

test('Load in Flights keeps an older device flight on refresh only in this entry', async ({
  page,
}) => {
  test.setTimeout(180_000)
  await open(page, '/play?mode=unknown&galaxy=42')
  await flights(page)
  const older = await autosaved(page, 'unknown')
  const newer = await saveSandbox(page)
  expect(newer.stamp!.savedAt).toBeGreaterThan(older.stamp!.savedAt)
  await button(page, 'Load ' + unknown).click()
  await button(page, 'Load flight').click()
  const target = button(page, 'Select target')
  await expect(target).toHaveAccessibleDescription('World 1', ready)
  await page.reload()
  await expect(target).toHaveAccessibleDescription('World 1', ready)
  await page.reload()
  await expect(target).toHaveAccessibleDescription('World 1', ready)
  await expect(page).toHaveURL('/play')
  expect((await flightStorage(page, 'unknown'))?.slot).toEqual(older)
  expect((await flightStorage(page, 'sandbox'))?.slot).toEqual(newer)
  await page.goto('/')
  await page.goto('/play')
  await expect(target).toHaveAccessibleDescription('Moon', ready)
})

test('a new Earth flight retires a same-seed Load and keeps the menu seed private', async ({
  page,
}) => {
  test.setTimeout(180_000)
  await saveSandbox(page)
  await startFlight(page, 'sol', 73)
  await flights(page)
  const original = await autosaved(page, 'sol')
  await button(page, 'Load Exploration · Earth').click()
  await button(page, 'Load flight').click()
  await expect(page.locator('dialog.flight-menu')).toHaveCount(0, ready)
  await page.reload()
  await flights(page)
  await expect(page.locator('.flight-menu .current')).toContainText('Seed 73')
  await startFlight(page, 'sol', 73)
  await expect(page).toHaveURL('/play')
  expect(await page.evaluate(() => history.state.startCommit)).toBeUndefined()
  await page.reload()
  await expect(button(page, 'Continue Exploration · Earth')).toBeFocused(ready)
  expect((await flightStorage(page, 'sol'))?.slot).toEqual(original)
  await button(page, 'Start over…').click()
  await button(page, 'Start flight').click()
  await flights(page)
  await expect(page.locator('.flight-menu .current')).toContainText('Seed 73')
  await button(page, 'Return to flight').click()
  await button(page, 'Select target').click()
  await button(page, 'Mars').click()
  await expect
    .poll(() => flightStorage(page, 'sol'), ready)
    .toMatchObject({
      slot: { target: 'mars' },
      backup: original.digest,
    })
  await expect.poll(() => page.evaluate(() => history.state.pendingStart)).toBeUndefined()
  await expect(page).toHaveURL('/play')
})
