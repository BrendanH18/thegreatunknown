import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { digest } from '../../tools/cloud/storage'
import { openReturn } from '../m4-flight/menu'
import { autosaved } from './flightAutosave'
import { flightStorage } from './flightStorage'
import { lowDetail } from './lowDetail'

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

async function freshOrbit(page: Page, loaded = false) {
  const tap = (name: string) => page.getByRole('button', { name, exact: true }).tap()
  await tap('Flights')
  await tap('Earth Return')
  if (loaded) await expect(page.locator('#return-transfer')).toContainText('Loaded flights')
  await tap('Fresh orbit')
  await expect(page.locator('#return-transfer')).toContainText('replaces any older backup')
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
  // A shared fragment alone cannot stand in for a confirmed menu choice.
  await page.goto('/')
  await page.goto('/play#fresh-orbit')
  await expect(page.getByRole('button', { name: 'Select target' })).toHaveAccessibleDescription(
    'Moon',
    { timeout: 60_000 },
  )
  await freshOrbit(page, true)
  await expect(page).toHaveURL('/play')
  expect((await flightStorage(page, 'sol'))?.slot).toEqual(saved)
})

test('two confirmed Earth Return restarts keep the original survey exportable', async ({
  page,
}, info) => {
  test.setTimeout(240000)
  await lowDetail(page)
  const tap = (name: string) => page.getByRole('button', { name, exact: true }).tap()
  const storage = () => flightStorage(page, 'sol')
  const ready = { timeout: 60_000 }
  await page.goto('/play?mode=sol')
  await page.getByRole('button', { name: /^Scan/ }).tap(ready)
  await page.getByRole('button', { name: /^Collect/ }).tap(ready)
  await tap('Select target')
  await tap('Moon')
  await tap('Flights')
  await tap('New & saved flights')
  const survey = await autosaved(page, 'sol')
  expect(survey).toMatchObject({ surveys: 1, target: 'moon' })
  if (!survey.digest) throw new Error('Survey was not saved')
  let previous = survey
  for (const target of ['Mars', 'Venus']) {
    const before = await storage()
    await page.reload()
    await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', ready)
    await freshOrbit(page, true)
    await tap('Prepare return')
    await expect(page.locator('#return-transfer')).toHaveAttribute('data-phase', 'prepared', ready)
    await tap('Cancel')
    await expect(page.locator('#return-transfer')).toBeHidden()
    expect(await storage()).toEqual(before)
    await tap('Resume')
    await tap('Select target')
    await tap(target)
    await tap('Flights')
    await tap('New & saved flights')
    const saved = await autosaved(page, 'sol')
    expect(saved).toMatchObject({ surveys: 0, target: target.toLowerCase() })
    expect((await storage())?.backup).toBe(previous.digest)
    previous = saved
  }
  await tap('Preserved copies · Exploration · Earth')
  const preserved = page.locator('dialog.preserved')
  await expect(preserved.locator('code')).toHaveText(survey.digest, ready)
  await expect(preserved.locator('li strong')).toHaveText('Earth orbit · 1 world surveyed')
  await expect(preserved.locator('li')).toContainText(/Saved .+ at \d\d:\d\d/)
  const exportCopy = preserved.getByRole('button', { name: /^Export copy/ })
  await expect(exportCopy).toHaveAccessibleName(
    /^Export copy · Exploration · Earth · Earth orbit · 1 world surveyed · Saved /,
  )
  await expect(exportCopy).toHaveAccessibleDescription('SHA-256 · ' + survey.digest)
  if (process.env.RESUME_CAPTURE)
    await page.screenshot({
      path: process.env.RESUME_CAPTURE + '/' + info.project.name + '-earned-survey.png',
    })
  const download = page.waitForEvent('download')
  await exportCopy.tap()
  const exported = await readFile(await (await download).path())
  expect(digest(exported)).toBe(survey.digest)
  expect(JSON.parse(exported.toString()).record.voyage.snapshot.targetId).toBe('moon')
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
