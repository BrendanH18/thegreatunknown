import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import type { RequestListener } from 'node:http'
import { expect, test, type Page } from '@playwright/test'
import { createHost } from '../../tools/host.ts'
import { saveApi } from '../../tools/cloud/api.ts'
import { accountHeaders } from '../../tools/cloud/server.ts'
import { issuer, key, listen, signing, testStorage } from '../cloudFixture.ts'
import { flightStorage } from './flightStorage'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const panel = (page: Page) => page.getByRole('dialog', { name: 'Account & saves', exact: true })
async function homeLinks(page: Page, selected: boolean, guestSave = false) {
  const header = page.locator('header [data-account]')
  await expect(header).toBeVisible()
  await expect(header).toHaveText(selected ? 'Account' : 'Sign in')
  await expect(header).toHaveAttribute('href', selected ? '/account?manage' : '/account')
  await expect(page.locator('.intro [data-cloud]')).toBeVisible()
  await expect(page.locator('#launch [data-cloud]')).toContainText('Pick up where you left off')
  await expect(page.locator('.launch-note')).toContainText(
    selected
      ? 'Manual saves sync'
      : guestSave
        ? 'guest flight is saved'
        : 'Sign in to save your sessions to the cloud.',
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
const receipt = (page: Page) => page.locator('.flight-menu > .notice')
// The journey can cross midnight, when Saved today becomes a calendar date.
const orbit = /Earth orbit .*Saved (today|[A-Z][a-z]{2,3}\.? \d{1,2}, \d{4}) at/

async function openFlights(page: Page) {
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 45000 })
  await button(page, 'Flights').click()
  await button(page, 'New & saved flights').click()
  await expect(button(page, 'Save flight')).toBeEnabled({ timeout: 20000 })
}

// A flight saved before its first tick would match the original exactly.
async function aim(page: Page, target: string) {
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 45000 })
  await button(page, 'Select target').click()
  await button(page, target).click()
}

async function replace(page: Page) {
  await button(page, 'Save flight').click()
  await button(page, 'Replace save').click()
  await expect(button(page, 'Save flight')).toBeEnabled({ timeout: 20000 })
}

async function evidence(page: Page, name: string) {
  const path = process.env.TGU_CLOUD_EVIDENCE
  if (path)
    await page.screenshot({ path: path + '/' + test.info().project.name + '-' + name + '.png' })
}

