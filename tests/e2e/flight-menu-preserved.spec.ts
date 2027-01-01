import { expect, test, type Page } from '@playwright/test'
import type { MenuSample, Mode, PreservedPage } from '../../src/core/contracts'
import type * as Storage from '../../src/game/archiveStorage'
import type * as Originals from '../../src/game/archiveRecovery'
import type * as Preserved from '../../src/ui/flightMenuPreserved'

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

test('a short screen keeps the chosen survey and fingerprint together during keyboard export', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await list(page, 'unknown').press('Enter')
  const modal = dialog(page)
  await reply(page, {
    ...full,
    summaries: {
      [keys[0]!]: { preview: { location: 'Moon orbit', surveyed: 1 } },
      [keys[1]!]: { preview: { location: 'Landed on World 3 · Kepler', surveyed: 4 } },
    },
  })
  const rows = modal.locator('li')
  await expect(rows.first().locator('strong')).toHaveText('Moon orbit · 1 world surveyed')
  await expect(rows.first()).toContainText('Save date unavailable')
  await expect(rows.nth(2)).toContainText('Flight details unavailable')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  const selected = rows.nth(1)
  const button = selected.getByRole('button', {
    name: /Landed on World 3 · Kepler · 4 worlds surveyed/,
  })
  await expect(button).toBeFocused()
  await expect(button).toHaveAccessibleDescription('SHA-256 · ' + keys[1])
  await expect(selected.locator('strong')).toBeInViewport({ ratio: 1 })
  await expect(selected.locator('code')).toHaveText(keys[1]!)
  await expect(button).toBeInViewport({ ratio: 1 })
  await page.keyboard.press('Space')
  expect((await actions(page)).at(-1)).toEqual({
    type: 'exportPreserved',
    mode: 'unknown',
    fingerprint: keys[1],
  })
})

test('a page reads only matching display metadata for its visible fingerprints', async ({
  page,
}) => {
  const first = await page.evaluate(
    async (digests) => {
      const path = '/src/game/'
      const { connections, transact }: typeof Storage = await import(path + 'archiveStorage.ts')
      const { pageOriginals }: typeof Originals = await import(path + 'archiveRecovery.ts')
      const open = connections()
      const signal = new AbortController().signal
      const mode = 'unknown'
      const preview = { location: 'Moon orbit', surveyed: 2 }
      await transact(open, mode, signal, { create: true, write: true }, (_, store) => {
        for (const digest of digests) store.put('legacy', ['preserved', mode, digest])
        const add = (i: number, changes: object) => {
          const digest = digests[i]!
          store.put({ mode, digest, preview, ...changes }, ['preserved-info', mode, digest])
        }
        add(0, { savedAt: 1704000000000 })
        add(1, { savedAt: -1 })
        add(2, { digest: digests[1] })
        add(3, { mode: 'sol' })
        add(4, { preview: { ...preview, location: '<img>' } })
        add(5, { preview: { ...preview, surveyed: -1 } })
        add(16, {})
      })
      const reads: unknown[] = []
      const get = IDBObjectStore.prototype.get
      IDBObjectStore.prototype.get = function (key) {
        reads.push(key)
        return get.call(this, key)
      }
      try {
        return { page: await pageOriginals(open, mode, null, signal), reads }
      } finally {
        IDBObjectStore.prototype.get = get
      }
    },
    [...keys, finalKey],
  )
  expect(first.reads).toEqual(keys.map((digest) => ['preserved-info', 'unknown', digest]))
  const preview = { location: 'Moon orbit', surveyed: 2 }
  expect(first.page).toEqual({
    ...full,
    summaries: {
      [keys[0]!]: { preview, savedAt: 1704000000000 },
      [keys[1]!]: { preview },
    },
  })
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

test('preserved copies dialog names Account & saves when accounts are configured', async ({
  page,
}) => {
  await list(page, 'unknown').click()
  await expect(dialog(page)).toContainText('use Import & restore to open it.')
  await page.locator('.closePreserved').click()

  const text = await page.evaluate(async () => {
    const path = '/src/ui/flightMenuPreserved.ts'
    const mod: typeof Preserved = await import(path)
    const host = document.querySelector<HTMLDialogElement>('dialog.flight-menu')!
    const box = mod.preservedDialog(
      host,
      'sol',
      'Exploration · Earth',
      () => {},
      () => {},
      'Account & saves',
    )
    const copy = box.dialog.textContent ?? ''
    box.dispose()
    return copy
  })
  expect(text).toContain('use Account & saves to open it.')
  expect(text).not.toContain('Import & restore')
})
