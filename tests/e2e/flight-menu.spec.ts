import { expect, test, type Page } from '@playwright/test'
import type * as Flights from '../../src/ui/flightMenu'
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
// The fixture merges patches. An explicit undefined clears a previous value.
type Patch = Partial<Omit<MenuSample, 'recovery' | 'autosave'>> & {
  recovery?: MenuSample['recovery']
  autosave?: MenuSample['autosave']
}
const update = (page: Page, patch: Patch) =>
  page.evaluate((value) => window.flightMenu.update(value as Partial<MenuSample>), patch)
const saved = { mode: 'sol', revision: 5, seed: 3124099261, time: 21074220.5 } as const
const sandbox = { mode: 'sandbox', revision: 3, seed: 0, time: 0 } as const

test('load checks unsaved progress again on confirmation without waiting for a menu redraw', async ({
  page,
}) => {
  await page.goto(url)
  const review = page.getByRole('alertdialog')
  const load = button(page, 'Load flight')
  await button(page, 'Load Sandbox').click()
  await expect(review).not.toContainText('unsaved')
  await page.evaluate(() => window.flightMenu.setRisk('You’ll lose unsaved survey data.'))
  await load.click()
  await expect(review).toHaveAccessibleDescription(/lose unsaved survey data/)
  await expect(button(page, 'Cancel')).toBeFocused()
  expect(await actions(page)).toEqual([])
  await page.evaluate(() => window.flightMenu.setRisk(''))
  await load.click()
  await expect(review).not.toContainText('unsaved')
  await expect(button(page, 'Cancel')).toBeFocused()
  expect(await actions(page)).toEqual([])
  await load.click()
  expect(await actions(page)).toEqual([{ type: 'resumeVoyage', mode: 'sandbox' }])
})

test('save advice names the Autopilot button that the toolbar shows', async ({ page }) => {
  const advice = 'At hover, choose Autopilot → Climb to orbit → Engage instead'
  const nested = advice.replace('Autopilot', 'Maps → Autopilot')
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto(url)
  const review = page.getByRole('alertdialog')
  const menu = page.getByRole('dialog', { name: 'Flight menu' })
  await update(page, { autosave: advice, notice: advice })
  await page.evaluate((text) => window.flightMenu.setRisk(text), advice)
  await button(page, 'Load Sandbox').click()
  for (const [width, text] of [
    [1280, nested],
    [1440, advice],
    [1280, nested],
  ] as const) {
    await page.setViewportSize({ width, height: 720 })
    await expect(menu.locator('.autosave')).toHaveText(text)
    await expect(menu.locator('.notice')).toHaveText(text)
    await expect(review.locator('.risk')).toHaveText(text)
    await expect(review).toHaveAccessibleDescription(new RegExp('(^| )' + text))
  }
  // The new wording is not a new risk, so one more press still loads.
  await button(page, 'Load flight').click()
  expect(await actions(page)).toEqual([{ type: 'resumeVoyage', mode: 'sandbox' }])
})

