import { expect, test, type Page } from '@playwright/test'
import type { MenuSample } from '../../src/core/contracts'
import type { MenuFixture } from '../../tools/flight-menu/fixture'

declare global {
  interface Window {
    flightMenu: MenuFixture
  }
}

const url = 'http://127.0.0.1:5173/tools/flight-menu/'
const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' })
const actions = (page: Page) => page.evaluate(() => window.flightMenu.actions)
// The fixture merges patches. An explicit undefined removes an earlier offer.
type Patch = Partial<Omit<MenuSample, 'recovery'>> & { recovery?: MenuSample['recovery'] }
const update = (page: Page, patch: Patch) =>
  page.evaluate((value) => window.flightMenu.update(value as Partial<MenuSample>), patch)
const saved = { mode: 'sol', revision: 5, seed: 3124099261, time: 21074220.5 } as const

test('modal releases captured flight drag and keys, cycles focus and dismisses in order', async ({
  page,
}) => {
  await page.goto(url + '?wait')
  await page.mouse.move(30, 30)
  await page.mouse.down()
  await page.keyboard.down('w')
  expect(await page.evaluate(() => window.flightMenu.input())).toMatchObject({
    dragging: true,
    keys: 1,
  })
  await page.evaluate(() => window.flightMenu.open())
  expect(await page.evaluate(() => window.flightMenu.input())).toMatchObject({
    dragging: false,
    keys: 0,
  })
  await page.mouse.move(120, 80)
  await page.mouse.up()
  await page.keyboard.up('w')
  const back = button(page, 'Return to flight')
  await expect(back).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(button(page, 'Export Sandbox')).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(back).toBeFocused()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('alertdialog')).toHaveAccessibleDescription(/Save date unavailable/)
  await expect(page.getByRole('alertdialog')).not.toContainText(/Rev 5|J2000|21074220/)
  await expect(button(page, 'Cancel')).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(button(page, 'Replace save')).toBeFocused()
  await page.keyboard.down('Escape')
  await page.keyboard.down('Escape')
  await page.keyboard.up('Escape')
  await expect(button(page, 'Save flight')).toBeFocused()
  expect(await actions(page)).toEqual([])
  await page.keyboard.press('Escape')
  expect(await actions(page)).toEqual([{ type: 'panel', panel: 'flight' }])
  await button(page, 'Load Sandbox').click()
  await page.evaluate(() => {
    const detached = document.querySelector<HTMLButtonElement>('.accept')!
    window.flightMenu.dispose()
    window.flightMenu.dispose()
    window.flightMenu.update({ busy: true })
    detached.click()
  })
  await expect(page.locator('dialog')).toHaveCount(0)
  await expect(page.locator('#space')).toBeFocused()
  await page.keyboard.press('v')
  expect(await actions(page)).toEqual([{ type: 'panel', panel: 'flight' }, { type: 'cycleView' }])
})

test('a live slot or active flight change invalidates confirmation even with the same revision', async ({
  page,
}) => {
  await page.goto(url)
  for (const patch of [
    { slots: [{ ...saved, revision: 6 }] },
    { slots: [{ ...saved, seed: 0 }] },
    { slots: [{ ...saved, time: 0 }] },
    { slots: [] },
    { mode: 'sandbox' },
    { seed: 0 },
    { busy: true },
    { canSave: false },
  ] satisfies Partial<MenuSample>[]) {
    await button(page, 'Save flight').click()
    await expect(button(page, 'Cancel')).toBeFocused()
    await update(page, patch)
    await expect(page.getByRole('alertdialog')).toHaveCount(0)
    await expect(page.locator('.notice')).toContainText('Review again')
    await page.locator('.accept').evaluate((node: HTMLButtonElement) => node.click())
    await update(page, {
      mode: 'sol',
      seed: 4294967295,
      slots: [saved],
      busy: false,
      canSave: true,
    })
  }
  await button(page, 'Load Sol Campaign').click()
  await update(page, { slots: [{ ...saved, revision: 7 }] })
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await button(page, 'New flight').click()
  await button(page, /Sandbox/).click()
  await update(page, { mode: 'unknown' })
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  expect(await actions(page)).toEqual([])
})

