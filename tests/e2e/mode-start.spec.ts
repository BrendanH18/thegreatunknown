import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { playerSelection } from '../../src/core/cloudProtocol.ts'
import type { FlightRecord } from '../../src/core/contracts'
import { issuer } from '../cloudFixture.ts'
import { autosaved, loadableSlot, savedTime } from './flightAutosave'
import { flightStorage } from './flightStorage'
import { lowDetail } from './lowDetail'
import { resume } from './resumeGuest'
import { testPilot } from './testPilot.ts'

const ready = { timeout: 60_000 }
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const tutorial = 'Learn the controls at Earth'
const names = { unknown: 'The Great Unknown', sandbox: 'Sandbox' }
const unknownFlight = 'Exploration · The Great Unknown'

test.use({ hasTouch: async ({ browserName }, use) => use(browserName === 'webkit') })
test.beforeEach(async ({ page, browserName }) => {
  test.setTimeout(150_000)
  await page.setViewportSize(
    browserName === 'webkit' ? { width: 390, height: 844 } : { width: 1120, height: 750 },
  )
})

async function activeFlight(page: Page, name: string, seed = 1) {
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', ready)
  if (name === 'Exploration · Earth') await expect(button(page, 'Replay lesson')).toBeVisible()
  else await expect(page.locator('.lesson')).toBeHidden()
  await button(page, 'Flights').click()
  await button(page, 'New & saved flights').click()
  const menu = page.locator('dialog.flight-menu')
  await expect(menu.locator('h2')).toHaveText(name)
  await expect(menu.locator('.current')).toHaveText('Active flight · Seed ' + seed)
}

test('the homepage cards lead to the matching flight briefings', async ({ page, browserName }) => {
  for (const [mode, name] of Object.entries({
    sol: 'Earth',
    ...names,
    sandbox: 'Launch Sandbox',
  })) {
    await page.goto('/#modes')
    const link = page.locator('#modes').getByRole('link', { name, exact: true })
    if (browserName === 'webkit') await link.tap()
    else {
      await link.focus()
      await page.keyboard.press('Enter')
    }
    const heading = mode === 'sol' ? 'Your first orbit' : mode === 'sandbox' ? 'Sandbox' : name
    await expect(page.getByRole('heading', { name: heading, exact: true })).toBeFocused()
    const image = page.locator('.boarding figure img')
    await expect(image).toHaveAttribute(
      'src',
      mode === 'unknown' ? '/home-unknown.jpg' : '/home-earth.jpg',
    )
    await image.evaluate((el: HTMLImageElement) => el.decode())
  }
})

for (const [mode, name] of Object.entries(names)) {
  test(`a first guest can launch ${name} from its briefing`, async ({ page, browserName }) => {
    await page.goto('/play?intro=1&mode=' + mode + '&sound=choice#pilot')
    await expect(page.getByRole('heading', { name, exact: true })).toBeFocused()
    const launch = button(page, 'Launch ' + name)
    await expect(launch).toBeInViewport({ ratio: 1 })
    await expect(button(page, tutorial)).toBeInViewport({ ratio: 1 })
    if (browserName === 'webkit') await launch.tap()
    else await launch.press('Enter')
    await expect(page).toHaveURL('/play?sound=choice#pilot')
    const slot = mode === 'unknown' ? unknownFlight : name
    const current = async () =>
      (await flightStorage(page, mode === 'sandbox' ? mode : 'unknown'))?.slot
    // Opening Flights pauses the simulation and can create the first save.
    // Reload before any cockpit interaction.
    await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', ready)
    await expect(page.locator('.lesson')).toBeHidden()
    expect((await current())?.digest).toBeUndefined()
    await page.reload()
    await expect(page).toHaveURL('/play?sound=choice#pilot')
    await activeFlight(page, slot)
    await expect(button(page, 'Load ' + slot)).toBeEnabled(ready)
    await expect.poll(async () => (await current())?.revision, ready).toBeGreaterThan(0)
    expect((await current())?.mode).toBe(mode)
  })
}

test('the first briefing defaults to Earth and keeps a chosen distant galaxy across a cold retry', async ({
  page,
}) => {
  await lowDetail(page)
  await page.goto('/play')
  const mode = page.getByRole('combobox', { name: 'Flight mode' })
  const start = page.getByRole('combobox', { name: 'Starting point' })
  await expect(mode.locator('option')).toHaveText(['Exploration', 'Sandbox'])
  await expect(mode).toHaveValue('exploration')
  await expect(start.locator('option')).toHaveText(['Earth', 'The Great Unknown'])
  await expect(start).toHaveValue('sol')
  await start.selectOption('unknown')
  const seed = page.getByLabel('Seed', { exact: true })
  await seed.fill('4294967296')
  const launch = button(page, 'Launch The Great Unknown')
  await expect(launch).toBeDisabled()
  await button(page, 'Reroll seed').click()
  await expect(seed).toHaveValue(/^\d{1,10}$/)
  await seed.fill('42')
  await mode.selectOption('sandbox')
  await expect(start).toBeHidden()
  await expect(seed).toBeHidden()
  await expect(button(page, 'Launch Sandbox')).toBeEnabled()
  await mode.selectOption('exploration')
  await expect(seed).toHaveValue('42')
  await expect(page.locator('canvas')).toHaveCount(0)
  const boot = '**/assets/boot-*.js'
  await page.route(boot, (route) => route.abort())
  await launch.click()
  await expect(page.locator('#retry')).toBeVisible(ready)
  await page.unroute(boot)
  await page.locator('#retry').click()
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', ready)
  await page.reload()
  await activeFlight(page, unknownFlight, 42)
  await expect(button(page, 'Load ' + unknownFlight)).toBeEnabled(ready)
  expect((await flightStorage(page, 'unknown'))?.slot.system).toBe('gen/1/10,-1,1/0')
  expect((await flightStorage(page, 'sol'))?.slot.digest).toBeUndefined()
})