test('autosave status stays separate from work, errors and load controls', async ({ page }) => {
  await page.goto(url)
  const menu = page.getByRole('dialog', { name: 'Flight menu' })
  const status = menu.locator('.autosave')
  const notice = menu.locator('.notice')
  await expect(status).toHaveRole('status')
  await expect(status).toBeHidden()
  await expect(menu).toContainText('Each Exploration start has its own autosave')
  await expect(
    menu.locator('button').filter({ hasText: /^(Save flight|Replace save|Save unavailable)$/ }),
  ).toHaveCount(0)
  await update(page, { autosave: 'Autosaved on this device', canListPreserved: true })
  await expect(status).toHaveText('Autosaved on this device')
  await expect(notice).toBeEmpty()
  await expect(button(page, 'Return to flight')).toBeFocused()
  await update(page, { busy: true })
  await expect(notice).toHaveText('Working…')
  await expect(status).toHaveText('Autosaved on this device')
  await update(page, {
    busy: false,
    canSave: false,
    autosave: 'Autosave paused <img src=x>',
    notice: 'Allow browser storage.',
  })
  await expect(status).toHaveText('Autosave paused <img src=x>')
  await expect(notice).toHaveText('Allow browser storage.')
  await expect(menu.locator('img')).toHaveCount(0)
  await expect(button(page, 'Load Exploration · Earth')).toBeEnabled()
  await expect(button(page, 'Export Exploration · Earth')).toBeEnabled()
  await update(page, { autosave: undefined })
  await expect(status).toBeHidden()
  await expect(notice).toHaveText('Allow browser storage.')
  expect(await actions(page)).toEqual([])
})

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
  await expect(button(page, 'Galaxy atlas')).toBeFocused()
  await button(page, 'Load Exploration · Earth').press('Enter')
  await expect(page.getByRole('alertdialog')).toHaveAccessibleDescription(/Save date unavailable/)
  await expect(page.getByRole('alertdialog')).not.toContainText(/Rev 5|J2000|21074220/)
  await expect(button(page, 'Cancel')).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(button(page, 'Load flight')).toBeFocused()
  await page.keyboard.down('Escape')
  await page.keyboard.down('Escape')
  await page.keyboard.up('Escape')
  await expect(button(page, 'Load Exploration · Earth')).toBeFocused()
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
    { canRecover: true },
  ] satisfies Partial<MenuSample>[]) {
    await button(page, 'Load Exploration · Earth').click()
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
      canRecover: false,
    })
  }
  await update(page, { slots: [saved, sandbox] })
  await button(page, 'Load Sandbox').click()
  await expect(page.getByRole('alertdialog')).toHaveAccessibleDescription(
    /You’ll leave Exploration · Earth\. These flights save separately\./,
  )
  await update(page, { slots: [saved, { ...sandbox, revision: 4 }] })
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await button(page, 'New flight').click()
  await page.getByRole('radio', { name: 'Sandbox', exact: true }).check()
  await button(page, /^Sandbox · Earth/).click()
  await update(page, { mode: 'unknown' })
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  expect(await actions(page)).toEqual([])
})

test('only reviewed loads dispatch and recoverable slots retain a local export', async ({
  page,
}) => {
  await page.goto(url)
  await expect(button(page, 'Load Exploration · The Great Unknown')).toBeHidden()
  await button(page, 'Load Exploration · Earth').click()
  await update(page, { slots: [{ ...saved }] })
  await button(page, 'Load flight').press('Space')
  await update(page, {
    slots: [],
    canTravel: false,
    notice: 'Load rejected <img src=x>. Export to keep a copy.',
  })
  await expect(page.locator('img')).toHaveCount(0)
  await expect(button(page, 'Galaxy atlas')).toBeDisabled()
  await expect(button(page, 'Load Exploration · Earth')).toBeDisabled()
  await button(page, 'Export Exploration · Earth').click()
  await update(page, { busy: true })
  await page.keyboard.press('Escape')
  await expect(page.locator('button:enabled')).toHaveCount(0)
  await update(page, {
    busy: false,
    canTravel: true,
    notice: '',
    slots: [{ mode: 'sol', revision: 0, time: null, seed: null }],
  })
  await expect(button(page, 'Load Exploration · Earth')).toBeHidden()
  await expect(button(page, 'Export Exploration · Earth')).toBeHidden()
  await page.evaluate(() => window.flightMenu.fail(true))
  await button(page, 'Galaxy atlas').click()
  await expect(page.locator('.notice')).toHaveText(/Request failed/)
  await page.evaluate(() => window.flightMenu.fail(false))
  await button(page, 'Galaxy atlas').click()
  expect(await actions(page)).toEqual([
    { type: 'resumeVoyage', mode: 'sol' },
    { type: 'backupVoyage', mode: 'sol' },
    { type: 'panel', panel: 'galaxy' },
  ])
})

