import { expect, test, type Page } from '@playwright/test'
import type { MenuSample, Mode, PreservedPage } from '../../src/core/contracts'

const url = 'http://127.0.0.1:5173/tools/flight-menu/'
const keys = Array.from({ length: 16 }, (_, i) => i.toString(16).repeat(63) + '0')
const cursor = keys[15]!
const finalKey = 'f'.repeat(64)
const full: PreservedPage = { mode: 'unknown', fingerprints: keys, next: cursor }
const final: PreservedPage = { mode: 'unknown', fingerprints: [finalKey], next: null }
const list = (page: Page, mode: Mode) => page.locator(`[data-slot="${mode}"] .listPreserved`)
const dialog = (page: Page) => page.locator('dialog.preserved[open]')
const actions = (page: Page) => page.evaluate(() => window.flightMenu.actions)
type Patch = Partial<Omit<MenuSample, 'preserved' | 'recovery'>> & {
  preserved?: MenuSample['preserved']
  recovery?: MenuSample['recovery']
}
const update = (page: Page, patch: Patch) =>
  page.evaluate((p) => window.flightMenu.update(p as Partial<MenuSample>), patch)
const busy = (page: Page) => update(page, { busy: true, preserved: undefined, notice: '' })
async function reply(page: Page, preserved: PreservedPage | undefined, notice = '') {
  await busy(page)
  await update(page, { busy: false, preserved, notice })
}
test.beforeEach(async ({ page }) => {
  await page.goto(url)
  await expect(page.locator('.listPreserved:visible')).toHaveCount(0)
  await update(page, { canListPreserved: true })
})

test('keyboard paging in an empty mode exports exactly the displayed key and mode', async ({
  page,
}) => {
  const source = list(page, 'unknown')
  const modal = dialog(page)
  await expect(
    page.getByRole('button', { name: 'Export Exploration · The Great Unknown' }),
  ).toBeHidden()
  await source.press('Enter')
  await expect(modal).toHaveAccessibleName('Preserved copies · Exploration · The Great Unknown')
  await expect(modal).toContainText('separate from the previous local save')
  await expect(modal.locator('.closePreserved')).toBeFocused()
  await reply(page, full)
  await expect(modal.locator('code')).toHaveText(keys)
  const old = await modal.locator('.exportPreserved').first().elementHandle()
  await page.keyboard.press('Shift+Tab')
  await expect(modal.locator('.nextPreserved')).toBeFocused()
  await page.keyboard.down('Enter')
  await page.keyboard.down('Enter')
  await page.keyboard.up('Enter')
  await busy(page)
  await expect(modal.locator('button:enabled')).toHaveCount(1)
  await update(page, { busy: false, preserved: final })
  await expect(modal.locator('code')).toHaveText(finalKey)
  await expect(modal).toContainText('Page 2 · 1 copy · End of list')
  await expect(modal.locator('.nextPreserved')).toHaveCount(0)
  await old!.evaluate((el) => (el as HTMLButtonElement).click())
  await old!.dispose()
  await page.keyboard.press('Tab')
  await expect(modal.locator('.exportPreserved')).toBeFocused()
  await page.keyboard.press('Space')
  await reply(page, final, 'Export failed <img src=x>')
  await expect(modal).toContainText('Export failed <img src=x>')
  await expect(page.locator('img')).toHaveCount(0)
  await modal.locator('.restartPreserved').click()
  await reply(page, full)
  await expect(modal).toContainText('Page 1 · 16 copies')
  await page.keyboard.press('Escape')
  await update(page, { preserved: undefined })
  await expect(source).toBeFocused()
  await expect(page.locator('.prepareRecovery:visible')).toHaveCount(0)
  expect(await actions(page)).toEqual([
    { type: 'listPreserved', mode: 'unknown', after: null },
    { type: 'listPreserved', mode: 'unknown', after: cursor },
    { type: 'exportPreserved', mode: 'unknown', fingerprint: finalKey },
    { type: 'listPreserved', mode: 'unknown', after: null },
    { type: 'panel', panel: 'menu' },
  ])
})

test('close invalidates a busy request, an old mode and a superseded page', async ({ page }) => {
  await list(page, 'sol').click()
  await busy(page)
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toHaveCount(0)
  await update(page, { busy: false, preserved: undefined })
  await expect(list(page, 'sol')).toBeFocused()
  await update(page, { preserved: { ...final, mode: 'sol' } })
  await expect(dialog(page)).toHaveCount(0)
  await list(page, 'sandbox').click()
  await reply(page, { ...final, mode: 'sol' })
  await expect(dialog(page)).toContainText('Cannot verify')
  await expect(page.locator('.exportPreserved')).toHaveCount(0)
  await page.locator('.restartPreserved').click()
  await reply(page, { ...final, mode: 'sandbox' })
  const old = await page.locator('.exportPreserved').elementHandle()
  await update(page, { preserved: full })
  await expect(page.locator('.exportPreserved')).toHaveCount(0)
  await old!.evaluate((el) => (el as HTMLButtonElement).click())
  await old!.dispose()
  await update(page, { canListPreserved: false })
  await expect(dialog(page)).toHaveCount(0)
  expect(await actions(page)).toEqual([
    { type: 'listPreserved', mode: 'sol', after: null },
    { type: 'panel', panel: 'menu' },
    { type: 'listPreserved', mode: 'sandbox', after: null },
    { type: 'listPreserved', mode: 'sandbox', after: null },
  ])
})