async function editAndReload(page: Page, name: string) {
  await Promise.all([
    page.waitForEvent('framenavigated'),
    button(page, name).evaluate((target: HTMLElement) => {
      if (Object.hasOwn(document, 'hidden')) {
        Reflect.deleteProperty(document, 'hidden')
        document.dispatchEvent(new Event('visibilitychange'))
      }
      target.click()
      location.reload()
    }),
  ])
}

test('a reload during the first edit recovers that edit instead of repeating the launch', async ({
  page,
}) => {
  await lowDetail(page)
  await page.goto('/play?mode=sandbox')
  const target = button(page, 'Select target')
  await target.click(ready)
  await editAndReload(page, 'Moon')
  await expect(target).toHaveAccessibleDescription('Moon', ready)
  await expect
    .poll(() => flightStorage(page, 'sandbox'), ready)
    .toMatchObject({
      slot: { target: 'moon' },
      auto: null,
    })
  expect(await page.evaluate(() => history.state?.pendingStart)).toBeUndefined()
  expect(await page.evaluate(() => history.state?.startCommit)).toBeUndefined()
  await page.reload()
  await expect(target).toHaveAccessibleDescription('Moon', ready)
})

// Occupy the single recovery key. Stop the second flight at pagehide so
// its ordinary save cannot retire the copy.
async function interruptFlight(page: Page, mode: 'sandbox' | 'sol') {
  const other = await page.context().newPage()
  try {
    await other.goto('/play?mode=' + mode)
    await button(other, 'Select target').click(ready)
    await button(other, 'Moon').evaluate((moon: HTMLElement) => {
      moon.click()
      window.dispatchEvent(new Event('pagehide'))
    })
    await expect
      .poll(() => flightStorage(other, mode), ready)
      .toMatchObject({
        auto: { mode, target: 'moon' },
      })
  } finally {
    await other.close()
  }
  await page.bringToFront()
}

// Headless tabs can stay visible together. Keep the first flight in the
// background while the other tab flies, or a 30-second coast save can
// consume its launch choice before the first edit. Resume in the same
// task as the target change and reload.
async function interruptBeforeEdit(page: Page) {
  await button(page, 'Select target').click(ready)
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await interruptFlight(page, 'sandbox')
}

// Leave Flights open while the other tab flies. Both headless tabs can stay
// visible long enough for a 30-second coast save to reverse their order.
async function newerInterruption(page: Page, mode: 'sol' | 'sandbox') {
  const saved = await autosaved(page, mode)
  await interruptFlight(page, mode === 'sol' ? 'sandbox' : 'sol')
  const before = (await flightStorage(page, mode))!
  expect(before.slot).toEqual(saved)
  expect(before.auto!.savedAt).toBeGreaterThan(before.slot.stamp!.savedAt)
  return before
}

// Let the game verify the departure, then hold the first archive digest
// after the new canvas takes over. Reload discards this document's delay.
async function refreshBeforeSave(page: Page, action: 'jump' | 'service', fuel: number) {
  if (action === 'jump') {
    await page.keyboard.press('g')
    const atlas = page.getByRole('dialog', { name: 'Galaxy atlas', exact: true })
    await expect(atlas).toBeVisible(ready)
    const search = atlas.getByRole('searchbox')
    if (!(await search.isVisible())) await button(page, 'Filter list').click()
    await search.fill('hyg/16496')
    await atlas.locator('.results button[data-id="hyg/16496"]').click(ready)
    await button(page, 'Review jump').click()
  } else {
    await button(page, 'Flights').click()
    await button(page, 'New & saved flights').click()
    await button(page, 'Service').click()
    await button(page, 'Refuel').click()
  }
  await page.evaluate(() => {
    const departure = document.querySelector('#space')!
    const digest = crypto.subtle.digest.bind(crypto.subtle)
    crypto.subtle.digest = (algorithm, data) => {
      if (departure.isConnected) return digest(algorithm, data)
      document.body.dataset.verifying = 'arrival'
      return new Promise<ArrayBuffer>(() => {})
    }
  })
  await button(page, 'Confirm ' + action).click()
  await expect(page.locator('body')).toHaveAttribute('data-verifying', 'arrival', ready)
  await expect(page.locator('.tgu:visible .mass')).toHaveText(fuel + ' kg', ready)
  await page.reload()
}