test('two flight modes keep three save slots and show only the relevant starts', async ({
  page,
}) => {
  await page.goto(url)
  await expect(page.locator('[data-slot] strong')).toHaveText([
    'Exploration · Earth',
    'Exploration · The Great Unknown',
    'Sandbox',
  ])
  await expect(page.locator('[data-slot][aria-current]')).toHaveAttribute('data-slot', 'sol')
  const empty = page.locator('[data-slot=unknown]')
  await expect(empty.locator('.record')).toHaveText('No local save')
  await expect(empty.getByRole('button')).toHaveCount(0)
  await update(page, { mode: 'unknown', canListPreserved: true })
  await expect(empty).toHaveAttribute('aria-current', 'true')
  await expect(empty.getByRole('button')).toHaveText('Preserved copies')
  await expect(page.locator('[data-slot=sol]')).not.toHaveAttribute('aria-current')
  await button(page, 'New flight').click()
  const modes = page.getByRole('group', { name: 'Flight mode', exact: true })
  await expect(modes.getByRole('radio')).toHaveCount(2)
  const exploration = modes.getByRole('radio', { name: 'Exploration' })
  await expect(exploration).toBeChecked()
  const origins = page.getByRole('group', { name: 'Exploration starting point' })
  await expect(origins.getByRole('button')).toHaveCount(2)
  const orbits = page.getByRole('group', { name: 'Sandbox starting orbit' })
  await expect(orbits).toBeHidden()
  await exploration.press('ArrowRight')
  await expect(orbits).toBeVisible()
  await expect(origins).toBeHidden()
  await modes.getByRole('radio', { name: 'Sandbox' }).press('ArrowLeft')
  await expect(origins).toBeVisible()
  await expect(orbits).toBeHidden()
  expect(await actions(page)).toEqual([])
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
    /Seed 0.*new Exploration · The Great Unknown save.*You’ll leave Exploration · Earth\. These flights save separately\./,
  )
  await expect(page.getByRole('alertdialog')).not.toContainText(/backup|previous local save/i)
  await button(page, 'Cancel').click()
  await button(page, /^Earth\b/).click()
  await expect(page.getByRole('alertdialog')).toHaveAccessibleDescription(
    /Seed 0.*Replacing · Exploration · Earth.*first autosave moves this flight to backup.*ends your current flight.*Any previous local save could be lost/,
  )
  await expect(page.getByRole('alertdialog')).not.toContainText('save separately')
  await button(page, 'Start flight').click()
  await seed.fill('4294967295')
  await button(page, /The Great Unknown/).click()
  await button(page, 'Start flight').click()
  expect(await actions(page)).toEqual([
    { type: 'new', mode: 'sol', seed: 0 },
    { type: 'new', mode: 'unknown', seed: 4294967295 },
  ])
})

test('a new launch reviews the destination autosave again if it changes', async ({ page }) => {
  await page.goto(url)
  await button(page, 'New flight').click()
  await page.getByRole('radio', { name: 'Sandbox', exact: true }).check()
  await button(page, /^Sandbox · Earth/).click()
  await expect(page.getByRole('alertdialog')).toHaveAccessibleDescription(
    /Replacing · Sandbox.*Restore it from Saved flights/,
  )
  await update(page, { slots: [{ ...saved, revision: 6 }, sandbox] })
  await expect(button(page, 'Cancel')).toBeFocused()
  await update(page, { slots: [saved, { ...sandbox, revision: 4 }] })
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await expect(page.locator('.notice')).toContainText('Review again')
  await page.locator('.accept').evaluate((node: HTMLButtonElement) => node.click())
  expect(await actions(page)).toEqual([])
})

