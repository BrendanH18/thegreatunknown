import { randomUUID } from 'node:crypto'
import type { RequestListener } from 'node:http'
import { expect, type Page } from '@playwright/test'
import { saveApi } from '../../tools/cloud/api.ts'
import { accountHeaders } from '../../tools/cloud/server.ts'
import { createHost, type Deployment } from '../../tools/host.ts'
import { issuer, key, listen, signing, testStorage } from '../cloudFixture.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
// Use an isolated API and a locally signed identity only in the Chromium
// project. The hosted test and the other browsers exercise a local guest.
export async function testPilot(reporting?: Deployment['reporting']) {
  const auth = await signing()
  const { storage, close } = testStorage()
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
    async signIn(page: Page) {
      await page.context().route(issuer + '/**', async (route) => {
        const token = await auth.token(origin, user)
        await route.fulfill({
          contentType: 'text/javascript',
          headers: { 'Access-Control-Allow-Origin': '*' },
          body: route.request().url().endsWith('ui.browser.js')
            ? 'window.__internal_ClerkUICtor=class{}'
            : `window.Clerk={user:{id:'${user}'},load:async()=>{},session:{getToken:async()=>'${token}'},signOut:async()=>{},addListener(){}}`,
        })
      })
      await page.goto(origin + '/account')
      await button(page, 'Continue to flight').click()
      await expect(page).toHaveURL(origin + '/play')
    },
    async saved(mode: 'sandbox' | 'sol') {
      const owner = issuer + '/' + user
      const [version] = (await storage.history(owner))[mode]
      const copy = await storage.read(owner, mode, version!.id)
      const { record } = JSON.parse(copy!.data.toString('utf8'))
      return record
    },
    async close() {
      server.closeAllConnections()
      await server[Symbol.asyncDispose]()
      await close()
    },
  }
}
