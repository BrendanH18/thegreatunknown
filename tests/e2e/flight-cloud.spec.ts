import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { createHost } from '../../tools/host.ts'
import { issuer, listen } from '../cloudFixture.ts'
import { advance, installClock } from '../lunar/clock'
import { flightStorage } from './flightStorage'
import { lowDetail } from './lowDetail'
import { pilotHost, testPilot } from './testPilot.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const panel = (page: Page) => page.getByRole('dialog', { name: 'Account & saves', exact: true })
async function homeLinks(page: Page, selected: boolean, guestSave = false) {
  const header = page.locator('header [data-account]')
  await expect(header).toBeVisible()
  await expect(header).toHaveText(selected ? 'Account' : 'Sign in')
  await expect(header).toHaveAttribute('href', selected ? '/account?manage' : '/account')
  await expect(page.locator('.intro [data-cloud]')).toBeVisible()
  await expect(page.locator('.intro [data-cloud]')).toHaveText(
    selected
      ? 'Cloud saves sync while signed in.'
      : guestSave
        ? 'Guest saves stay in this browser.'
        : 'Cloud saves for signed-in pilots.',
  )
  await expect(page.locator('#launch [data-cloud]')).toContainText(
    'Sign in on another device to pick up where you left off',
  )
  await expect(page.locator('.launch-note')).toContainText(
    selected
      ? 'Flights autosave'
      : guestSave
        ? 'guest flight autosaves'
        : 'Sign in to sync flights across devices automatically.',
  )
  const groups = page.locator('.actions')
  await expect(groups).toHaveCount(2)
  for (const group of await groups.all()) {
    const links = group.getByRole('link')
    await expect(links).toHaveText(
      selected
        ? ['Continue playing', 'Account']
        : guestSave
          ? ['Continue playing', 'Get started']
          : ['Get started', 'Play as guest'],
    )
    await expect(links.nth(0)).toHaveAttribute(
      'href',
      selected || guestSave ? '/play' : '/account?signup',
    )
    await expect(links.nth(1)).toHaveAttribute(
      'href',
      selected ? '/account?manage' : guestSave ? '/account?signup' : '/play?intro=1',
    )
    await expect(links.first()).toHaveCSS('background-color', 'rgb(255, 195, 123)')
  }
}

async function openProfile(page: Page) {
  const [profile] = await Promise.all([
    page.context().waitForEvent('page'),
    panel(page).getByRole('link', { name: 'Manage account' }).click(),
  ])
  await expect(profile.getByText('Test profile')).toBeVisible()
  return profile
}
const entry = (page: Page) => page.locator('.player-entry span')
const local = (page: Page) => page.locator('.flight-menu .autosave')
// The journey can cross midnight, when Saved today becomes a calendar date.
const orbit = /Earth orbit .*Saved (today|[A-Z][a-z]{2,3}\.? \d{1,2}, \d{4}) at/
const importedOrbit = /Earth orbit .*Save date unavailable/

for (const signedIn of [false, true]) {
  test(
    'account exits review unsaved rewards before leaving a ' +
      (signedIn ? 'pilot' : 'guest') +
      ' flight',
    async ({ page }) => {
      test.setTimeout(180_000)
      const pilot = await testPilot()
      const ready = { timeout: 60_000 }
      const click = (name: string) => button(page, name).click(ready)
      const cancel = button(page, 'Cancel')
      const check = async () => {
        await expect(cancel).toBeFocused()
        await expect.soft(cancel).toHaveAccessibleDescription(/lose.*survey.*samples.*Autopilot/is)
        await page.keyboard.press('Enter')
        await expect(cancel).toBeHidden()
      }
      try {
        await lowDetail(page)
        await page.addInitScript(installClock)
        if (signedIn) await pilot.signIn(page)
        else await page.goto(pilot.origin + '/play?mode=sol')
        await aim(page, 'Moon')
        await openFlights(page)
        if (signedIn) {
          await expect(entry(page)).toHaveText('Cloud up to date', ready)
          // Keep Moon in the cloud while the device commits the next target.
          await page.route(pilot.origin + '/api/saves/sol', (route) => route.abort())
        }
        const download = page.waitForEvent('download')
        await click('Export Exploration · Earth')
        const file = {
          name: 'moon.json',
          mimeType: 'application/json',
          buffer: await readFile(await (await download).path()),
        }
        await click('Return to flight')
        await aim(page, 'Earth')
        await openFlights(page)
        await expect(local(page)).toContainText('Autosaved on this device', ready)
        await click('Return to flight')
        await page.locator('.openAutopilot').click()
        const computer = page.getByRole('dialog', { name: 'Autopilot' })
        await computer.getByText('Change altitude', { exact: true }).click()
        await computer.locator('[name=altitude]').fill('600')
        await click('Engage')
        await advance(page, 120)
        await expect(page.locator('.guidance')).toHaveAttribute('data-auto', 'burning', ready)
        await page.getByRole('button', { name: /^Scan/ }).click()
        await advance(page, 5 * 60)
        await page.getByRole('button', { name: /^Collect/ }).click()
        await click('Account')
        if (signedIn) {
          await click('Restore from cloud')
          await expect(cancel).toBeVisible(ready)
          await check()
          await page.unroute(pilot.origin + '/api/saves/sol')
        }
        for (const label of signedIn
          ? ['Switch to guest', 'Sign out']
          : ['Sign in or create account']) {
          await click(label)
          await page.screenshot({ path: test.info().outputPath('account-exit.png') })
          await check()
        }
        await click('Return to flight')
        await openFlights(page)
        await click('Account & saves')
        const upload = panel(page).locator('input[type=file]')
        await upload.setInputFiles(file)
        await expect(cancel).toBeVisible(ready)
        await check()
        expect((await flightStorage(page, 'sol', signedIn))?.slot.target).toBe('earth')
        await upload.setInputFiles(file)
        await click('Replace local save')
        await expect(panel(page)).toContainText('Go back to Saved flights', ready)
        await click('Back to flights')
        await click('Load restored flight')
        await expect(page.getByRole('alertdialog')).toBeHidden()
        await expect(button(page, 'Select target')).toHaveAccessibleDescription('Moon', ready)
      } finally {
        await pilot.close()
      }
    },
  )
}