test('Continue Earth survives refresh during a paid jump with a newer Sandbox interruption', async ({
  page,
  context,
}) => {
  await lowDetail(context)
  // The released Earth flight has a drive, a full tank and one survey.
  const { record } = JSON.parse(readFileSync('tests/fixtures/archive/flight-v3.txt', 'utf8')) as {
    record: FlightRecord
  }
  await resume(page, record)
  await button(page, 'Flights').click()
  await button(page, 'New & saved flights').click()
  const before = await newerInterruption(page, 'sol')
  await page.goto('/play?mode=sol')
  await button(page, 'Continue Exploration · Earth').click(ready)
  await expect(page.locator('#space')).toBeFocused(ready)
  await refreshBeforeSave(page, 'jump', 17500)
  const target = button(page, 'Select target')
  await expect(target).toBeVisible(ready)
  await expect(target).toHaveAccessibleDescription('First Light')
  expect(await flightStorage(page, 'sol')).toEqual(before)
  await target.click()
  await button(page, 'Mars').click()
  await expect.poll(async () => (await flightStorage(page, 'sol'))?.slot.target, ready).toBe('mars')
  await expect.poll(() => page.evaluate(() => history.state?.pendingStart)).toBeUndefined()
  expect(await page.evaluate(() => history.state?.startCommit)).toBeUndefined()
  expect((await flightStorage(page, 'sol'))?.auto).toEqual(before.auto)
})

test('Load Sandbox survives refresh during service with a newer Earth interruption', async ({
  page,
  context,
}) => {
  await lowDetail(context)
  await page.goto('/play?mode=sandbox')
  await expect(page.locator('#space')).toBeFocused(ready)
  await page.keyboard.down('Space')
  await expect(page.locator('.mass')).not.toHaveText('18000 kg', ready)
  await page.keyboard.up('Space')
  await button(page, 'Flights').click()
  await button(page, 'New & saved flights').click()
  const before = await newerInterruption(page, 'sandbox')
  expect(before.slot.fuel).toBeLessThan(18000)
  await page.goto('/play?seed=42&body=moon')
  await button(page, 'Fly here').click(ready)
  await button(page, 'Flights').click(ready)
  await button(page, 'New & saved flights').click()
  await button(page, 'Load Sandbox').click()
  await button(page, 'Load flight').click()
  await expect(page.locator('#space')).toBeFocused(ready)
  await refreshBeforeSave(page, 'service', 18000)
  const target = button(page, 'Select target')
  await expect(target).toBeVisible(ready)
  await expect(target).toHaveAccessibleDescription('Earth')
  expect(await flightStorage(page, 'sandbox')).toEqual(before)
})

test('refresh during a jump after Start over asks again before replacing Sandbox', async ({
  page,
  context,
}) => {
  await lowDetail(context)
  await page.goto('/play?mode=sandbox')
  await activeFlight(page, names.sandbox)
  const before = await newerInterruption(page, 'sandbox')
  await page.goto('/play?mode=sandbox')
  await button(page, 'Start over…').click(ready)
  await button(page, 'Start flight').click()
  await expect(page.locator('#space')).toBeFocused(ready)
  await refreshBeforeSave(page, 'jump', 17833)
  const continueSandbox = button(page, 'Continue Sandbox')
  await expect(continueSandbox.or(button(page, 'Select target'))).toBeVisible(ready)
  await expect(continueSandbox).toBeFocused()
  expect(await page.evaluate(() => history.state?.startCommit)).toBeUndefined()
  expect(await flightStorage(page, 'sandbox')).toEqual(before)
})

test('a competing interruption cannot redirect an explicit start on first edit and reload', async ({
  page,
  context,
}) => {
  await lowDetail(context)
  await page.goto('/play?mode=unknown&galaxy=42')
  const target = button(page, 'Select target')
  await expect(target).toHaveAccessibleDescription('World 1', ready)
  await interruptBeforeEdit(page)
  const previous = await flightStorage(page, 'sandbox')
  expect((await flightStorage(page, 'unknown'))?.slot.digest).toBeUndefined()
  await editAndReload(page, 'World 2')
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', ready)
  // A verified device write may still have finished before navigation.
  const saved = (await flightStorage(page, 'unknown'))?.slot.digest
  await expect(target).toHaveAccessibleDescription(saved ? 'World 2' : 'World 1')
  expect(await page.evaluate(() => history.state?.startCommit)).toBeUndefined()
  await activeFlight(page, unknownFlight, 42)
  await expect(button(page, 'Load ' + unknownFlight)).toBeEnabled(ready)
  expect(await flightStorage(page, 'sandbox')).toEqual(previous)
})

test('refresh during recovery keeps the chosen interruption ahead of a newer mode', async ({
  page,
  context,
}) => {
  await lowDetail(context)
  await page.goto('/play?mode=sol')
  const target = button(page, 'Select target')
  await expect(target).toHaveAccessibleDescription('Earth', ready)
  await interruptFlight(page, 'sandbox')
  const interrupted = await flightStorage(page, 'sandbox')
  await target.click()
  await button(page, 'Mars').click()
  await expect.poll(async () => (await flightStorage(page, 'sol'))?.slot.target, ready).toBe('mars')

  await page.goto('/play?mode=sandbox')
  const recover = button(page, 'Recover Sandbox')
  await expect(recover).toBeVisible(ready)
  // The Earth flight can save once more on the way out.
  const earth = (await flightStorage(page, 'sol'))!.slot
  expect(earth.stamp!.savedAt).toBeGreaterThan(interrupted!.auto!.savedAt)
  // Delay the archive write in this document only. Reload before the
  // verified Sandbox slot can take over from the interruption.
  await page.evaluate(() => {
    const digest = crypto.subtle.digest.bind(crypto.subtle)
    crypto.subtle.digest = (algorithm, input) => {
      if (!new TextDecoder().decode(input).includes('"targetId":"moon"'))
        return digest(algorithm, input)
      document.body.dataset.verifying = 'moon'
      return new Promise<ArrayBuffer>(() => {})
    }
  })
  await recover.click()
  await expect(target).toHaveAccessibleDescription('Moon', ready)
  await expect(page.locator('body')).toHaveAttribute('data-verifying', 'moon')
  expect(await flightStorage(page, 'sandbox')).toEqual(interrupted)
  await page.reload()
  await expect(recover.or(target)).toBeVisible(ready)
  await expect(recover).toBeVisible()
  expect(await flightStorage(page, 'sandbox')).toEqual(interrupted)
  await recover.click()
  await expect(target).toHaveAccessibleDescription('Moon', ready)
  await expect
    .poll(() => flightStorage(page, 'sandbox'), ready)
    .toMatchObject({
      slot: { target: 'moon' },
      auto: null,
    })
  expect(await page.evaluate(() => history.state?.pendingStart)).toBeUndefined()
  expect((await flightStorage(page, 'sol'))?.slot).toEqual(earth)
})