test('starting again after a loss still warns about the chosen autosave', async ({ page }) => {
  await page.goto(url + '?ended')
  await expect(button(page, 'Back')).toBeFocused()
  await expect(button(page, 'Galaxy atlas')).toHaveCount(0)
  await expect(button(page, 'New flight')).toHaveAttribute('aria-pressed', 'true')
  await button(page, /^Earth\b/).click()
  const review = page.getByRole('alertdialog')
  await expect(review).toHaveAccessibleDescription(/Replacing · Exploration · Earth/)
  await expect(review).not.toContainText('ends your current flight')
  await expect(button(page, 'Cancel')).toBeFocused()
  await button(page, 'Cancel').click()
  await button(page, /The Great Unknown/).click()
  await expect(review).not.toContainText('You’ll leave')
  await button(page, 'Cancel').click()
  await button(page, 'Saved flights').click()
  await expect(page.locator('[data-slot][aria-current]')).toHaveCount(0)
  await expect(button(page, 'Load Exploration · Earth')).toBeEnabled()
  expect(await actions(page)).toEqual([])
})

test.describe('touch preview', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('browsing a shared orbit leaves the existing Sandbox flight alone', async ({ page }) => {
    await page.goto(url + '?preview&safe')
    const autosave = 'Shared preview · Your Sandbox autosave is unchanged.'
    await update(page, { autosave, canListPreserved: true })
    const menu = page.getByRole('dialog', { name: 'Flight menu' })
    const status = menu.locator('.autosave')
    await expect(status).toHaveText(autosave)
    await expect(status).toBeInViewport({ ratio: 1 })
    await expect(menu.locator('.row[data-slot] .record')).toHaveCount(3)
    await expect(button(page, 'Copy link')).toBeEnabled()
    await expect(button(page, 'Export Sandbox')).toBeEnabled()
    await expect(menu.locator('[data-slot=sandbox] .record')).toContainText('Seed 0')
    await button(page, 'Load Sandbox').tap()
    await button(page, 'Cancel').tap()
    await button(page, 'Service').tap()
    await button(page, 'Refuel').tap()
    await expect(button(page, 'Confirm service')).toBeEnabled()
    await button(page, 'Cancel').tap()
    await page.setViewportSize({ width: 568, height: 320 })
    await button(page, 'Landing').tap()
    await button(page, 'Practice landing').tap()
    await expect(page.getByRole('alertdialog')).toContainText('Replacing · Sandbox')
    for (const name of ['Cancel', 'Start flight']) {
      await expect(button(page, name)).toBeInViewport({ ratio: 0.99 })
    }
    await button(page, 'Cancel').tap()
    await button(page, 'Saved flights').tap()
    await expect(status).toHaveText(autosave)
    expect(await page.evaluate(() => window.flightMenu.services)).toEqual([])
    expect(await actions(page)).toEqual([])
  })
})