test('guest sign-in retries autosave and requires new consent if the risk clears', async ({
  page,
}) => {
  test.setTimeout(120_000)
  const pilot = await testPilot()
  try {
    await lowDetail(page)
    await page.addInitScript(installClock)
    await page.goto(pilot.origin + '/play?mode=sol')
    await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 60_000 })
    const free = await page.evaluateHandle(() => {
      const put = IDBObjectStore.prototype.put
      IDBObjectStore.prototype.put = function (value, key) {
        if (key === 'sol') throw new DOMException('Full', 'QuotaExceededError')
        return put.call(this, value, key)
      }
      return () => {
        IDBObjectStore.prototype.put = put
      }
    })
    await page.getByRole('button', { name: /^Scan/ }).click()
    await advance(page, 5 * 60)
    await expect(page.locator('.saveWait')).toContainText('Check storage')
    await button(page, 'Account').click()
    await button(page, 'Sign in or create account').click()
    const cancel = button(page, 'Cancel')
    await expect(cancel).toHaveAccessibleDescription(/lose.*survey.*storage/is)
    await free.evaluate((unblock) => unblock())
    await button(page, 'Continue').click()
    await expect(cancel).toHaveAccessibleDescription(/^Open pilot account\? Opening your account/)
    await expect(cancel).toBeFocused()
    expect((await flightStorage(page, 'sol'))?.slot.surveys).toBe(1)
    await button(page, 'Continue').click()
    await expect(page).toHaveURL(pilot.origin + '/account')
  } finally {
    await pilot.close()
  }
})

// Stall only the receipt of the actual save. The transaction can finish
// on disk while the flight still has no proof of a successful write.
async function holdSurvey(page: Page) {
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 60_000 })
  const receipt = await page.evaluateHandle(() => {
    const receipt = { held: false, release: () => {} }
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (value, key) {
      const request = put.call(this, value, key)
      if (key === 'sol') {
        IDBObjectStore.prototype.put = put
        const complete = this.transaction.oncomplete
        this.transaction.oncomplete = function (event) {
          receipt.held = true
          receipt.release = () => complete?.call(this, event)
        }
      }
      return request
    }
    return receipt
  })
  await page.getByRole('button', { name: /^Scan/ }).click()
  await advance(page, 5 * 60)
  await expect.poll(() => receipt.evaluate((r) => r.held), { timeout: 30_000 }).toBe(true)
  return () => receipt.evaluate((r) => r.release())
}