test('a competing interruption of the same mode and seed still needs a choice', async ({
  page,
  context,
}) => {
  await lowDetail(context)
  await page.goto('/play?mode=sandbox')
  const target = button(page, 'Select target')
  await expect(target).toHaveAccessibleDescription('Earth', ready)
  await interruptBeforeEdit(page)
  const previous = await flightStorage(page, 'sandbox')
  await editAndReload(page, 'Mars')
  const recover = button(page, 'Recover Sandbox')
  await expect(recover).toBeVisible(ready)
  expect(await page.evaluate(() => history.state?.pendingStart)).toBe('mode=sandbox')
  expect(await page.evaluate(() => history.state?.startCommit)).toBeUndefined()
  expect((await flightStorage(page, 'sandbox'))?.auto).toEqual(previous?.auto)
  await recover.click()
  await expect(target).toHaveAccessibleDescription('Moon', ready)
})

test('a confirmed Earth restart retires the previous edit before another reload', async ({
  page,
}) => {
  await lowDetail(page)
  await page.goto('/play?mode=sol')
  const target = button(page, 'Select target')
  await target.click(ready)
  await button(page, 'Moon').click()
  await expect.poll(async () => (await flightStorage(page, 'sol'))?.slot.target, ready).toBe('moon')
  const saved = (await flightStorage(page, 'sol'))!.slot
  await page.goto('/')
  await page.goto('/play?mode=sol')
  await button(page, 'Start over…').click(ready)
  await button(page, 'Start flight').click()
  await target.click(ready)
  // Confirm the restart in the same task as the first edit. The previous
  // writer may queue an exit copy after the restart flag has been set.
  // A rejected location must not take precedence on the second reload.
  await Promise.all([
    page.waitForEvent('framenavigated'),
    button(page, 'Mars').evaluate((mars: HTMLElement) => {
      mars.click()
      history.replaceState(
        { ...history.state, earthRestart: true },
        '',
        '/play?seed=42&body=moon&utm_source=chat#fresh-orbit',
      )
      location.reload()
    }),
  ])
  await expect(target).toHaveAccessibleDescription('Earth', ready)
  await expect(page).toHaveURL('/play?utm_source=chat')
  await expect
    .poll(() => flightStorage(page, 'sol'), ready)
    .toMatchObject({
      slot: saved,
      auto: { target: 'mars' },
    })
  expect(await page.evaluate(() => history.state?.pendingStart)).toBe('mode=sol')
  expect(await page.evaluate(() => history.state?.startCommit)).toBeUndefined()
  await page.reload()
  await expect(button(page, 'Recover Exploration · Earth')).toBeVisible(ready)
  await expect(button(page, 'Start over…')).toBeVisible()
  expect((await flightStorage(page, 'sol'))?.slot).toEqual(saved)
})

test('a verified exit write belongs only to the requested seed', async ({ page }) => {
  await lowDetail(page)
  await page.goto('/play?mode=unknown&galaxy=42')
  await activeFlight(page, unknownFlight, 42)
  const slot = await autosaved(page, 'unknown')
  const stamp = slot.stamp
  if (!stamp || !('commitId' in stamp)) throw new Error('Missing device commit')
  // Recreate the history entry of a page which closed before its write
  // callback. The commit ID comes from the real verified device slot.
  const retry = async (seed: number) => {
    await page.evaluate((entry) => history.replaceState({ ...history.state, ...entry }, ''), {
      startCommit: stamp.commitId,
      pendingStart: 'mode=unknown&galaxy=' + seed,
    })
    await page.reload()
  }
  await retry(7)
  await expect(button(page, 'Continue ' + unknownFlight)).toBeFocused(ready)
  expect(await page.evaluate(() => history.state?.startCommit)).toBeUndefined()
  expect((await flightStorage(page, 'unknown'))?.slot).toEqual(slot)
  // Continue selects the saved galaxy, even though the link requested 7.
  await button(page, 'Continue ' + unknownFlight).click()
  await expect(button(page, 'Select target')).toHaveAccessibleDescription('World 1', ready)
  expect(await page.evaluate(() => history.state.pendingStart)).toBe('mode=unknown&galaxy=42')
  await page.reload()
  await activeFlight(page, unknownFlight, 42)
  await retry(42)
  await activeFlight(page, unknownFlight, 42)
  expect(await page.evaluate(() => history.state?.pendingStart)).toBeUndefined()
  expect((await flightStorage(page, 'unknown'))?.slot).toEqual(slot)
})

