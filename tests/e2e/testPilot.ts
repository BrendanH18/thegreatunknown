import { randomUUID } from 'node:crypto'
import type { RequestListener } from 'node:http'
import { expect, type Browser, type Page } from '@playwright/test'
import type { Mode } from '../../src/core/contracts'
import { saveApi } from '../../tools/cloud/api.ts'
import { accountHeaders } from '../../tools/cloud/server.ts'
import { createHost, type Deployment } from '../../tools/host.ts'
import { issuer, key, listen, signing, testStorage } from '../cloudFixture.ts'
import { loadableSlot } from './flightAutosave.ts'
import { mobileEmulation } from './touch.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const ready = { timeout: 60_000 }

// Serve the production build with an isolated API and a locally signed identity.
export async function pilotHost(reporting?: Deployment['reporting']) {
  const auth = await signing()
  const { storage, bucket, close } = testStorage()
  const user = 'user_' + randomUUID()
  const hosts: string[] = []
  const cloud = {
    host: '',
    key,
    api: ((req, res) => serve(req, res)) as RequestListener,
    headers: (interactive: boolean, agent: string) => accountHeaders(issuer, interactive, agent),
  }
  const server = createHost('dist', { hosts, cloud, ...(reporting && { reporting }) })
  const origin = await listen(server)
  cloud.host = new URL(origin).host
  hosts.push(cloud.host)
  const serve = saveApi({ origin, issuer, storage, authenticate: auth.authenticate(origin) })
  return {
    origin,
    hosts,
    storage,
    bucket,
    user,
    token: () => auth.token(origin, user),
    async close() {
      server.closeAllConnections()
      await server[Symbol.asyncDispose]()
      await close()
    },
  }
}

export async function testPilot(reporting?: Deployment['reporting']) {
  const { origin, storage, user, token: sign, close } = await pilotHost(reporting)
  return {
    origin,
    async signIn(page: Page) {
      // The server takes a token for five minutes. Renew it on a long flight, as Clerk does.
      const renew = 'renew_' + user
      await page
        .context()
        .exposeFunction(renew, sign)
        .catch((error: Error) => {
          if (!error.message.includes('already registered')) throw error
        })
      await page.context().route(issuer + '/**', async (route) => {
        const token = await sign()
        await route.fulfill({
          contentType: 'text/javascript',
          headers: { 'Access-Control-Allow-Origin': '*' },
          body: route.request().url().endsWith('ui.browser.js')
            ? 'window.__internal_ClerkUICtor=class{}'
            : `{
                let token='${token}',at=Date.now()
                const getToken=async()=>{
                  if(Date.now()-at>240000){token=await window['${renew}']();at=Date.now()}
                  return token
                }
                window.Clerk={user:{id:'${user}'},load:async()=>{},session:{getToken},signOut:async()=>{},addListener(){}}
              }`,
        })
      })
      await page.goto(origin + '/account')
      await button(page, 'Continue to flight').click()
      await expect(page).toHaveURL(origin + '/play')
    },
    async saved(mode: Mode, deviceDigest?: string) {
      const owner = issuer + '/' + user
      const [version] = (await storage.history(owner))[mode]
      if (deviceDigest) expect(version?.digest).toBe(deviceDigest)
      const copy = await storage.read(owner, mode, version!.id)
      const { record } = JSON.parse(copy!.data.toString('utf8'))
      return record
    },
    close,
  }
}
type Pilot = Awaited<ReturnType<typeof testPilot>>

// Take the mode link on the second device before ordinary /play can
// download the cloud flight. This journey exercises Restore and Load.
export async function enter(page: Page, fresh: boolean, pilot?: Pilot) {
  if (pilot) {
    if (fresh)
      await page.route(
        pilot.origin + '/play',
        (route) => route.fulfill({ status: 302, headers: { Location: '/play?mode=sol' } }),
        { times: 1 },
      )
    await pilot.signIn(page)
  } else await page.goto('/play?mode=sol')
  if (fresh) {
    // An occupied Earth slot (local or cloud) now requires an explicit
    // choice before we can inspect it from a fresh, unedited preview.
    const restart = button(page, 'Start over…')
    await expect(restart.or(page.locator('body[data-flight=active]'))).toBeVisible(ready)
    if (await restart.isVisible()) {
      await restart.click()
      await button(page, 'Start flight').click()
    }
  }
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', ready)
}

// Close the desktop page and carry a guest's saves to a phone.
export async function openPhone(page: Page, browser: Browser, pilot?: Pilot) {
  const storageState = pilot ? undefined : await page.context().storageState({ indexedDB: true })
  const baseURL = new URL(page.url()).origin
  await page.close()
  return browser.newContext({
    baseURL,
    hasTouch: true,
    isMobile: mobileEmulation(browser.browserType().name()),
    viewport: { width: 390, height: 844 },
    ...(storageState && { storageState }),
  })
}

export async function restore(page: Page, mode: 'sandbox' | 'sol', pilot?: Pilot) {
  const tap = (name: string) => button(page, name).tap()
  await tap('Flights')
  if (pilot) {
    await tap('Account & saves')
    // An earlier visit to Flights may also have autosaved the starting orbit.
    const panel = page.getByRole('dialog', { name: 'Account & saves' })
    await panel.getByLabel('Save slot').selectOption(mode)
    await expect(button(page, 'Restore from cloud')).toBeEnabled(ready)
    await tap('Restore from cloud')
    await tap('Import save')
    await expect(panel).toContainText('Choose Saved flights', ready)
    await tap('Saved flights')
  } else await tap('New & saved flights')
  return loadableSlot(page, mode, !!pilot)
}