test('a stalled save needs a second deliberate confirmation to start another flight', async ({
  page,
}) => {
  test.setTimeout(120_000)
  await lowDetail(page)
  await page.addInitScript(installClock)
  await page.goto('/play?mode=sol')
  await holdSurvey(page)
  await openFlights(page)
  await button(page, 'New flight').click()
  await page.getByRole('radio', { name: 'Sandbox' }).check()
  const start = button(page, 'Start flight')
  const review = page.getByRole('alertdialog')
  const open = () => page.getByRole('button', { name: /^Sandbox · Earth/ }).click()
  await open()
  await start.click()
  await expect(review).toHaveAccessibleDescription(/autosave has not finished.*lose.*survey/is, {
    timeout: 10_000,
  })
  await expect(button(page, 'Cancel')).toBeFocused()
  await page.screenshot({ path: test.info().outputPath('slow-switch.png') })
  await page.keyboard.press('Escape')
  await expect(review).toBeHidden()
  await open()
  await start.click()
  await expect(review).toHaveAccessibleDescription(/autosave has not finished.*lose.*survey/is, {
    timeout: 10_000,
  })
  await start.click()
  await expect(page.locator('.flight-menu')).toBeHidden({ timeout: 30_000 })
  await expect
    .poll(async () => (await flightStorage(page, 'sandbox'))?.slot.surveys, { timeout: 30_000 })
    .toBe(0)
  expect((await flightStorage(page, 'sol'))?.slot.surveys).toBe(1)
})

for (const exit of ['Sign in or create account', 'Switch to guest', 'Sign out']) {
  test('a stalled save still allows an informed exit via ' + exit, async ({ page }) => {
    test.setTimeout(135_000)
    const pilot = await testPilot()
    const signedIn = exit !== 'Sign in or create account'
    const click = (name: string) => button(page, name).click({ timeout: 30_000 })
    const accept = signedIn ? exit : 'Continue'
    const cancel = button(page, 'Cancel')
    const selected = () =>
      page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith('tgu-player.')))
    try {
      await lowDetail(page)
      await page.addInitScript(installClock)
      if (signedIn) await pilot.signIn(page)
      else await page.goto(pilot.origin + '/play?mode=sol')
      await holdSurvey(page)
      if (signedIn) {
        await page.evaluate(() => {
          Object.assign(Reflect.get(window, 'Clerk'), { user: null, session: null })
        })
      }
      await click('Account')
      const confirm = async () => {
        await click(exit)
        await click(accept)
        await expect(cancel).toHaveAccessibleDescription(
          /autosave has not finished.*lose.*survey/is,
          { timeout: 10_000 },
        )
        await expect(cancel).toBeFocused()
        expect(await selected()).toBe(signedIn)
      }
      await confirm()
      await page.screenshot({ path: test.info().outputPath('slow-account.png') })
      await page.keyboard.press('Enter')
      await expect(cancel).toBeHidden()
      expect(await selected()).toBe(signedIn)
      await confirm()
      await click(accept)
      await expect(page).toHaveURL(
        pilot.origin + (exit === 'Sign out' ? '/' : signedIn ? '/play' : '/account'),
        { timeout: 30_000 },
      )
      await expect(panel(page)).toBeHidden({ timeout: 30_000 })
      expect(await selected()).toBe(false)
      expect((await flightStorage(page, 'sol', signedIn))?.slot.surveys).toBe(1)
      expect((await flightStorage(page, 'sol', !signedIn))?.slot.surveys).toBeUndefined()
    } finally {
      await pilot.close()
    }
  })
}

test('cancelling a pending account exit retires it even when the receipt arrives late', async ({
  page,
}) => {
  test.setTimeout(120_000)
  const pilot = await testPilot()
  const click = (name: string) => button(page, name).click({ timeout: 30_000 })
  try {
    await lowDetail(page)
    await page.addInitScript(installClock)
    await pilot.signIn(page)
    const release = await holdSurvey(page)
    await click('Account')
    for (const label of ['Switch to guest', 'Sign out']) {
      await click(label)
      await click(label)
      await expect(button(page, label)).toBeDisabled()
      if (label === 'Sign out') await page.keyboard.press('Escape')
      else await click('Cancel')
      await expect(button(page, 'Cancel')).toBeHidden()
    }
    await release()
    await click('Return to flight')
    await openFlights(page)
    await expect(local(page)).toContainText('Autosaved on this device')
    await expect(entry(page)).toHaveText('Cloud up to date', { timeout: 30_000 })
    expect((await flightStorage(page, 'sol', true))?.slot.surveys).toBe(1)
    expect((await flightStorage(page, 'sol'))?.slot.surveys).toBeUndefined()
  } finally {
    await pilot.close()
  }
})