test('denial, empty results, disposal and retry never turn an export into recovery', async ({
  page,
}) => {
  await page.evaluate(() => window.flightMenu.fail(true))
  await list(page, 'sol').click()
  await expect(dialog(page)).toContainText('Request failed')
  await page.evaluate(() => window.flightMenu.fail(false))
  await page.locator('.restartPreserved').click()
  await reply(page, undefined, 'Storage blocked')
  await expect(dialog(page)).toContainText('Storage blocked')
  await page.locator('.restartPreserved').click()
  await reply(page, { mode: 'sol', fingerprints: [], next: null })
  await expect(dialog(page)).toContainText('No preserved copies')
  await expect(dialog(page).locator('.exportPreserved')).toHaveCount(0)
  await page.locator('.closePreserved').click()
  await update(page, { preserved: undefined })
  await page.getByRole('button', { name: 'Export Exploration · Earth' }).click()
  await list(page, 'sol').click()
  await reply(page, { ...final, mode: 'sol' })
  await page.locator('.exportPreserved').click()
  await reply(page, undefined, 'Copy no longer exists.')
  await expect(dialog(page)).toContainText('Copy no longer exists.')
  await expect(page.locator('.prepareRecovery:visible')).toHaveCount(0)
  await page.evaluate(() => window.flightMenu.dispose())
  await expect(page.locator('dialog')).toHaveCount(0)
  expect(await actions(page)).toEqual([
    { type: 'listPreserved', mode: 'sol', after: null },
    { type: 'listPreserved', mode: 'sol', after: null },
    { type: 'panel', panel: 'menu' },
    { type: 'backupVoyage', mode: 'sol' },
    { type: 'listPreserved', mode: 'sol', after: null },
    { type: 'exportPreserved', mode: 'sol', fingerprint: finalKey },
  ])
})

test('only a live row can export, even across a hidden page and a flight change', async ({
  page,
}) => {
  await list(page, 'unknown').click()
  await reply(page, full)
  const previous = await page.locator('.exportPreserved').nth(7).elementHandle()
  await page.locator('.exportPreserved').nth(7).press('Enter')
  await busy(page)
  await update(page, { busy: false, preserved: { ...full, next: null } })
  await expect(dialog(page)).toContainText('Cannot verify')
  await expect(page.locator('.exportPreserved')).toHaveCount(0)
  await page.locator('.restartPreserved').click()
  await reply(page, full)
  await previous!.evaluate((el) => (el as HTMLButtonElement).click())
  await previous!.dispose()
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true })
    document.dispatchEvent(new Event('visibilitychange'))
    Reflect.deleteProperty(document, 'hidden')
  })
  await expect(dialog(page)).toHaveCount(0)
  await update(page, { preserved: undefined })
  await list(page, 'unknown').click()
  await busy(page)
  await update(page, { mode: 'sandbox', busy: false, preserved: full })
  await expect(dialog(page)).toHaveCount(0)
  expect(await actions(page)).toEqual([
    { type: 'listPreserved', mode: 'unknown', after: null },
    { type: 'exportPreserved', mode: 'unknown', fingerprint: keys[7] },
    { type: 'listPreserved', mode: 'unknown', after: null },
    { type: 'panel', panel: 'menu' },
    { type: 'listPreserved', mode: 'unknown', after: null },
  ])
})

test('current recovery and preserved copies cannot activate each other', async ({ page }) => {
  await update(page, { canRecover: true })
  const review = page.locator('[data-slot=sol] .prepareRecovery')
  await list(page, 'unknown').click()
  await reply(page, full)
  await review.evaluate((el) => (el as HTMLButtonElement).click())
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await page.locator('.closePreserved').click()
  await update(page, { preserved: undefined })
  await review.click()
  await update(page, { recovery: { mode: 'sol', bytes: 32, fingerprint: finalKey } })
  await list(page, 'unknown').evaluate((el) => (el as HTMLButtonElement).click())
  await expect(dialog(page)).toHaveCount(0)
  await page.keyboard.press('Escape')
  await update(page, { recovery: undefined })
  await expect(review).toBeFocused()
  expect(await actions(page)).toEqual([
    { type: 'listPreserved', mode: 'unknown', after: null },
    { type: 'panel', panel: 'menu' },
    { type: 'prepareRecovery', mode: 'sol' },
    { type: 'panel', panel: 'menu' },
  ])
})