// A test-only Clerk script serves a locally signed token. The actual browser,
// production build, HTTP authorization checks and IDB transactions all run.
test('a guest brings a flight to two devices, handles a conflict and restores an older save', async ({
  browser,
}) => {
  test.setTimeout(240000)
  const auth = await signing()
  const { storage, close, bucket } = testStorage()
  const user = 'user_' + randomUUID()
  const history = () => storage.history(issuer + '/' + user)
  const record = async (id: string) => {
    const copy = await storage.read(issuer + '/' + user, 'sol', id)
    return JSON.parse(copy!.data.toString('utf8')).record
  }
  const errors: string[] = []
  const requests: number[] = []
  const cloud = {
    host: '',
    key,
    api: ((req, res) => serve(req, res)) as RequestListener,
    headers: (interactive: boolean, agent: string) => accountHeaders(issuer, interactive, agent),
  }
  const hosts: string[] = []
  const server = createHost('dist', { hosts, cloud })
  const origin = await listen(server)
  cloud.host = new URL(origin).host
  hosts.push(cloud.host)
  const serve = saveApi({ origin, issuer, storage, authenticate: auth.authenticate(origin) })
  let scriptRequests = 0
  async function device() {
    const page = await browser.newPage({ viewport: { width: 1050, height: 790 } })
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('response', (response) => {
      if (response.url().startsWith(origin + '/api/')) requests.push(response.status())
    })
    await page.addInitScript(() => {
      localStorage.setItem('thegreatunknown.settings.v1', JSON.stringify({ scale: 0.5 }))
    })
    await page.context().route(issuer + '/**', async (route) => {
      scriptRequests++
      const token = await auth.token(origin, user)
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
    await openFlights(a)
    await expect(button(a, 'Account & saves')).toHaveCount(0)
    await expect(button(a, 'Import & restore')).toBeVisible()
    await button(a, 'Save flight').click()
    await expect(button(a, 'Load Sol Campaign')).toBeEnabled()
    await expect(receipt(a)).toHaveText('Flight saved on this device')
    expect((await flightStorage(a, 'sol'))?.manual.revision).toBe(1)
    const exportFile = a.waitForEvent('download')
    await button(a, 'Export Sol Campaign').click()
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
    await expect(button(a, 'Load Sol Campaign')).toBeDisabled()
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
    await button(a, 'Import save').click()
    await expect(panel(a)).toContainText('Go back to Saved flights', { timeout: 20000 })
    await button(a, 'Back to flights').click()
    await expect(button(a, 'Load Sol Campaign')).toBeEnabled()
    await button(a, 'Account & saves').click()
    const originalDate = (await flightStorage(a, 'sol'))?.manual.stamp?.savedAt
    expect(originalDate).toBeGreaterThan(0)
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
    await button(a, 'Continue to flight').click()
    await aim(a, 'Moon')
    await openFlights(a)
    await expect(button(a, 'Load Sol Campaign')).toBeDisabled()
    await expect(entry(a)).toHaveText('Cloud up to date')
    await button(a, 'Account & saves').click()
    await button(a, 'Copy guest save').click()
    await button(a, 'Import save').click()
    await expect(panel(a)).toContainText('Go back to Saved flights', { timeout: 20000 })
    await expect.poll(async () => (await history()).sol.length).toBe(1)
    expect((await flightStorage(a, 'sol', true))?.manual.stamp?.savedAt).toBe(originalDate)
    await button(a, 'Back to flights').click()
    await expect(button(a, 'Load Sol Campaign')).toBeEnabled()
    await expect(entry(a)).toHaveText('Cloud up to date')
    expect(await a.evaluate(() => crossOriginIsolated)).toBe(true)
    expect(bucket.size).toBe(1)
    const first = (await history()).sol[0]!
    const flight = await record(first.id)
    const copy = await storage.read(issuer + '/' + user, 'sol', first.id)
    expect(copy?.data).toEqual(original)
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
    await expect(button(b, 'Continue Sol Campaign')).toHaveAccessibleDescription(
      new RegExp('Cloud · ' + orbit.source),
      { timeout: 20000 },
    )
    await button(b, 'New flight').click()
    await expect(button(b, 'Account')).toBeVisible({ timeout: 45000 })
    await button(b, 'Account').click()
    await expect(panel(b)).toContainText('Cloud save available')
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
    await button(b, 'Restore from cloud').click()
    await button(b, 'Import save').click()
    await expect(panel(b)).toContainText('Choose Saved flights', { timeout: 20000 })
    await button(b, 'Saved flights').click()
    await expect(button(b, 'Load Sol Campaign')).toBeEnabled()
    await button(b, 'Load Sol Campaign').click()
    await button(b, 'Load flight').click()
    await expect(button(b, 'Flights')).toBeVisible({ timeout: 30000 })
    await aim(b, 'Sun')
    await openFlights(b)

    await a.context().setOffline(true)
    await replace(a)
    await expect(entry(a)).toHaveText(/retry online/)
    await expect(receipt(a)).toContainText('Flight saved on this device · Sync paused')
    expect((await flightStorage(a, 'sol', true))?.manual.revision).toBe(2)
    // Hold back the write receipt. A previous successful sync must not
    // make the new revision look safe to open on a second device.
    const endpoint = origin + '/api/saves/sol'
    let resume!: () => void
    const release = new Promise<void>((resolve) => {
      resume = resolve
    })
    await b.route(
      endpoint,
      async (route) => {
        await release
        await route.continue()
      },
      { times: 1 },
    )
    try {
      await Promise.all([b.waitForRequest(endpoint, { timeout: 20000 }), replace(b)])
      await expect(receipt(b)).toContainText('Flight saved on this device · Checking cloud saves')
    } finally {
      resume()
    }
    await expect(receipt(b)).toContainText('Flight saved on this device · Cloud copy confirmed')
    expect((await flightStorage(b, 'sol', true))?.manual.revision).toBe(2)
    await evidence(b, 'synced')
    await expect.poll(async () => (await history()).sol.length).toBe(2)
    await a.context().setOffline(false)
    await expect(entry(a)).toHaveText(/choose which to keep/i, { timeout: 15000 })
    await expect(receipt(a)).toContainText('Two saves · Choose which to keep')
    await a.reload()
    await expect(button(a, 'Review cloud save for Sol Campaign')).toBeVisible({
      timeout: 20000,
    })
    await button(a, 'Review cloud save for Sol Campaign').click()
    await expect(button(a, 'Cancel')).toBeFocused()
    await expect(button(a, 'Replace device save')).toHaveAccessibleDescription(
      /Cloud · Earth orbit/,
    )
    await button(a, 'Cancel').click()
    await button(a, 'Continue Sol Campaign').click()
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
    await expect.poll(async () => (await history()).sol.length).toBe(3)
    await expect(panel(a).locator('header p')).toHaveText('Cloud up to date')
    for (const { id } of (await history()).sol.slice(0, 2))
      expect(await record(id)).not.toEqual(flight)
    await panel(a).locator('summary').click()
    await panel(a).getByRole('button', { name: 'Restore this version' }).last().click()
    await button(a, 'Replace local save').click()
    await expect(panel(a)).toContainText('Go back to Saved flights', { timeout: 20000 })
    await expect.poll(async () => (await history()).sol.at(-1)?.id).not.toBe(first.id)
    expect(await record((await history()).sol[0]!.id)).toEqual(flight)
    await expect(button(a, 'Restore previous local save')).toBeVisible()
    await evidence(a, 'restored-mobile')
    // Resolve the next conflict in the opposite direction. The discarded
    // local version remains available, and the server head does not move.
    const before = (await history()).sol
    await replace(b)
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
    if (await a.evaluate(() => typeof indexedDB.databases === 'function'))
      await a.evaluate(() => localStorage.removeItem('tgu.firstOrbit.dismissed.v1'))
    await a.getByRole('link', { name: 'Continue playing' }).last().click()
    await a.setViewportSize({ width: 1050, height: 790 })
    await openFlights(a)
    await expect(entry(a)).toHaveText('Playing as a guest')
    await expect(a.locator('[data-slot=sol] .record')).toContainText(orbit)
    const guest = (await flightStorage(a, 'sol'))?.manual
    expect(guest?.revision).toBe(1)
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
    await expect(panel(a)).toContainText(orbit)
    expect((await flightStorage(a, 'sol'))?.manual).toEqual(guest)
    await file.setInputFiles({
      name: 'flight.json',
      mimeType: 'application/json',
      buffer: original,
    })
    await button(a, 'Replace local save').click()
    await expect(panel(a)).toContainText('Go back to Saved flights', { timeout: 20000 })
    await a.keyboard.press('Escape')
    await expect(a.locator('[data-slot=sol] .record')).toContainText(orbit)
    expect((await flightStorage(a, 'sol'))?.manual.revision).toBe(2)
    await a.goto(oldOrigin + '/play')
    await openFlights(a)
    expect((await flightStorage(a, 'sol'))?.manual.revision).toBe(1)
    await expect(a.locator('[data-slot=sol] .record')).toContainText(orbit)
    await button(a, 'Import & restore').click()
    await expect(a.getByRole('dialog', { name: 'Import & restore' })).toContainText(orbit)
    expect(errors).toEqual([])
    expect(requests.filter((status) => status !== 200)).toEqual([])
  } finally {
    await Promise.all([a.close(), b.close()])
    legacy.closeAllConnections()
    await legacy[Symbol.asyncDispose]()
    server.closeAllConnections()
    await server[Symbol.asyncDispose]()
    await close()
  }
})
