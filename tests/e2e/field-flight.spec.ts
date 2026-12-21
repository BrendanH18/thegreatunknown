import { randomUUID } from 'node:crypto'
import type { RequestListener } from 'node:http'
import { expect, test, type Page } from '@playwright/test'
import { saveApi } from '../../tools/cloud/api.ts'
import { accountHeaders } from '../../tools/cloud/server.ts'
import { createHost } from '../../tools/host.ts'
import { issuer, key, listen, signing, testStorage } from '../cloudFixture.ts'

const ready = { timeout: 60000 }
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const walking = (page: Page) => page.getByRole('region', { name: 'Surface expedition' })

// Use an isolated API and a locally signed identity only in the Chromium
// project. The hosted test and the other browsers exercise a local guest.
async function fieldPilot() {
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
  const server = createHost('dist', { hosts, cloud })
  const origin = await listen(server)
  cloud.host = new URL(origin).host
  hosts.push(cloud.host)
  const serve = saveApi({ origin, issuer, storage, authenticate: auth.authenticate(origin) })
  return {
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
      await button(page, 'Use cloud saves').click()
      await expect(page).toHaveURL(origin + '/play')
    },
    async check() {
      const owner = issuer + '/' + user
      const [version] = (await storage.history(owner)).sandbox
      const copy = await storage.read(owner, 'sandbox', version!.id)
      const { record } = JSON.parse(copy!.data.toString('utf8'))
      expect(record.expedition.walker.bodyId).toBe('moon')
      expect(record.expedition.samples).toHaveLength(1)
    },
    async close() {
      server.closeAllConnections()
      await server[Symbol.asyncDispose]()
      await close()
    },
  }
}

test('walk to an outcrop, save outside, restore on a second device and board', async ({
  page,
  browser,
}, info) => {
  test.setTimeout(360000)
  const errors: string[] = []
  const pilot = info.project.name === 'chromium' ? await fieldPilot() : undefined
  const capture = async (p: Page, view: string) => {
    if (process.env.FIELD_CAPTURE)
      await p.screenshot({
        path: 'artifacts/expansion/field/live/' + info.project.name + '-' + view + '.png',
      })
  }
  async function open(p: Page) {
    p.on('pageerror', (error) => errors.push(error.message))
    await p.addInitScript(() => {
      localStorage.setItem(
        'thegreatunknown.settings.v1',
        JSON.stringify({ preset: 'low', scale: 0.5 }),
      )
    })
    if (pilot) await pilot.signIn(p)
    else await p.goto('/play')
    await expect(p.locator('body')).toHaveAttribute('data-flight', 'active', ready)
  }
  try {
    await page.setViewportSize({ width: 1280, height: 760 })
    await open(page)
    const click = (name: string) => button(page, name).click()
    await click('Flights')
    await click('New & saved flights')
    await click('Landing')
    await page.getByLabel('Seed', { exact: true }).fill('1')
    await click('Practice landing')
    await click('Start flight')
    const lander = page.locator('.landingDeck:visible')
    await expect(lander.locator('.ldBody')).toHaveText('Moon', ready)
    await lander.locator('.ldSettle').click()
    await lander.locator('.ldPace').click()
    await expect(button(page, 'Step outside')).toBeEnabled({ timeout: 160000 })
    const fuel = await lander.locator('.ldFuel').innerText()
    await click('Step outside')
    await expect(walking(page)).toBeVisible()
    await expect(button(page, 'Launch')).toBeHidden()
    const sample = button(page, 'Collect sample')
    await expect(sample).toBeDisabled()
    await click('Face target')
    await capture(page, 'egress')
    await page.locator('#space').focus()
    await page.keyboard.down('w')
    try {
      await expect(sample).toBeEnabled(ready)
    } finally {
      await page.keyboard.up('w')
    }
    await expect(button(page, 'Board')).toBeDisabled()
    await sample.click()
    await expect(sample).toBeDisabled()
    await capture(page, 'sample')
    await click('Field log')
    await expect(button(page, 'Close field log')).toBeVisible()
    const entry = page.getByRole('dialog', { name: 'Field log' }).getByRole('listitem')
    await expect(entry).toHaveCount(1)
    await expect(entry).toContainText('Moon')
    await expect(entry).toContainText('orange glass beads')
    const description = await entry.innerText()
    await capture(page, 'log')
    await click('Close field log')
    await click('Flights')
    await click('New & saved flights')
    await click('Save flight')
    await expect(page.locator('.flight-menu > .notice')).toContainText(
      pilot ? 'Cloud copy confirmed' : 'Flight saved on this device',
      ready,
    )
    await pilot?.check()
    const storageState = pilot ? undefined : await page.context().storageState({ indexedDB: true })
    const baseURL = new URL(page.url()).origin
    await page.close()

    const mobile = await browser.newContext({
      baseURL,
      hasTouch: true,
      isMobile: true,
      viewport: { width: 390, height: 844 },
      ...(storageState && { storageState }),
    })
    try {
      const p = await mobile.newPage()
      const tap = (name: string) => button(p, name).tap()
      await open(p)
      await tap('Flights')
      if (pilot) {
        await tap('Account & saves')
        await expect(p.getByLabel('Save mode')).toHaveValue('sandbox', ready)
        await tap('Restore from cloud')
        await tap('Import save')
        await expect(p.getByRole('dialog', { name: 'Account & saves' })).toContainText(
          'Choose Saved flights',
          ready,
        )
        await tap('Saved flights')
      } else await tap('New & saved flights')
      // Stable Chrome caches the failed import. The next Load must
      // retry the deck with its styles and leave the original slot alone.
      if (info.project.name === 'chrome' || info.project.name === 'dev') {
        await p.route(/\/assets\/landing-[\w-]+\.js$/, (route) => route.abort(), { times: 1 })
        await tap('Load Sandbox')
        await tap('Load flight')
        await expect(p.locator('.flight-menu > .notice')).toContainText(
          'Surface download interrupted',
          ready,
        )
        await expect(walking(p)).toHaveCount(0)
      }
      await tap('Load Sandbox')
      await tap('Load flight')
      await expect(walking(p)).toBeVisible(ready)
      await expect(p.locator('.landingDeck:visible')).toHaveCSS('position', 'fixed')
      const board = button(p, 'Board')
      await expect(board).toBeDisabled()
      await tap('Field log')
      const restored = p.getByRole('dialog', { name: 'Field log' }).getByRole('listitem')
      await expect(restored).toHaveText(description, { useInnerText: true })
      await tap('Close field log')
      await tap('Guide to ship')
      await tap('Face target')
      await capture(p, 'return')
      const key = button(p, 'Walk forward')
      await key.hover()
      await p.mouse.down()
      try {
        await expect(board).toBeEnabled(ready)
      } finally {
        await p.mouse.up()
      }
      await capture(p, 'boarding')
      await board.tap()
      await expect(walking(p)).toBeHidden()
      await expect(button(p, 'Field log')).toContainText('1 sample')
      await tap('Field log')
      await expect(restored).toHaveText(description, { useInnerText: true })
      await tap('Close field log')
      await expect(p.locator('.landingDeck:visible .ldFuel')).toHaveText(fuel)
      await tap('Launch')
      await expect(p.locator('.landingDeck:visible .ldMotion')).toContainText('Up', ready)
      await expect(p.locator('.landingDeck:visible .ldFuel')).not.toHaveText(fuel, ready)
      expect(errors).toEqual([])
    } finally {
      await mobile.close()
    }
  } finally {
    await pilot?.close()
  }
})