test('blocked storage allows both a Sol lesson and a direct mode restart', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 740 })
  await page.addInitScript(() => {
    for (const key of ['localStorage', 'sessionStorage', 'indexedDB'])
      Object.defineProperty(window, key, {
        get() {
          throw new DOMException('Storage blocked', 'SecurityError')
        },
      })
  })
  // Interrupt a cold boot before a previous lesson can cache the module.
  const boot = '**/assets/boot-*.js'
  await page.route(boot, (route) => route.abort())
  await page.goto('/play?mode=unknown&ref=pilot#start')
  await expect(page.locator('#retry')).toBeVisible({ timeout: 15_000 })
  await expect(page).toHaveURL('/play?ref=pilot#start')
  await page.unroute(boot)
  await page.locator('#retry').click()
  await activeFlight(page, unknownFlight)
  await expect(page).toHaveURL('/play?ref=pilot#start')
  await expect(page.locator('.flight-menu > .notice')).toContainText('Allow browser storage')
  await expect(page.locator('.flight-menu > .notice')).not.toContainText('an earlier flight')

  await page.goto('/play?intro=1&mode=sandbox')
  await button(page, tutorial).click()
  await expect(page).toHaveURL('/play')
  await expect(page.locator('.lesson')).toHaveAttribute('data-stage', 'scan', ready)
  await expect(page.locator('.lesson')).toContainText('Earth')
})

test('a save made during the briefing cannot replace a chosen tutorial', async ({ page }) => {
  await lowDetail(page.context())
  await page.goto('/play')
  await expect(button(page, 'Start tutorial')).toBeVisible()
  const other = await page.context().newPage()
  try {
    await other.goto('/play?mode=sandbox')
    await expect(other.locator('body')).toHaveAttribute('data-flight', 'active', ready)
    await button(other, 'Select target').click()
    await button(other, 'Moon').click()
    await activeFlight(other, names.sandbox)
    await expect(button(other, 'Load Sandbox')).toBeEnabled(ready)
  } finally {
    await other.close()
  }
  const saved = (await flightStorage(page, 'sandbox'))?.slot
  expect(saved?.revision).toBeGreaterThan(0)
  expect(saved?.target).toBe('moon')
  await button(page, 'Start tutorial').click()
  await expect(page.locator('.lesson')).toHaveAttribute('data-stage', 'scan', ready)
  expect((await flightStorage(page, 'sandbox'))?.slot).toEqual(saved)

  // Leave the tutorial document so WebKit cannot reuse its boot module
  // from memory. The next ordinary launch must retry the saved Sandbox.
  await page.goto('about:blank')
  const boot = '**/assets/boot-*.js'
  await page.route(boot, (route) => route.abort())
  await Promise.all([page.waitForRequest(boot), page.goto('/play?ref=return')])
  await expect(page.locator('#retry')).toBeVisible(ready)
  await page.unroute(boot)
  await page.locator('#retry').click()
  await expect(button(page, 'Select target')).toHaveAccessibleDescription('Moon', ready)
  await activeFlight(page, names.sandbox)
  await expect(page).toHaveURL('/play?ref=return')
  expect((await flightStorage(page, 'sandbox'))?.slot).toEqual(saved)
})