test('only reviewed replacements dispatch and recoverable slots retain a local export', async ({
  page,
}) => {
  await page.goto(url)
  await expect(button(page, 'Load The Great Unknown')).toBeDisabled()
  await button(page, 'Save flight').click()
  await update(page, { slots: [{ ...saved }] })
  await button(page, 'Replace save').click()
  await button(page, 'Load Sol Campaign').click()
  await button(page, 'Load flight').press('Space')
  await update(page, {
    slots: [],
    canTravel: false,
    notice: 'Save rejected <img src=x>. Export to keep a copy.',
  })
  await expect(page.locator('img')).toHaveCount(0)
  await expect(button(page, 'Galaxy atlas')).toBeDisabled()
  await expect(button(page, 'Save unavailable')).toBeDisabled()
  await expect(button(page, 'Load Sol Campaign')).toBeDisabled()
  await button(page, 'Export Sol Campaign').click()
  await update(page, { busy: true })
  await page.keyboard.press('Escape')
  await expect(page.locator('button:enabled')).toHaveCount(0)
  await update(page, {
    busy: false,
    canTravel: true,
    notice: '',
    slots: [{ mode: 'sol', revision: 0, time: null, seed: null }],
  })
  await button(page, 'Save flight').click()
  await page.evaluate(() => window.flightMenu.fail(true))
  await button(page, 'Galaxy atlas').click()
  await expect(page.locator('.notice')).toHaveText(/Request failed/)
  await page.evaluate(() => window.flightMenu.fail(false))
  await button(page, 'Galaxy atlas').click()
  expect(await actions(page)).toEqual([
    { type: 'save' },
    { type: 'resumeVoyage', mode: 'sol' },
    { type: 'backupVoyage', mode: 'sol' },
    { type: 'save' },
    { type: 'panel', panel: 'galaxy' },
  ])
})

test('new flights use only exact uint32 decimal seeds and explicit approval', async ({ page }) => {
  await page.goto(url)
  await button(page, 'New flight').click()
  const seed = page.getByLabel('Seed', { exact: true })
  await expect(seed).toHaveValue('4294967295')
  for (const bad of ['', '0x10', '1e3', '-1', '1.2', '4294967296', '42949672950']) {
    await seed.fill(bad)
    await expect(button(page, /The Great Unknown/)).toBeDisabled()
    await expect(seed).toHaveAttribute('aria-invalid', 'true')
  }
  await button(page, 'Reroll seed').click()
  await expect(seed).toHaveValue(/^\d{1,10}$/)
  await seed.fill('0')
  await update(page, { notice: 'Storage offline' })
  await button(page, /The Great Unknown/).click()
  await expect(page.getByRole('alertdialog')).toHaveAccessibleDescription(
    /Seed 0.*unsaved progress/,
  )
  await button(page, 'Cancel').click()
  await button(page, /Sol Campaign/).click()
  await button(page, 'Start flight').click()
  await seed.fill('4294967295')
  await button(page, /The Great Unknown/).click()
  await button(page, 'Start flight').click()
  expect(await actions(page)).toEqual([
    { type: 'new', mode: 'sol', seed: 0 },
    { type: 'new', mode: 'unknown', seed: 4294967295 },
  ])
})

test('keyboard orbit choices only affect confirmed Sandbox starts', async ({ page }) => {
  await page.goto(url)
  await button(page, 'New flight').click()
  await page.getByLabel('Seed', { exact: true }).fill('123')
  await button(page, /^Sandbox · Earth/).click()
  await button(page, 'Start flight').click()
  const earth = page.getByRole('radio', { name: 'Earth' })
  await earth.focus()
  await earth.press('ArrowRight')
  await expect(page.getByRole('radio', { name: 'Moon' })).toBeChecked()
  await button(page, /^Sandbox · Moon/).click()
  await button(page, 'Cancel').click()
  await expect(button(page, /^Sandbox · Moon/)).toBeFocused()
  await button(page, /Sol Campaign/).click()
  await button(page, 'Start flight').click()
  await button(page, /^Sandbox · Moon/).click()
  await button(page, 'Start flight').click()
  expect(await actions(page)).toEqual([
    { type: 'new', mode: 'sandbox', seed: 123 },
    { type: 'new', mode: 'sol', seed: 123 },
    { type: 'new', mode: 'sandbox', seed: 123, orbit: 'moon' },
  ])
})

const offer = { mode: 'sol', bytes: 1234567, fingerprint: '0123456789abcdef'.repeat(4) } as const
const prepare = { type: 'prepareRecovery', mode: 'sol' }
const cancelled = { type: 'panel', panel: 'menu' }

async function startReview(page: Page) {
  await button(page, 'Review recovery').press('Enter')
  await update(page, { busy: true, canRecover: false, canSave: false, canTravel: false })
  await expect(page.locator('button:enabled')).toHaveCount(0)
  await update(page, {
    busy: false,
    canRecover: true,
    canSave: true,
    canTravel: true,
    recovery: offer,
  })
  const dialog = page.getByRole('alertdialog')
  await expect(dialog).toHaveAccessibleName('Recover unreadable save?')
  await expect(dialog).toContainText('Sol Campaign · Seed 4294967295')
  await expect(dialog).toContainText('1234567 bytes')
  await expect(dialog.locator('code')).toHaveText(offer.fingerprint)
  await expect(button(page, 'Cancel')).toBeFocused()
}

