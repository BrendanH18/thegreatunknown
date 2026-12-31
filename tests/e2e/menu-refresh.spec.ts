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

for (const [query, consent, remaining] of [
  ['seed=42&body=moon', '', ''],
  ['observatory=sun', 'Fly here', ''],
  ['seed=42&body=unknown', 'Start Earth orbit', ''],
  [
    'seed=42&body=moon&lat=0&lon=0&unknown_tag=chat#pilot',
    'Start Earth orbit',
    '?unknown_tag=chat#pilot',
  ],
] as const) {
  test('Load and autosave Earth after previewing ' + query, async ({ page }) => {
    test.setTimeout(150_000)
    await open(page)
    const target = button(page, 'Select target')
    await target.click()
    await button(page, 'Venus').click()
    await flights(page)
    const original = await autosaved(page, 'sol')
    // A tagged preview must keep the chosen Earth even when another save is newer.
    const sandbox = remaining ? await saveSandbox(page) : undefined
    const preview = '/play?' + query
    await page.goto(preview)
    if (query === 'observatory=sun') {
      await expect(page.getByRole('dialog', { name: 'Observatory', exact: true })).toHaveAttribute(
        'data-phase',
        'ready',
        ready,
      )
      await page.keyboard.press('Escape')
    }
    if (consent) await button(page, consent).click(ready)
    await flights(page)
    const load = button(page, 'Load Exploration · Earth')
    await load.click()
    await button(page, 'Cancel').click()
    await expect(page).toHaveURL(preview)
    expect((await flightStorage(page, 'sol'))?.slot).toEqual(original)
    await load.click()
    await button(page, 'Load flight').click()
    await expect(target).toHaveAccessibleDescription('Venus', ready)
    if (!consent || remaining) {
      await page.reload()
      await expect(page).toHaveURL('/play' + remaining)
      await expect(target).toHaveAccessibleDescription('Venus', ready)
      expect((await flightStorage(page, 'sol'))?.slot).toEqual(original)
    }
    await target.click()
    await button(page, 'Mars').click()
    await flights(page)
    const updated = await autosaved(page, 'sol')
    expect(updated.target).toBe('mars')
    expect((await flightStorage(page, 'sandbox'))?.slot.digest).toBe(sandbox?.digest)
    await page.reload()
    await expect(page).toHaveURL('/play' + remaining)
    await expect(target).toHaveAccessibleDescription('Mars', ready)
    expect((await flightStorage(page, 'sol'))?.slot).toEqual(updated)
    if (remaining && process.env.RESUME_CAPTURE)
      await page.screenshot({
        path: process.env.RESUME_CAPTURE + '/' + test.info().project.name + '-earth.png',
      })
  })
}

test('New flight from a shared orbit checks an occupied slot again on refresh', async ({
  page,
}) => {
  test.setTimeout(120_000)
  await open(page, '/play?mode=unknown&galaxy=7')
  await flights(page)
  const original = await autosaved(page, 'unknown')
  await page.goto('/play?seed=42&body=moon#pilot')
  await flights(page)
  await startFlight(page, 'unknown', 42)
  await expect(button(page, 'Select target')).toHaveAccessibleDescription('World 1', ready)
  await page.reload()
  await expect(page).toHaveURL('/play#pilot')
  await expect(button(page, 'Continue ' + unknown)).toBeFocused(ready)
  await button(page, 'Start over…').click()
  await expect(page.locator('#status')).toContainText('Seed 42')
  expect((await flightStorage(page, 'unknown'))?.slot).toEqual(original)
  expect((await flightStorage(page, 'sandbox'))?.slot.digest).toBeUndefined()
})

test('a jump from a shared Sandbox saves the arrival and subsequent service', async ({ page }) => {
  test.setTimeout(150_000)
  const preview = '/play?seed=42&body=moon#pilot'
  await open(page, preview)
  await page.keyboard.press('g')
  await page.locator('.results button[data-id="hyg/16496"]').click(ready)
  await button(page, 'Review jump').click()
  await expect(page).toHaveURL(preview)
  expect((await flightStorage(page, 'sandbox'))?.slot.digest).toBeUndefined()
  await button(page, 'Confirm jump').click()
  await expect(page.locator('.tgu:visible .mass')).not.toHaveText('18000 kg', ready)
  await flights(page)
  const arrival = await autosaved(page, 'sandbox')
  expect(arrival.system).toBe('hyg/16496')
  expect(arrival.fuel).toBeLessThan(18000)
  await expect(page).toHaveURL('/play#pilot')
  await button(page, 'Service').click()
  await button(page, 'Refuel').click()
  await button(page, 'Confirm service').click()
  await expect(page.locator('dialog.flight-menu')).toHaveCount(0, ready)
  await flights(page)
  const serviced = await autosaved(page, 'sandbox')
  expect(serviced).toMatchObject({ system: 'hyg/16496', fuel: 18000 })
  await page.reload()
  await expect(page).toHaveURL('/play#pilot')
  await flights(page)
  expect(await autosaved(page, 'sandbox')).toEqual(serviced)
})
