import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { digest } from '../../tools/cloud/storage'
import { openReturn } from '../m4-flight/menu'
import { autosaved } from './flightAutosave'
import { flightStorage } from './flightStorage'
import { lowDetail } from './lowDetail'
import { enter, testPilot } from './testPilot'

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

async function reviewOrbit(page: Page, loaded = false) {
  const tap = (name: string) => page.getByRole('button', { name, exact: true }).tap()
  const panel = page.locator('#return-transfer')
  await tap('Flights')
  await tap('Earth Return')
  if (loaded) await expect(panel).toContainText('Loaded flights')
  await tap('Fresh orbit')
  await expect(panel).toContainText(
    'For guests with no Earth save, the new orbit can autosave when it pauses automatically',
  )
  await expect(panel).toContainText('moves any existing Exploration · Earth save to local backup')
  await expect(panel).toContainText('may replace an older backup')
  await expect(panel.getByRole('button', { name: 'Back' })).toBeFocused()
  return panel
}

async function freshOrbit(page: Page, loaded = false) {
  const panel = await reviewOrbit(page, loaded)
  await panel.getByRole('button', { name: 'Start Earth Exploration', exact: true }).tap()
  await expect(page.getByRole('button', { name: 'Prepare return' })).toBeVisible({ timeout: 30000 })
  await expect(panel).toContainText('Earth Exploration is now active')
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

async function savedSandbox(page: Page, pilot?: Awaited<ReturnType<typeof testPilot>>) {
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const ready = { timeout: 60_000 }
  const menu = async () => {
    await button('Flights').tap()
    await button('New & saved flights').tap()
  }
  await enter(page, false, pilot)
  await page.getByRole('button', { name: /^Scan/ }).tap(ready)
  await page.getByRole('button', { name: /^Collect/ }).tap(ready)
  await menu()
  const survey = await autosaved(page, 'sol', !!pilot)
  expect(survey.surveys).toBe(1)
  await page.goto((pilot?.origin ?? '') + '/play?mode=sandbox')
  await button('Select target').tap(ready)
  await button('Moon').tap()
  await menu()
  const saved = await autosaved(page, 'sandbox', !!pilot)
  expect(saved.target).toBe('moon')
  const before = await flightStorage(page, 'sol', !!pilot)
  const original = await flightStorage(page, 'sandbox', !!pilot)
  await page.reload()
  await expect(button('Select target')).toHaveAccessibleDescription('Moon', ready)
  return { survey, saved, before, original }
}

for (const abort of [false, true]) {
  test(`Earth Return keeps the Earth choice after ${abort ? 'Abort and Restart' : 'Stay in orbit and reload'}`, async ({
    page,
  }, info) => {
    test.setTimeout(180_000)
    await lowDetail(page)
    const pilot = abort ? await testPilot() : undefined
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    const ready = { timeout: 60_000 }
    try {
      const { before, original } = await savedSandbox(page, pilot)
      const earth = () => flightStorage(page, 'sol', !!pilot)
      const sandbox = () => flightStorage(page, 'sandbox', !!pilot)
      await freshOrbit(page, true)
      const copied = page.url()
      await expect(page).toHaveURL((pilot?.origin ?? '') + '/play')
      if (abort) {
        await button('Prepare return').tap()
        await button('Transfer').tap(ready)
        await button('Abort').tap(ready)
        await expect(button('Restart')).toBeFocused(ready)
        await expect(page.locator('.ri-brief')).toContainText('Restart checks for saved flights')
        if (process.env.RESUME_CAPTURE)
          await page.screenshot({
            path: process.env.RESUME_CAPTURE + '/' + info.project.name + '-restart.png',
          })
        await button('Restart').tap()
      } else {
        await button('Stay in orbit').tap()
        await expect(page.locator('.factor')).toHaveText('Paused')
        await page.reload()
      }
      const resume = button('Continue Exploration · Earth')
      await expect(resume).toBeFocused(ready)
      await expect(resume).toHaveAccessibleDescription(/Earth orbit · 1 world surveyed/)
      await expect(button('Start over…')).toBeVisible()
      await expect(button('Continue Sandbox')).toHaveCount(0)
      expect(await earth()).toEqual(before)
      expect(await sandbox()).toEqual(original)
      if (process.env.RESUME_CAPTURE) {
        const suffix = abort ? '-abort.png' : '-reload.png'
        await page.screenshot({
          path: process.env.RESUME_CAPTURE + '/' + info.project.name + suffix,
        })
      }
      await resume.tap()
      await expect(button('Select target')).toHaveAccessibleDescription('Earth', ready)
      await expect(page.locator('#return-transfer')).toBeHidden()
      // Continue chose an older save. Reload twice before any edit or coast
      // autosave, without changing either flight to influence date ordering.
      for (let reload = 0; reload < 2; reload++) {
        await page.reload()
        await expect(button('Select target')).toHaveAccessibleDescription('Earth', ready)
        await expect(page.locator('#return-transfer')).toBeHidden()
        expect(await earth()).toEqual(before)
        expect(await sandbox()).toEqual(original)
      }
      if (!pilot) {
        // Starting fresh again supersedes Continue, even in the same slot.
        await freshOrbit(page, true)
        await button('Stay in orbit').tap()
        await page.reload()
        await expect(resume).toBeFocused(ready)
        expect(await earth()).toEqual(before)
      }
      // Neither the cleaned URL nor the fragment carries a choice to a new entry.
      await page.goto((pilot?.origin ?? '') + '/')
      await page.goto(copied + (abort ? '#fresh-orbit' : ''))
      await expect(button('Select target')).toHaveAccessibleDescription('Moon', ready)
      expect(await sandbox()).toEqual(original)
    } finally {
      await pilot?.close()
    }
  })
}

for (const signedIn of [false, true]) {
  test(`Earth Return from Sandbox protects both ${signedIn ? 'pilot' : 'guest'} flights until a new Earth edit`, async ({
    page,
  }, info) => {
    test.setTimeout(180000)
    await lowDetail(page)
    const pilot = signedIn ? await testPilot() : undefined
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    const tap = (name: string) => button(name).tap()
    const ready = { timeout: 60_000 }
    const earth = () => flightStorage(page, 'sol', signedIn)
    const sandbox = () => flightStorage(page, 'sandbox', signedIn)
    const menu = async () => {
      await tap('Flights')
      await tap('New & saved flights')
    }
    try {
      const { survey, saved, before, original } = await savedSandbox(page, pilot)
      const panel = await reviewOrbit(page, true)
      await expect(panel).toContainText('Your Sandbox save stays unchanged')
      await expect(panel).toContainText('even selecting a target')
      await expect(button('Start Earth Exploration')).toBeInViewport({ ratio: 1 })
      if (process.env.RESUME_CAPTURE && !signedIn)
        await page.screenshot({
          path: process.env.RESUME_CAPTURE + '/' + info.project.name + '-sandbox-restart.png',
        })
      await tap('Back')
      await expect(panel).toBeHidden()
      await expect(page.locator('#space')).toBeFocused()
      await expect(button('Select target')).toHaveAccessibleDescription('Moon')
      await menu()
      await expect(page.locator('dialog.flight-menu h2')).toHaveText('Sandbox')
      expect(await sandbox()).toEqual(original)
      expect(await earth()).toEqual(before)
      await tap('Return to flight')
      await freshOrbit(page, true)
      await tap('Stay in orbit')
      await expect(page.locator('.factor')).toHaveText('Paused')
      expect(await sandbox()).toEqual(original)
      expect(await earth()).toEqual(before)
      await tap('Resume')
      await tap('Select target')
      await tap('Mars')
      await menu()
      await expect(page.locator('dialog.flight-menu h2')).toHaveText('Exploration · Earth')
      const replacement = await autosaved(page, 'sol', signedIn)
      expect(replacement).toMatchObject({ surveys: 0, target: 'mars' })
      await page.reload()
      await expect(button('Select target')).toHaveAccessibleDescription('Mars', ready)
      expect((await earth())?.backup).toBe(survey.digest)
      expect(await sandbox()).toEqual(original)
      await pilot?.saved('sandbox', saved.digest)
      await pilot?.saved('sol', replacement.digest)
    } finally {
      await pilot?.close()
    }
  })
}

test('Start Earth Exploration leaves a shared Sandbox orbit for Earth Return', async ({ page }) => {
  test.setTimeout(120000)
  await page.goto('/play?seed=42&body=moon')
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 60000 })
  await freshOrbit(page)
  await expect(page).toHaveURL('/play')
  await expect
    .poll(async () => (await flightStorage(page, 'sol'))?.slot)
    .toMatchObject({
      mode: 'sol',
      target: 'earth',
      surveys: 0,
    })
  expect((await flightStorage(page, 'sandbox'))?.slot.digest).toBeUndefined()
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

for (const exit of ['Restart', 'Return to menu']) {
  test('Earth Return from a tagged preview leaves the location on ' + exit, async ({ page }) => {
    test.setTimeout(150_000)
    await lowDetail(page)
    const ready = { timeout: 60_000 }
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    await page.goto('/play?mode=sol')
    await button('Select target').tap(ready)
    await button('Venus').tap()
    await button('Flights').tap()
    await button('New & saved flights').tap()
    const original = await autosaved(page, 'sol')

    const preview = '/play?seed=42&body=moon&utm_source=chat#pilot'
    await page.goto(preview)
    await button('Start Earth orbit').tap(ready)
    await button('Flights').tap()
    await button('Earth Return').tap()
    await button('Prepare return').tap(ready)
    await expect(button('Transfer')).toBeVisible(ready)
    await expect(page).toHaveURL(preview)
    await button('Transfer').tap()
    await button('Abort').tap(ready)
    await expect(button('Restart')).toBeFocused(ready)
    if (exit === 'Restart') await button('Restart').tap()
    else {
      const menu = page.getByRole('link', { name: 'Return to menu' })
      await expect(menu).toHaveAttribute('href', '/play?utm_source=chat#flights')
      await menu.tap()
      await button('New & saved flights').tap(ready)
      await button('Return to flight').tap()
    }
    await expect(page).toHaveURL('/play?utm_source=chat', ready)
    await expect(button('Select target')).toHaveAccessibleDescription('Venus', ready)
    expect((await flightStorage(page, 'sol'))?.slot).toEqual(original)
  })
}

test('Earth Return releases a stalled autosave wait and honours Cancel during a retry', async ({
  page,
}) => {
  test.setTimeout(90_000)
  await lowDetail(page)
  await page.goto('/play?mode=sol')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await expect(button('Select target')).toBeVisible({ timeout: 30_000 })
  const receipt = await page.evaluateHandle(() => {
    const receipt = { release: () => {} }
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (value, key) {
      const request = put.call(this, value, key)
      if (key === 'sol') {
        IDBObjectStore.prototype.put = put
        const complete = this.transaction.oncomplete
        this.transaction.oncomplete = function (event) {
          receipt.release = () => complete?.call(this, event)
        }
      }
      return request
    }
    return receipt
  })
  await button('Select target').tap()
  await button('Moon').tap()
  const panel = await reviewOrbit(page)
  const start = button('Start Earth Exploration')
  await start.tap()
  await expect(start).toBeDisabled()
  await expect(panel).toContainText('Autosave is taking longer', { timeout: 10_000 })
  await expect(start).toBeEnabled()
  await expect(button('Back')).toBeFocused()
  await start.tap()
  await button('Back').tap()
  await receipt.evaluate((pending) => pending.release())
  await expect(panel).toBeHidden()
  await button('Flights').tap()
  await button('New & saved flights').tap()
  expect(await autosaved(page, 'sol')).toMatchObject({ target: 'moon' })
})