test('a guest archive bypasses the briefing and stays separate from the fresh flight', async ({
  page,
}) => {
  await lowDetail(page)
  await page.goto('/play?mode=sandbox')
  await activeFlight(page, names.sandbox)
  const before = await loadableSlot(page, 'sandbox')
  await expect(button(page, 'Load Sandbox')).toHaveAccessibleDescription(
    new RegExp('Earth orbit .*' + (await savedTime(page, 'sandbox'))),
    ready,
  )
  // A higher revision in a different mode must not win over a newer save.
  await button(page, 'Return to flight').click()
  await button(page, 'Select target').click()
  await button(page, 'Moon').click()
  await activeFlight(page, names.sandbox)
  await expect
    .poll(async () => (await flightStorage(page, 'sandbox'))?.slot.target, ready)
    .toBe('moon')
  expect((await flightStorage(page, 'sandbox'))?.slot.revision).toBeGreaterThan(before.revision!)
  await button(page, 'New flight').click()
  await page.getByLabel('Seed', { exact: true }).fill('42')
  await page.locator('.launch[data-mode=unknown]').click()
  await button(page, 'Start flight').click()
  await expect(page.locator('dialog.flight-menu')).toHaveCount(0, ready)
  await activeFlight(page, unknownFlight, 42)
  await expect(page.locator('.flight-menu .autosave')).toContainText(
    'Autosaved on this device',
    ready,
  )
  const saved = button(page, 'Load Exploration · The Great Unknown')
  const original = await loadableSlot(page, 'unknown')
  // Keep the generated system name stable across the launch and reload.
  const location = (await saved.getAttribute('aria-description'))?.split(' · 0 worlds surveyed')[0]
  expect(location).toMatch(/^World 1 orbit · .+/)
  const description = async () =>
    location + ' · 0 worlds surveyed · ' + (await savedTime(page, 'unknown'))
  await expect(saved).toHaveAccessibleDescription(await description())
  expect(await page.evaluate(() => localStorage.getItem('tgu.firstOrbit.dismissed.v1'))).toBeNull()
  // Reload a discarded phone tab while choosing an older slot. Resume
  // would otherwise silently open the more recent distant flight.
  await page.goto('/play?intro=1&mode=sandbox')
  await expect(button(page, 'Continue Sandbox')).toBeFocused(ready)
  await button(page, 'Start over…').click()
  await expect(page).toHaveURL('/play')
  await page.reload()
  await expect(button(page, 'Continue Sandbox')).toBeFocused(ready)
  await expect(button(page, 'Continue ' + unknownFlight)).toHaveCount(0)
  await button(page, 'Continue Sandbox').click()
  await expect(button(page, 'Select target')).toHaveAccessibleDescription('Moon', ready)
  await expect(page).toHaveURL('/play')
  await page.reload()
  await expect(button(page, 'Select target')).toHaveAccessibleDescription('Moon', ready)
  await page.goto('/')
  await page.goto('/play')
  await expect(button(page, 'Select target')).toHaveAccessibleDescription('World 1', ready)
  await page.goto('/play?intro=1&mode=unknown')
  await expect(button(page, 'Continue ' + unknownFlight)).toHaveAccessibleDescription(
    'On this device · ' + (await description()) + ' · Seed 42',
    ready,
  )
  await expect(button(page, 'Continue Sandbox')).toHaveCount(0)
  await button(page, 'Start over…').click()
  await expect(button(page, 'Cancel')).toBeFocused()
  await expect(page.locator('#status')).toContainText('Seed 1')
  await expect(button(page, 'Start flight')).toHaveAccessibleDescription(
    'Replacing · ' + (await description()) + ' · Seed 42',
  )
  await button(page, 'Start flight').click()
  await activeFlight(page, unknownFlight)
  await expect(page).toHaveURL('/play')
  await expect(saved).toHaveAttribute('aria-description', (await description()) + ' · Seed 42')
  // This new seed has no save. Refresh can repeat the request but must
  // never reuse the pilot's permission to replace the original flight.
  await page.reload()
  await expect(button(page, 'Continue ' + unknownFlight)).toBeFocused(ready)
  await button(page, 'Start over…').click()
  await expect(page.locator('#status')).toContainText('Seed 1')
  expect((await flightStorage(page, 'unknown'))?.slot).toEqual(original)
  await page.goto('/')
  const resume = page.getByRole('link', { name: 'Continue playing' })
  await expect(resume).toHaveCount(2)
  await resume.first().click()
  await activeFlight(page, unknownFlight, 42)
  await expect(saved).toHaveAttribute('aria-description', await description())
  expect(await loadableSlot(page, 'unknown')).toEqual(original)
  await expect(button(page, 'Load Sandbox')).toHaveAccessibleDescription(
    new RegExp('Earth orbit .*' + (await savedTime(page, 'sandbox'))),
  )
})

test('a homepage restart protects both the active survey and the previous save until confirmed', async ({
  page,
}, info) => {
  await lowDetail(page)
  const storage = () => flightStorage(page, 'sol')
  const resume = button(page, 'Continue Exploration · Earth')
  const restart = button(page, 'Start over…')
  const capture = async (name: string) => {
    if (process.env.RESUME_CAPTURE)
      await page.screenshot({
        path: process.env.RESUME_CAPTURE + '/' + info.project.name + '-' + name + '.png',
      })
  }
  const card = async () => {
    await page.goto('/#modes')
    await expect(page.getByRole('link', { name: 'Continue playing' })).toHaveCount(2)
    await page.locator('#modes').getByRole('link', { name: 'Earth', exact: true }).click()
    await expect(resume).toBeFocused(ready)
    await expect(page.locator('body')).not.toHaveAttribute('data-flight', 'active')
  }
  await page.goto('/play')
  await button(page, 'Fly on my own').click()
  await page.getByRole('button', { name: /^Scan/ }).click(ready)
  await page.getByRole('button', { name: /^Collect/ }).click(ready)
  await button(page, 'Select target').click()
  await button(page, 'Moon').click()
  await expect
    .poll(async () => (await storage())?.slot, ready)
    .toMatchObject({ target: 'moon', surveys: 1 })
  const original = await storage()
  await card()
  await expect(resume).toHaveAccessibleDescription(/Earth orbit · 1 world surveyed · Saved/)
  await capture('continue-start')
  await restart.click()
  await expect(button(page, 'Cancel')).toBeFocused()
  await expect(page.locator('#status')).toContainText('selecting a target')
  await page.keyboard.press('Escape')
  await expect(resume).toBeFocused()
  expect(await storage()).toEqual(original)
  await resume.click()
  await expect(button(page, 'Select target')).toHaveAccessibleDescription('Moon', ready)
  await card()
  await restart.click()
  await button(page, 'Start flight').click()
  await expect(button(page, 'Select target')).toHaveAccessibleDescription('Earth', ready)
  expect(await storage()).toEqual(original)
  await button(page, 'Select target').click()
  await button(page, 'Sun').click()
  await expect.poll(storage, ready).toMatchObject({
    slot: { target: 'sun', surveys: 0 },
    backup: original!.slot.digest,
  })
  const replacement = await storage()
  await card()
  await restart.click()
  await expect(page.locator('#status')).toContainText('older backup')
  await capture('replace-backup')
  await button(page, 'Cancel').click()
  await expect(resume).toBeFocused()
  // Cancelling the restart takes us back to the unanswered choice.
  // Reload must not assume consent to start over or resume a flight.
  await page.setViewportSize({ width: 320, height: 480 })
  await page.reload()
  await expect(resume).toBeFocused(ready)
  await expect(resume).toHaveAccessibleDescription(/Earth orbit · 0 worlds surveyed · Saved/)
  await expect(resume).toBeInViewport({ ratio: 1 })
  await expect(restart).toBeInViewport({ ratio: 1 })
  await expect(page.locator('body')).not.toHaveAttribute('data-flight', 'active')
  expect(await storage()).toEqual(replacement)
  await capture('short-continue')
  await resume.click()
  await expect(button(page, 'Select target')).toHaveAccessibleDescription('Sun', ready)
  expect(await storage()).toEqual(replacement)
})