test('an expired or changed session cannot silently discard or redirect a pilot’s rewards', async ({
  page,
}) => {
  test.setTimeout(180_000)
  const pilot = await testPilot()
  const click = (name: string) => button(page, name).click({ timeout: 30_000 })
  const cancel = button(page, 'Cancel')
  const review = async (name: string) => {
    await click(name)
    await expect(cancel).toBeFocused()
    await expect(cancel).toHaveAccessibleDescription(/lose.*survey.*samples.*Autopilot/is)
  }
  try {
    await lowDetail(page)
    await page.addInitScript(installClock)
    await pilot.signIn(page)
    await aim(page, 'Earth')
    await page.locator('.openAutopilot').click()
    const computer = page.getByRole('dialog', { name: 'Autopilot' })
    await computer.getByText('Change altitude', { exact: true }).click()
    await computer.locator('[name=altitude]').fill('600')
    await click('Engage')
    await advance(page, 120)
    await expect(page.locator('.guidance')).toHaveAttribute('data-auto', 'burning')
    await page.getByRole('button', { name: /^Scan/ }).click()
    await advance(page, 5 * 60)
    await page.getByRole('button', { name: /^Collect/ }).click()
    await page.evaluate(() => {
      Object.assign(Reflect.get(window, 'Clerk'), { user: { id: 'user_other' } })
    })
    await click('Account')
    await review('Sign out')
    await click('Sign out')
    await expect(panel(page)).toContainText('Your session changed')
    await page.evaluate(() => {
      Object.assign(Reflect.get(window, 'Clerk'), { user: null, session: null })
    })
    for (const name of ['Sign out', 'Switch to guest']) {
      await review(name)
      await click('Cancel')
    }
    await click('Return to flight')
    await click('Disengage')
    await openFlights(page)
    await expect(local(page)).toContainText('Autosaved on this device')
    expect((await flightStorage(page, 'sol', true))?.slot).toMatchObject({ surveys: 1, samples: 1 })
    expect((await flightStorage(page, 'sol'))?.slot.surveys).toBeUndefined()
  } finally {
    await pilot.close()
  }
})

async function openFlights(page: Page) {
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 45000 })
  await button(page, 'Flights').click()
  await button(page, 'New & saved flights').click()
  await expect(button(page, 'New flight')).toBeEnabled({ timeout: 20000 })
}

// A flight saved before its first tick would match the original exactly.
async function aim(page: Page, target: string) {
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 45000 })
  await button(page, 'Select target').click()
  await button(page, target).click()
}

async function fly(page: Page, target: string) {
  await button(page, 'Return to flight').click()
  await aim(page, target)
  await openFlights(page)
  await expect(local(page)).toContainText('Autosaved on this device', { timeout: 20000 })
  expect((await flightStorage(page, 'sol', true))?.slot.target).toBe(target.toLowerCase())
}

async function evidence(page: Page, name: string) {
  const path = process.env.TGU_CLOUD_EVIDENCE
  if (path)
    await page.screenshot({ path: path + '/' + test.info().project.name + '-' + name + '.png' })
}

test('a confirmed cloud restore survives a late upload, another tab and a reload', async ({
  page,
}) => {
  test.setTimeout(120_000)
  const pilot = await pilotHost()
  const { origin, user, storage } = pilot
  const owner = issuer + '/' + user
  const target = async (index: number) => {
    const save = (await storage.history(owner)).sol[index]!
    const file = await storage.read(owner, 'sol', save.id)
    return JSON.parse(file!.data.toString('utf8')).record.voyage.snapshot.targetId
  }
  let held = false
  let accepted = 0
  let release!: () => void
  const wait = new Promise<void>((resolve) => {
    release = resolve
  })
  try {
    await lowDetail(page.context())
    await page.context().route(issuer + '/**', async (route) => {
      await route.fulfill({
        contentType: 'text/javascript',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: `window.Clerk={user:{id:'${user}'},load:async()=>{},
          session:{getToken:async()=>'${await pilot.token()}'}}`,
      })
    })
    await page.goto(origin)
    await page.evaluate((key) => localStorage.setItem(key.selection, key.user), {
      selection: 'tgu-player.' + issuer,
      user,
    })
    await page.goto(origin + '/play?mode=sol')
    await aim(page, 'Mars')
    await openFlights(page)
    await expect(entry(page)).toHaveText('Cloud up to date')
    expect(await target(0)).toBe('mars')
    await page.route(
      origin + '/api/saves/sol',
      async (route) => {
        held = true
        await wait
        accepted = (await route.fetch()).status()
        // The page lost the reply after the server accepted the upload.
        await route.abort()
      },
      { times: 1 },
    )
    await fly(page, 'Moon')
    await expect.poll(() => held).toBe(true)
    const moon = (await flightStorage(page, 'sol', true))!.slot
    await button(page, 'Account & saves').click()
    await button(page, 'Restore from cloud').click()
    await button(page, 'Replace local save').click()
    await expect(panel(page)).toContainText('Go back to Saved flights')
    await button(page, 'Back to flights').click()
    await button(page, 'Load restored flight').click()
    await expect(button(page, 'Select target')).toHaveAccessibleDescription('Mars')
    await button(page, 'Flights').click()
    release()
    await expect.poll(() => accepted).toBe(200)
    const other = await page.context().newPage()
    await other.goto(origin + '/play')
    await expect(button(other, 'Select target')).toHaveAccessibleDescription('Mars', {
      timeout: 30000,
    })
    await other.reload()
    await expect(button(other, 'Select target')).toHaveAccessibleDescription('Mars', {
      timeout: 30000,
    })
    expect((await flightStorage(other, 'sol', true))?.backup).toBe(moon.digest)
    expect(await target(0)).toBe('mars')
    // The second tab can autosave Mars again before we inspect history.
    const earlier = (await storage.history(owner)).sol.slice(1)
    expect(earlier.map((save) => save.digest)).toContain(moon.digest)
    await evidence(other, 'restored-after-upload')
  } finally {
    release()
    await pilot.close()
  }
})