test('keyboard orbit choices only affect confirmed Sandbox starts', async ({ page }) => {
  await page.goto(url)
  await button(page, 'New flight').click()
  await page.getByLabel('Seed', { exact: true }).fill('123')
  await page.getByRole('radio', { name: 'Sandbox', exact: true }).check()
  await button(page, /^Sandbox · Earth/).click()
  await button(page, 'Start flight').click()
  const earth = page.getByRole('radio', { name: 'Earth' })
  await earth.focus()
  await earth.press('ArrowRight')
  await expect(page.getByRole('radio', { name: 'Moon' })).toBeChecked()
  await button(page, /^Sandbox · Moon/).click()
  await button(page, 'Cancel').click()
  await expect(button(page, /^Sandbox · Moon/)).toBeFocused()
  await page.getByRole('radio', { name: 'Exploration' }).check()
  await button(page, /^Earth\b/).click()
  await button(page, 'Start flight').click()
  await page.getByRole('radio', { name: 'Sandbox', exact: true }).check()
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
  await expect(dialog).toContainText('Exploration · Earth · Seed 4294967295')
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
  await expect(button(page, 'Load Exploration · Earth')).toBeHidden()
  await expect(button(page, 'Export Exploration · Earth')).toBeEnabled()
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

test('the crash card only recommends progress from the flight that ended', async ({ page }) => {
  await page.goto(url)
  const card = await page.evaluateHandle(async () => {
    const path = '/src/ui/flightMenu.ts'
    const { createFlightEnd }: typeof Flights = await import(path)
    return createFlightEnd(
      document.body,
      'Hard landing',
      'Moon',
      0,
      'sandbox',
      { retry() {}, recover() {}, load() {}, start() {} },
      undefined,
      (slot) => slot.seed === 2,
    )
  })
  const end = page.getByRole('dialog', { name: 'Flight ended' })
  const primary = end.locator('button.primary')
  const empty = { mode: 'sandbox', revision: 0, time: null, seed: null } as const
  const earth = { ...saved, seed: 2 }
  await card.evaluate(
    (card, earth) => card.update([earth], false, 'Some saves are unavailable.'),
    earth,
  )
  await expect(primary).toHaveCount(0)
  const retry = end.getByRole('button', { name: 'Try again' })
  await retry.focus()
  await card.evaluate(
    (card, slots) => card.update(slots, false, '', { mode: 'sol' }),
    [empty, earth],
  )
  await expect(primary).toHaveText('Try again')
  await expect(end.getByRole('button').first()).toHaveText('Try again')
  await expect(retry).toBeFocused()
  // A press and a failed restart both bring a notice. Neither moves the button.
  for (const [busy, notice] of [
    [true, 'Preparing flight…'],
    [false, 'Could not restart. Try again or choose a new flight.'],
  ] as const) {
    await card.evaluate(
      (card, [slots, busy, notice]) => card.update(slots, busy, notice, { mode: 'sol' }),
      [[empty, earth], busy, notice] as const,
    )
    await expect(primary).toHaveText('Try again')
    await expect(end.getByRole('button').first()).toHaveText('Try again')
  }
  await card.evaluate(
    (card, slots) => card.update(slots, false, '', { mode: 'sandbox' }),
    [empty, earth],
  )
  await expect(primary).toHaveAccessibleName('Recover')
  await card.evaluate(
    (card, slots) => card.update(slots, false, '', { mode: 'sol' }),
    [earth, sandbox],
  )
  await expect(primary).toHaveText('Load save')
  const choice = end.getByRole('combobox', { name: 'Saved flight' })
  await choice.selectOption('sol')
  await expect(primary).toHaveCount(0)
  await choice.selectOption('sandbox')
  await expect(primary).toHaveText('Load save')
  await card.evaluate((card, slot) => card.update([slot], false, ''), { ...sandbox, seed: 2 })
  await expect(primary).toHaveText('Load earlier checkpoint')
  await card.evaluate((card) => card.dispose())
})

test('flight ended retry note describes a landing retry when provided and keeps save note accurate', async ({
  page,
}) => {
  await page.goto(url)
  const notes = await page.evaluate(async () => {
    const path = '/src/ui/flightMenu.ts'
    const { createFlightEnd }: typeof Flights = await import(path)
    const end = createFlightEnd(
      document.body,
      'Hard landing',
      'Earth',
      0,
      'sandbox',
      { retry() {}, load() {}, start() {} },
      undefined,
      undefined,
      'Restart above the same Earth landing site with a fresh ship and journal.',
    )
    const note = document.querySelector<HTMLElement>('#retry-note')!
    end.update([], false, '')
    const withoutSave = note.innerText.trim()
    end.update([{ mode: 'sandbox', revision: 1, seed: 1, time: 0 }], false, '')
    const withSave = note.innerText.trim()
    end.dispose()
    return { withoutSave, withSave }
  })
  expect(notes.withoutSave).toBe(
    'Restart above the same Earth landing site with a fresh ship and journal.',
  )
  expect(notes.withSave).toContain(
    'Restart above the same Earth landing site with a fresh ship and journal.',
  )
  expect(notes.withSave).toContain(
    'Restore previous local save keeps the flight before your first retry.',
  )
})