test('a competing save cannot be adopted by an open restart prompt', async ({ page, context }) => {
  await lowDetail(context)
  await page.goto('/play?mode=sandbox')
  const storage = () => flightStorage(page, 'sandbox')
  await button(page, 'Select target').click(ready)
  await button(page, 'Moon').click()
  await expect.poll(async () => (await storage())?.slot.target, ready).toBe('moon')
  await page.goto('/play?mode=sandbox')
  await button(page, 'Start over…').click(ready)
  const other = await context.newPage()
  try {
    await other.goto('/play')
    await button(other, 'Select target').click(ready)
    await button(other, 'Sun').click()
    await expect.poll(async () => (await storage())?.slot.target, ready).toBe('sun')
  } finally {
    await other.close()
  }
  const newer = await storage()
  await page.bringToFront()
  await button(page, 'Start flight').click()
  await expect(page.locator('#status')).toContainText('save changed while you were choosing', ready)
  const updated = button(page, 'Continue Sandbox')
  await expect(updated).toBeFocused()
  await updated.click()
  await expect(button(page, 'Select target')).toHaveAccessibleDescription('Sun', ready)
  expect(await storage()).toEqual(newer)
  // The same mode and seed now belong to a different write. Require
  // another choice and leave the new revision intact.
  const writer = await context.newPage()
  try {
    await writer.goto('/play')
    await button(writer, 'Select target').click(ready)
    await button(writer, 'Mars').click()
    await expect.poll(async () => (await storage())?.slot.target, ready).toBe('mars')
  } finally {
    await writer.close()
  }
  const latest = await storage()
  await page.bringToFront()
  await page.reload()
  await expect(updated).toBeFocused(ready)
  expect(await page.evaluate(() => history.state?.startCommit)).toBeUndefined()
  expect(await storage()).toEqual(latest)
})

test('a returning pilot can explicitly fly Earth while Sandbox is the newest save', async ({
  page,
}) => {
  await lowDetail(page)
  const pilot = await testPilot()
  const opened = () => expect(page.locator('body')).toHaveAttribute('data-flight', 'active', ready)
  const target = button(page, 'Select target')
  const chooseEarth = async () => {
    await page.goto(pilot.origin + '/account')
    await page.getByRole('link', { name: 'First flight tutorial' }).click()
    await page.getByLabel('Flight mode').selectOption('exploration')
    await page.getByLabel('Starting point').selectOption('sol')
    await button(page, 'Fly on my own').click()
    await expect(page).toHaveURL(pilot.origin + '/play')
  }
  try {
    await pilot.signIn(page)
    await opened()
    await page.goto(pilot.origin + '/play?mode=sandbox')
    await opened()
    await target.click()
    await button(page, 'Moon').click()
    await activeFlight(page, names.sandbox)
    const sandbox = await autosaved(page, 'sandbox', true)
    expect(sandbox.target).toBe('moon')
    await chooseEarth()
    await opened()
    await expect(target).toHaveAccessibleDescription('Earth')
    await page.reload()
    await activeFlight(page, 'Exploration · Earth')
    expect((await flightStorage(page, 'sol', true))?.slot.digest).toBeUndefined()
    expect((await flightStorage(page, 'sandbox', true))?.slot).toEqual(sandbox)
    // A new navigation to the cleaned link still resumes the newest save.
    await page.goto(pilot.origin + '/account')
    await button(page, 'Continue to flight').click()
    await expect(target).toHaveAccessibleDescription('Moon', ready)
    await chooseEarth()
    await target.click(ready)
    await button(page, 'Mars').click()
    await activeFlight(page, 'Exploration · Earth')
    const earth = await autosaved(page, 'sol', true)
    expect(earth.target).toBe('mars')
    await chooseEarth()
    const resume = button(page, 'Continue Exploration · Earth')
    await expect(resume).toBeFocused(ready)
    await expect(button(page, 'Continue Sandbox')).toHaveCount(0)
    await resume.click()
    await expect(target).toHaveAccessibleDescription('Mars', ready)
    expect((await flightStorage(page, 'sol', true))?.slot).toEqual(earth)
    expect((await pilot.saved('sandbox', sandbox.digest)).voyage.snapshot.targetId).toBe('moon')
    expect(await flightStorage(page, 'sandbox')).toBeNull()
  } finally {
    await pilot.close()
  }
})