// A test-only Clerk script serves a locally signed token. The actual browser,
// production build, HTTP authorization checks and IDB transactions all run.
test('a guest brings a flight to two devices, handles a conflict and restores an older save', async ({
  browser,
}) => {
  test.setTimeout(320_000)
  const { origin, hosts, storage, bucket, user, token: sign, close } = await pilotHost()
  const history = () => storage.history(issuer + '/' + user)
  const record = async (id: string) => {
    const copy = await storage.read(issuer + '/' + user, 'sol', id)
    return JSON.parse(copy!.data.toString('utf8')).record
  }
  const errors: string[] = []
  const requests: number[] = []
  let scriptRequests = 0
  async function device() {
    const page = await browser.newPage({ viewport: { width: 1050, height: 790 } })
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('response', (response) => {
      if (response.url().startsWith(origin + '/api/')) requests.push(response.status())
    })
    await lowDetail(page)
    await page.context().route(issuer + '/**', async (route) => {
      scriptRequests++
      const token = await sign()
      const body = route.request().url().endsWith('ui.browser.js')
        ? 'window.__internal_ClerkUICtor=class{}'
        : `window.Clerk={
          user:{id:'${user}',primaryEmailAddress:{emailAddress:'pilot@example.com'}},
          load:async()=>{},session:{getToken:async()=>'${token}'},
          signOut:async()=>{},addListener(fn){this.sessionChanged=fn},
          mountUserProfile(el){
            const close=document.createElement('button')
            close.textContent='End test session'
            close.onclick=()=>this.sessionChanged({user:null})
            el.append('Test profile', close)
          }
        }`
      await route.fulfill({
        contentType: 'text/javascript',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body,
      })
    })
    return page
  }

  const a = await device()
  const b = await device()
  // A browser's original Railway saves cannot follow a DNS change. Simulate
  // the legacy guest address with a distinct origin in the same browser.
  const legacy = createHost('dist', { hosts })
  const oldOrigin = await listen(legacy)
  hosts.push(new URL(oldOrigin).host)
  try {
    await a.goto(oldOrigin)
    await expect(a.locator('[data-account]:visible')).toHaveCount(0)
    await a.getByRole('link', { name: 'Play now' }).first().click()
    await button(a, 'Fly on my own').click()
    await aim(a, 'Mars')
    await openFlights(a)
    await expect(button(a, 'Account & saves')).toHaveCount(0)
    await expect(button(a, 'Import & restore')).toBeVisible()
    await expect(button(a, 'Load Exploration · Earth')).toBeEnabled()
    await expect(local(a)).toContainText('Autosaved on this device')
    const legacySlot = (await flightStorage(a, 'sol'))!.slot
    expect(legacySlot.target).toBe('mars')
    expect(legacySlot.revision).toBeGreaterThan(0)
    const exportFile = a.waitForEvent('download')
    await button(a, 'Export Exploration · Earth').click()
    const original = await readFile(await (await exportFile).path())
    await a.goto(origin)
    await homeLinks(a, false)
    await expect(a.locator('canvas')).toHaveCount(0)
    await a.getByRole('link', { name: 'Play as guest' }).first().click()
    await button(a, 'Fly on my own').click()
    await expect(a).toHaveURL(origin + '/play')
    await expect(button(a, 'Replay lesson')).toBeVisible({ timeout: 45000 })
    await expect(button(a, 'Account')).toBeVisible({ timeout: 45000 })
    await evidence(a, 'dashboard')
    await button(a, 'Account').click()
    await expect(panel(a)).toContainText('Playing as a guest')
    await a.keyboard.press('Escape')
    await expect(a.locator('#space')).toBeFocused()
    await button(a, 'Flights').click()
    await button(a, 'Account & saves').click()
    await button(a, 'Return to flight').click()
    await openFlights(a)
    await expect(button(a, 'Load Exploration · Earth')).toBeEnabled()
    await button(a, 'Account & saves').click()
    await expect(panel(a)).toContainText('Playing as a guest')
    const privacy = panel(a).getByRole('link', { name: 'Privacy policy' })
    await expect(privacy).toHaveAttribute('href', '/privacy.html')
    await expect(privacy).toHaveAttribute('target', '_blank')
    await button(a, 'Back to flights').press('Shift+Tab')
    await expect(privacy).toBeFocused()
    await panel(a).locator('input[type=file]').setInputFiles({
      name: 'first-flight.json',
      mimeType: 'application/json',
      buffer: original,
    })
    await expect(panel(a)).toContainText('You can restore one previous flight per slot')
    await button(a, 'Replace local save').click()
    await expect(panel(a)).toContainText('Go back to Saved flights', { timeout: 20000 })
    await button(a, 'Back to flights').click()
    await expect(button(a, 'Load Exploration · Earth')).toBeEnabled()
    await button(a, 'Account & saves').click()
    const imported = (await flightStorage(a, 'sol'))!.slot
    expect(imported.stamp?.savedAt).toBeUndefined()
    expect(scriptRequests).toBe(0)
    expect(requests).toEqual([])
    await evidence(a, 'guest')
    await button(a, 'Sign in or create account').click()
    await expect(button(a, 'Cancel')).toBeFocused()
    await button(a, 'Continue').click()
    await expect(a).toHaveURL(origin + '/account')
    await expect(a.getByRole('link', { name: 'Privacy policy' })).toHaveAttribute(
      'href',
      '/privacy.html',
    )
    await expect(a.getByRole('link', { name: 'About the game' })).toHaveAttribute('href', '/')
    await button(a, 'Transfer browser flights').click()
    const transfer = a.getByRole('dialog', { name: 'Transfer browser flights' })
    // The imported slot and the automatically preserved previous guest flight
    // must both make it across, with the imported flight at the head.
    await expect(transfer).toContainText('2 flights uploaded.', { timeout: 30000 })
    await button(a, 'Done').click()
    await button(a, 'Continue to flight').click()
    await openFlights(a)
    await expect(button(a, 'Load Exploration · Earth')).toBeEnabled()
    await expect(entry(a)).toHaveText('Cloud up to date')
    const accountCopy = (await flightStorage(a, 'sol', true))!.slot
    expect(accountCopy.stamp?.savedAt).toBeUndefined()
    expect(accountCopy.target).toBe('mars')
    expect(await a.evaluate(() => crossOriginIsolated)).toBe(true)
    expect(bucket.size).toBe(2)
    const first = (await history()).sol[0]!
    expect(first.sourceSavedAt).toBeNull()
    const flight = await record(first.id)
    const copy = await storage.read(issuer + '/' + user, 'sol', first.id)
    expect(first.digest).toBe(imported.digest)
    // Import assigned a device revision. The actual flight must still be identical.
    expect(JSON.parse(copy!.data.toString('utf8')).record).toEqual(
      JSON.parse(original.toString('utf8')).record,
    )
    expect(JSON.parse(original.toString('utf8')).record).toMatchObject({
      version: 7,
      shipLog: { berth: null, calls: [], outfit: { finish: 'ivory', payload: 'standard' } },
      surface: null,
      expedition: { walker: null, samples: [] },
    })

    await b.goto(origin)
    // This device has a Clerk session but has not selected a pilot yet.
    await b.getByRole('link', { name: 'Get started' }).last().click()
    await expect(b).toHaveURL(origin + '/account?signup')
    await button(b, 'Continue to flight').click()
    await expect(b).toHaveURL(origin + '/play')
    await expect(button(b, 'Account')).toBeVisible({ timeout: 45000 })
    expect((await flightStorage(b, 'sol', true))?.slot.digest).toBe(accountCopy.digest)
    await button(b, 'Account').click()
    await expect(panel(b)).toContainText('Cloud up to date')
    await expect(panel(b)).toContainText('pilot@example.com')
    await expect(panel(b).getByRole('link', { name: 'Manage account' })).toHaveAttribute(
      'href',
      '/account?manage',
    )
    await evidence(b, 'pilot')
    await button(b, 'Return to flight').click()
    await b.setViewportSize({ width: 390, height: 844 })
    await button(b, 'Flights').click()
    await button(b, 'Account & saves').click()
    await expect(panel(b).getByRole('link', { name: 'Manage account' })).toBeVisible()
    expect(await panel(b).evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    await evidence(b, 'pilot-mobile')
    await button(b, 'Switch to guest').click()
    await expect(button(b, 'Cancel')).toBeFocused()
    await button(b, 'Cancel').click()
    await b.setViewportSize({ width: 1050, height: 790 })
    await button(b, 'Return to flight').click()
    await openFlights(b)
    await expect(entry(b)).toHaveText('Cloud up to date', { timeout: 30000 })
    const beforeSun = (await flightStorage(b, 'sol', true))!.slot.revision!

    await a.context().setOffline(true)
    await fly(a, 'Moon')
    await expect(entry(a)).toHaveText(/retry online/)
    expect((await flightStorage(a, 'sol', true))?.slot.pending).toBeTruthy()
    // Hold back the write receipt. A previous successful sync must not
    // make the new revision look safe to open on a second device.
    const endpoint = origin + '/api/saves/sol'
    let held = false
    let resume!: () => void
    const release = new Promise<void>((resolve) => {
      resume = resolve
    })
    await b.route(
      endpoint,
      async (route) => {
        held = true
        await release
        await route.continue()
      },
      { times: 1 },
    )
    try {
      await fly(b, 'Sun')
      await expect.poll(() => held, { timeout: 30000 }).toBe(true)
      await expect(entry(b)).toContainText('Checking cloud saves')
      expect((await flightStorage(b, 'sol', true))?.slot.pending).toBeTruthy()
    } finally {
      resume()
    }
    await expect(entry(b)).toHaveText('Cloud up to date')
    const synced = (await flightStorage(b, 'sol', true))!.slot
    expect(synced.pending).toBeUndefined()
    expect(synced.revision).toBeGreaterThan(beforeSun)
    expect(synced.target).toBe('sun')
    expect((await history()).sol[0]?.digest).toBe(synced.digest)
    await evidence(b, 'synced')
    await expect.poll(async () => (await history()).sol.length).toBe(3)
    await a.context().setOffline(false)
    await expect(entry(a)).toHaveText(/choose which to keep/i, { timeout: 15000 })
    await expect(local(a)).toContainText('Autosaved on this device')
    await a.reload()
    await expect(button(a, 'Review cloud save for Exploration · Earth')).toBeVisible({
      timeout: 20000,
    })
    await button(a, 'Review cloud save for Exploration · Earth').click()
    await expect(button(a, 'Cancel')).toBeFocused()
    await expect(button(a, 'Replace device save')).toHaveAccessibleDescription(
      /Cloud · Earth orbit/,
    )
    await button(a, 'Cancel').click()
    await button(a, 'Continue Exploration · Earth').click()
    await openFlights(a)
    await expect(entry(a)).toHaveText(/choose which to keep/i)
    await button(a, 'Account & saves').click()
    await expect(button(a, 'Keep device save')).toBeVisible()
    await evidence(a, 'conflict')
    await a.setViewportSize({ width: 360, height: 740 })
    await expect(button(a, 'Use cloud save')).toBeVisible()
    await evidence(a, 'conflict-mobile')
    expect(await panel(a).evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    await button(a, 'Keep device save').click()
    await button(a, 'Keep device save').click()
    await expect
      .poll(async () => (await record((await history()).sol[0]!.id)).voyage.snapshot.targetId)
      .toBe('moon')
    await expect(panel(a).locator('header p')).toHaveText('Cloud up to date')
    for (const { id } of (await history()).sol.slice(0, 2))
      expect(await record(id)).not.toEqual(flight)
    // A coast autosave can also enter the three retained cloud versions.
    // Compare the restored record with the exact version chosen below.
    const oldest = (await history()).sol.at(-1)!
    const prior = await record(oldest.id)
    await panel(a).locator('summary').click()
    await panel(a).getByRole('button', { name: 'Restore this version' }).last().click()
    await button(a, 'Replace local save').click()
    await expect(panel(a)).toContainText('Go back to Saved flights', { timeout: 20000 })
    await expect.poll(async () => (await history()).sol.at(-1)?.id).not.toBe(oldest.id)
    expect(await record((await history()).sol[0]!.id)).toEqual(prior)
    await expect(button(a, 'Restore previous local save')).toBeVisible()
    await evidence(a, 'restored-mobile')
    // Resolve the next conflict in the opposite direction. The discarded
    // local version remains available, and the server head does not move.
    const before = (await history()).sol
    await fly(b, 'Mars')
    await expect(entry(b)).toHaveText(/choose which to keep/i, { timeout: 15000 })
    await button(b, 'Account & saves').click()
    await button(b, 'Use cloud save').click()
    await button(b, 'Replace local save').click()
    await expect(panel(b)).toContainText('Go back to Saved flights', { timeout: 20000 })
    await expect(button(b, 'Restore previous local save')).toBeVisible()
    await expect(panel(b).locator('header p')).toHaveText('Cloud up to date')
    expect((await history()).sol).toEqual(before)
    // Clerk reports the same loss of the active user after sign-out or
    // self-deletion. The open game should stop exposing the old cloud list.
    const settings = await openProfile(b)
    await button(settings, 'End test session').click()
    await expect(settings).toHaveURL(origin + '/')
    await homeLinks(settings, false)
    await settings.close()
    await b.bringToFront()
    await expect(panel(b)).toContainText('Sync paused · Sign in again')
    await expect(panel(b)).not.toContainText('pilot@example.com')
    await expect(panel(b).locator('summary')).toHaveCount(0)
    await button(b, 'Switch to guest').click()
    await button(b, 'Switch to guest').click()
    // Device B has flown only as a pilot. Its first guest flight gets
    // the same choice as a new guest arriving from the homepage.
    await expect(b.getByRole('heading', { name: 'Your first orbit' })).toBeFocused()
    await evidence(b, 'first-guest')
    await button(b, 'Fly on my own').click()
    await expect(button(b, 'Account')).toBeVisible({ timeout: 45000 })
    await button(b, 'Account').click()
    await expect(panel(b)).toContainText('Playing as a guest')
    await a.bringToFront()
    const profile = await openProfile(a)
    await expect(profile.getByText(/then Delete account/)).toBeVisible()
    await profile.goto(origin)
    await homeLinks(profile, true)
    await profile.locator('header').getByRole('link', { name: 'Account' }).click()
    await expect(profile).toHaveURL(origin + '/account?manage')
    await expect(profile.getByText('Test profile')).toBeVisible()
    await profile.close()
    await a.bringToFront()
    await expect(panel(a)).toBeVisible()
    await button(a, 'Sign out').click()
    await expect(button(a, 'Cancel')).toBeFocused()
    await button(a, 'Sign out').click()
    await expect(a).toHaveURL(origin + '/')
    await homeLinks(a, false, true)
    // A returning guest with a save should bypass setup even if their
    // tutorial preference predates this release.
    await a.evaluate(() => localStorage.removeItem('tgu.firstOrbit.dismissed.v1'))
    await a.getByRole('link', { name: 'Continue playing' }).last().click()
    await a.setViewportSize({ width: 1050, height: 790 })
    await openFlights(a)
    await expect(entry(a)).toHaveText('Playing as a guest')
    await expect(a.locator('[data-slot=sol] .record')).toContainText(importedOrbit)
    const guest = (await flightStorage(a, 'sol'))!
    expect(guest.slot).toEqual(imported)
    expect(guest.backup).toBeTruthy()
    await button(a, 'Account & saves').click()
    const file = panel(a).locator('input[type=file]')
    await file.setInputFiles({
      name: 'invalid.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{}'),
    })
    await expect(panel(a)).toContainText('Could not verify')
    const unsupported = JSON.parse(original.toString('utf8'))
    unsupported.record.version = 999
    await file.setInputFiles({
      name: 'future.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(unsupported)),
    })
    await button(a, 'Replace local save').click()
    await expect(panel(a)).toContainText('Could not verify')
    await expect(panel(a)).toContainText(importedOrbit)
    expect(await flightStorage(a, 'sol')).toEqual(guest)
    await file.setInputFiles({
      name: 'flight.json',
      mimeType: 'application/json',
      buffer: original,
    })
    await button(a, 'Replace local save').click()
    await expect(panel(a)).toContainText('already saved on this device', { timeout: 20000 })
    await evidence(a, 'duplicate-import')
    await a.keyboard.press('Escape')
    await expect(a.locator('[data-slot=sol] .record')).toContainText(importedOrbit)
    expect(await flightStorage(a, 'sol')).toEqual(guest)
    await a.goto(oldOrigin + '/play')
    await openFlights(a)
    expect((await flightStorage(a, 'sol'))?.slot).toEqual(legacySlot)
    await expect(a.locator('[data-slot=sol] .record')).toContainText(orbit)
    await button(a, 'Import & restore').click()
    await expect(a.getByRole('dialog', { name: 'Import & restore' })).toContainText(orbit)
    expect(errors).toEqual([])
    expect(requests.filter((status) => status !== 200)).toEqual([])
  } finally {
    await Promise.all([a.close(), b.close()])
    legacy.closeAllConnections()
    await legacy[Symbol.asyncDispose]()
    await close()
  }
})