test('a damaged active slot needs its own review for every cancel, export and confirmation', async ({
  page,
}) => {
  await page.goto(url)
  await expect(button(page, 'Review recovery')).toHaveCount(0)
  await update(page, { canRecover: true })
  await expect(button(page, 'Save unavailable')).toBeDisabled()
  await expect(button(page, 'Load Sandbox')).toBeEnabled()
  await startReview(page)
  await page.keyboard.down('Escape')
  await page.keyboard.down('Escape')
  await page.keyboard.up('Escape')
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await update(page, { recovery: undefined })
  await expect(button(page, 'Review recovery')).toBeFocused()
  await startReview(page)
  await page.keyboard.press('Tab')
  await expect(button(page, 'Export damaged save')).toBeFocused()
  await page.keyboard.press('Enter')
  await update(page, { recovery: undefined })
  await startReview(page)
  await page.keyboard.press('Shift+Tab')
  await expect(button(page, 'Preserve and replace')).toBeFocused()
  await page.keyboard.down('Enter')
  await page.keyboard.down('Enter')
  await page.keyboard.up('Enter')
  await update(page, { notice: 'Still processing', recovery: { ...offer } })
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  expect(await actions(page)).toEqual([
    prepare,
    cancelled,
    prepare,
    { type: 'backupVoyage', mode: 'sol' },
    prepare,
    { type: 'recoverVoyage', mode: 'sol', fingerprint: offer.fingerprint },
  ])
})

test('stale dialogs and late gestures never replace a slot', async ({ page }) => {
  await page.goto(url)
  for (const patch of [
    { seed: 0 },
    { mode: 'unknown' },
    { canRecover: false },
    { canTravel: false },
    { canSave: false },
    { busy: true },
    { slots: [] },
    { slots: [{ ...saved, time: 0 }] },
    { slots: [{ ...saved, seed: 1 }] },
    { slots: [{ ...saved, revision: 6 }] },
    { recovery: { ...offer, bytes: 1 } },
    { recovery: { ...offer, fingerprint: 'e'.repeat(64) } },
    { recovery: { ...offer, mode: 'unknown' } },
  ] satisfies Partial<MenuSample>[]) {
    await update(page, {
      mode: 'sol',
      seed: 4294967295,
      canRecover: true,
      canTravel: true,
      canSave: true,
      busy: false,
      recovery: undefined,
    })
    await update(page, { slots: [saved] })
    await startReview(page)
    const old = await page.locator('.recovery .accept').elementHandle()
    await update(page, patch)
    await expect(page.getByRole('alertdialog')).toHaveCount(0)
    await expect(page.locator('.notice')).toContainText('Review again')
    await old!.evaluate((el) => (el as HTMLButtonElement).click())
    await old!.dispose()
  }
  expect((await actions(page)).every((a) => a.type === 'prepareRecovery')).toBe(true)
})

test('a failed request or unsolicited offer never opens review', async ({ page }) => {
  await page.goto(url)
  await update(page, { slots: [], notice: 'Quota exceeded' })
  await expect(button(page, 'Review recovery')).toHaveCount(0)
  await update(page, { canRecover: true, recovery: offer })
  await expect(button(page, 'Review recovery')).toBeDisabled()
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await update(page, { recovery: undefined })
  await page.evaluate(() => window.flightMenu.fail(true))
  await button(page, 'Review recovery').click()
  await expect(page.locator('.notice')).toContainText('Request failed')
  await page.evaluate(() => window.flightMenu.fail(false))
  await button(page, 'Review recovery').click()
  await update(page, { recovery: { ...offer, fingerprint: '<img src=x>' }, notice: '<img src=x>' })
  await expect(page.locator('img')).toHaveCount(0)
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  expect(await actions(page)).toEqual([prepare])
})

test('retire a changed request, a hidden review and a disposed dialog', async ({ page }) => {
  await page.goto(url)
  await update(page, { canRecover: true })
  await button(page, 'Review recovery').click()
  await update(page, { busy: true, slots: [] })
  await update(page, { busy: false, recovery: offer })
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await update(page, { recovery: undefined })
  await startReview(page)
  const old = await page.locator('.recovery .accept').elementHandle()
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true })
    document.dispatchEvent(new Event('visibilitychange'))
    Reflect.deleteProperty(document, 'hidden')
  })
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await update(page, { recovery: undefined })
  await startReview(page)
  await old!.evaluate((el) => (el as HTMLButtonElement).click())
  await old!.dispose()
  await expect(button(page, 'Cancel')).toBeFocused()
  await page.evaluate(() => window.flightMenu.dispose())
  await expect(page.locator('dialog')).toHaveCount(0)
  expect(await actions(page)).toEqual([prepare, prepare, cancelled, prepare])
})