test('an expired sign-in keeps the requested flight through the account redirect', async ({
  page,
}) => {
  await lowDetail(page)
  const pilot = await testPilot()
  const target = button(page, 'Select target')
  try {
    await pilot.signIn(page)
    await target.click(ready)
    await button(page, 'Moon').click()
    await button(page, 'Flights').click()
    await button(page, 'New & saved flights').click()
    const earth = await autosaved(page, 'sol', true)
    // Use the real form's redirect option. Only the fixture can restore
    // the local pilot's session on the next document.
    await page.addInitScript(() => {
      if (!sessionStorage.getItem('expired')) return
      Object.assign(window, {
        __internal_ClerkUICtor: class {},
        Clerk: {
          async load() {},
          mountSignIn(panel: HTMLElement, options: { forceRedirectUrl: string }) {
            const submit = document.createElement('button')
            submit.textContent = 'Sign in test pilot'
            submit.onclick = () => {
              sessionStorage.removeItem('expired')
              location.assign(options.forceRedirectUrl)
            }
            panel.append(submit)
          },
        },
      })
    })
    const expire = async (query: string) => {
      await page.evaluate(() => sessionStorage.setItem('expired', '1'))
      await page.goto(pilot.origin + '/play?' + query)
      await expect(button(page, 'Sign in')).toBeFocused(ready)
    }
    const signIn = async (start: string) => {
      await button(page, 'Sign in').click()
      await expect(page).toHaveURL(pilot.origin + '/account?' + start)
      await button(page, 'Sign in test pilot').click()
      await expect(page).toHaveURL(pilot.origin + '/account?' + start)
      await button(page, 'Continue to flight').click()
      await expect(page).toHaveURL(pilot.origin + '/play')
    }
    await expire('mode=unknown&galaxy=42')
    await expect(button(page, 'New flight')).toHaveAccessibleDescription(/Seed 42/)
    await signIn('mode=unknown&galaxy=42')
    await expect(target).toHaveAccessibleDescription('World 1', ready)
    await page.reload()
    await activeFlight(page, unknownFlight, 42)
    expect((await flightStorage(page, 'sol', true))?.slot).toEqual(earth)

    // The request can also come from a cleaned history entry. It conveys
    // no permission to replace an occupied flight or pass along other data.
    await expire('mode=sol&ref=private#fragment')
    await page.reload()
    await expect(button(page, 'Sign in')).toBeFocused(ready)
    await signIn('mode=sol')
    await expect(button(page, 'Continue Exploration · Earth')).toBeFocused(ready)
    await button(page, 'Start over…').click()
    await page.reload()
    await expect(button(page, 'Continue Exploration · Earth')).toBeFocused(ready)
    expect((await flightStorage(page, 'sol', true))?.slot).toEqual(earth)
    await button(page, 'Continue Exploration · Earth').click()
    await expect(target).toHaveAccessibleDescription('Moon', ready)
    await page.evaluate(() => sessionStorage.setItem('expired', '1'))
    await page.reload()
    await expect(button(page, 'Sign in')).toBeFocused(ready)
    expect(await page.evaluate(() => history.state?.startCommit)).toBeUndefined()
    expect((await flightStorage(page, 'sol', true))?.slot).toEqual(earth)

    await expire('mode=sandbox')
    // A prior in-game choice can have a private seed. It must still
    // return to Sandbox without publishing that seed in the account URL.
    await page.evaluate(() =>
      history.replaceState({ ...history.state, pendingStart: 'mode=sandbox&galaxy=42' }, ''),
    )
    await page.reload()
    await expect(button(page, 'Sign in')).toBeFocused(ready)
    await button(page, 'Sign in').click()
    await expect(page).toHaveURL(pilot.origin + '/account?mode=sandbox')
    await button(page, 'Switch to guest').click()
    await expect(button(page, 'Start tutorial')).toBeVisible()
    await expect(page.getByLabel('Flight mode')).toHaveValue('exploration')
    await expect(page.getByLabel('Starting point')).toHaveValue('sol')
  } finally {
    await pilot.close()
  }
})

test('a selected pilot skips the guest briefing and keeps the same account', async ({ page }) => {
  const pilot = await testPilot()
  const selection = () => page.evaluate((key) => localStorage.getItem(key), playerSelection(issuer))
  const requests: string[] = []
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.startsWith('/api/'))
      requests.push(request.method() + ' from ' + new URL(request.frame().url()).pathname)
  })
  try {
    await pilot.signIn(page)
    const account = await selection()
    expect(account).toBeTruthy()
    const origin = new URL(page.url()).origin
    await page.goto(origin + '/#modes')
    await expect(page.locator('.actions a').first()).toHaveText('Continue playing')
    await page.locator('#modes').getByRole('link', { name: 'Sandbox' }).click()
    await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', ready)
    await page.reload()
    await activeFlight(page, names.sandbox)
    await expect(page).toHaveURL(origin + '/play')
    expect(await selection()).toBe(account)
    await expect(page.locator('.player-entry')).toContainText('Cloud up to date', ready)
    // Neither the account page nor the homepage may read the cloud.
    expect([...new Set(requests)]).toEqual(['GET from /play'])
  } finally {
    await pilot.close()
  }
})

test('invalid and repeated mode values fall back to Sol', async ({ page }) => {
  for (const value of ['Unknown', 'sandbox%20', 'unknown&mode=unknown', 'unknown&mode=sandbox']) {
    await page.goto('/play?intro=1&mode=' + value)
    await expect(page.getByRole('heading', { name: 'Your first orbit' })).toBeFocused()
  }
  await button(page, 'Fly on my own').click()
  await expect(page).toHaveURL('/play')
  await expect(button(page, 'Replay lesson')).toBeVisible(ready)
})

test('the original root flight and device lab ignore mode and intro', async ({ page }) => {
  const root = '/?sound=check&mode=unknown&intro=1'
  await page.goto(root)
  await expect(button(page, 'Start lesson')).toBeVisible(ready)
  await expect(page).toHaveURL(root)
  const lab = '/play?selftest&mode=unknown&intro=1'
  await page.goto(lab)
  await expect(page.locator('.flight-test')).toBeVisible(ready)
  await expect(page).toHaveURL(lab)
})
