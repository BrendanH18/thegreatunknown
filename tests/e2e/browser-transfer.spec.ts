import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import type { Clerk } from '../../src/cloud/clerk'
import type { Mode } from '../../src/core/contracts'
import { packFlight } from '../../tools/cloud/storage'
import { issuer } from '../cloudFixture'
import { flightStorage } from './flightStorage'
import { lowDetail } from './lowDetail'
import { pilotHost } from './testPilot'

const selection = 'tgu-player.' + issuer
const guestDb = 'thegreatunknown-archive'
const transfer = 'Transfer browser flights'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const panel = (page: Page) => page.getByRole('dialog', { name: transfer, exact: true })
const savedAt = Date.UTC(2026, 11, 17, 8)
const legacy = (version: number) =>
  readFileSync('tests/fixtures/archive/flight-v' + version + '.txt', 'utf8')

// An Unknown pilot has jumped to Sol. Verifying this v7 record still needs
// the seeded home system, including a real star worker on the account page.
function unknown() {
  const { header, record } = JSON.parse(legacy(3))
  const { voyage } = record
  const { snapshot } = voyage
  header.mode = snapshot.journal.mode = 'unknown'
  snapshot.journal.visited.unshift('sun')
  Object.assign(voyage.prefix, { source: 'v1', time: snapshot.time, visits: 2, discoveries: 1 })
  voyage.events = []
  Object.assign(record, {
    version: 7,
    surface: null,
    expedition: { walker: null, samples: [] },
    shipLog: { outfit: { finish: 'ivory', payload: 'standard' }, berth: null, calls: [] },
    missions: { active: null, reports: [] },
  })
  return JSON.stringify({ header, record })
}

interface Seed {
  text: string
  kind?: 'backup' | 'recovery' | 'pending'
  date?: number
}

async function seed(page: Page, rows: Seed[], name = guestDb) {
  await page.evaluate(
    async ({ name, rows, savedAt }) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(name, 1)
        request.onupgradeneeded = () => request.result.createObjectStore('slots')
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
      try {
        for (const { text, kind, date = savedAt } of rows) {
          const { header, record } = JSON.parse(text)
          const { mode, revision } = header
          const bytes = new TextEncoder().encode(text)
          const hash = await crypto.subtle.digest('SHA-256', bytes)
          const digest = Array.from(new Uint8Array(hash), (v) =>
            v.toString(16).padStart(2, '0'),
          ).join('')
          const tx = db.transaction('slots', 'readwrite')
          const store = tx.objectStore('slots')
          if (kind === 'recovery')
            store.put({ id: crypto.randomUUID(), savedAt: date, record }, ['autosave', 1])
          else if (kind === 'backup') store.put({ bytes, digest }, ['before-transfer', mode])
          else {
            store.put({ bytes, digest }, mode)
            store.put(revision, ['revision', mode])
            store.put({ digest, savedAt: date }, ['saved-at', mode])
            if (kind === 'pending')
              store.put({ ...header, digest, request: crypto.randomUUID(), savedAt: date }, [
                'pending',
                mode,
              ])
          }
          await new Promise<void>((resolve, reject) => {
            tx.oncomplete = () => resolve()
            tx.onabort = () => reject(tx.error)
          })
        }
      } finally {
        db.close()
      }
    },
    { name, rows, savedAt },
  )
}

async function setup(page: Page) {
  const host = await pilotHost()
  const { origin, storage, user } = host
  const owner = issuer + '/' + user
  const errors: string[] = []
  const writes: string[] = []
  const game: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('request', (request) => {
    if (request.method() === 'PUT') writes.push(request.headers()['x-player']!)
    if (/\/assets\/(boot|render|rapier)-/.test(request.url())) game.push(request.url())
  })
  const connect = (device: Page) =>
    device.route(issuer + '/**', async (route) => {
      const body = route.request().url().endsWith('ui.browser.js')
        ? 'window.__internal_ClerkUICtor=class{}'
        : `window.Clerk={
          user:{id:'${user}',primaryEmailAddress:{emailAddress:'pilot@example.com'}},
          session:{id:'sess_test',getToken:async()=>'${await host.token()}'},
          load:async()=>{},mountUserProfile(el){el.textContent='Test profile'}
        }`
      await route.fulfill({
        contentType: 'text/javascript',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body,
      })
    })
  await connect(page)
  await page.goto(origin)
  return {
    origin,
    connect,
    user,
    writes,
    game,
    account: guestDb + '/' + owner,
    history: () => storage.history(owner),
    async publish(text: string) {
      const { mode, seed, time }: { mode: Mode; seed: number; time: number } =
        JSON.parse(text).header
      const parent = (await storage.history(owner))[mode][0]?.id ?? null
      const result = await storage.save(
        owner,
        { mode, seed, time, parent, request: randomUUID() },
        await packFlight([Buffer.from(text)]),
      )
      expect(result).not.toBeNull()
    },
    async files(mode: Mode) {
      return Promise.all(
        (await storage.history(owner))[mode].map(async ({ id }) =>
          (await storage.read(owner, mode, id))!.data.toString('utf8'),
        ),
      )
    },
    async close() {
      await host.close()
      expect(errors).toEqual([])
      expect(writes.every((owner) => owner === user)).toBe(true)
    },
  }
}

async function capture(page: Page, name: string) {
  const dir = process.env.TGU_CLOUD_EVIDENCE
  if (dir)
    await page.screenshot({ path: dir + '/' + test.info().project.name + '-' + name + '.png' })
}

test('a guest transfers a real autosave at signup, resumes and keeps flying in the cloud', async ({
  page,
}) => {
  test.setTimeout(150000)
  const pilot = await setup(page)
  const ready = { timeout: 60000 }
  const target = button(page, 'Select target')
  const dialogs: string[] = []
  page.on('dialog', (dialog) => {
    dialogs.push(dialog.type())
    void dialog.accept()
  })
  try {
    await lowDetail(page)
    await page.goto(pilot.origin + '/play')
    await button(page, 'Fly on my own').click()
    await target.click(ready)
    await button(page, 'Moon').click()
    await expect
      .poll(async () => (await flightStorage(page, 'sol'))?.slot.target, ready)
      .toBe('moon')
    expect(pilot.writes).toEqual([])
    await page.goto(pilot.origin + '/account?welcome=1')
    const guest = await flightStorage(page, 'sol')
    await button(page, transfer).click()
    await expect(panel(page)).toContainText('1 flight uploaded.')
    await button(page, 'Done').click()
    await button(page, 'Continue playing').click()
    await expect(page).toHaveURL(pilot.origin + '/play')
    await expect(target).toHaveAccessibleDescription('Moon', ready)
    await target.click()
    await button(page, 'Mars').click()
    await expect
      .poll(async () => (await flightStorage(page, 'sol', true))?.slot.target, ready)
      .toBe('mars')
    await expect
      .poll(async () => (await flightStorage(page, 'sol', true))?.slot.pending, ready)
      .toBeUndefined()
    const [latest, transferred] = await pilot.files('sol')
    expect(JSON.parse(latest!).record.voyage.snapshot.targetId).toBe('mars')
    expect(JSON.parse(transferred!).record.voyage.snapshot.targetId).toBe('moon')
    expect(await flightStorage(page, 'sol')).toEqual(guest)
    expect(dialogs).toEqual([])
  } finally {
    await pilot.close()
  }
})

test('a new pilot transfers all modes, a backup and a recovery flight without launching the game', async ({
  page,
}) => {
  const pilot = await setup(page)
  try {
    await seed(page, [
      { text: legacy(3) },
      { text: unknown() },
      { text: legacy(4), kind: 'backup' },
      { text: legacy(5) },
      { text: legacy(6), kind: 'recovery', date: savedAt + 60000 },
    ])
    const guest = await flightStorage(page, 'sandbox')
    // A different local pilot must not be opened or silently selected.
    await page.evaluate((key) => localStorage.setItem(key, 'user_Other'), selection)
    await page.addInitScript(() => {
      const open = indexedDB.open
      indexedDB.open = function (name, version) {
        if (name.endsWith('/user_Other')) throw Error('Read another account')
        return open.call(indexedDB, name, version)
      }
    })
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto(pilot.origin + '/account?welcome=1')
    await expect(button(page, transfer)).toBeVisible()
    await expect(page.locator('#cloud-choice')).toContainText('automatically')
    await expect(page.locator('body')).not.toContainText('Save flight')
    await capture(page, 'welcome')
    await button(page, transfer).click()
    await expect(panel(page)).toContainText('5 flights uploaded', { timeout: 20000 })
    await expect(panel(page)).toContainText('Earlier cloud saves')
    await capture(page, 'transferred')
    await button(page, 'Done').click()
    await expect(button(page, transfer)).toBeFocused()
    await expect(button(page, 'Continue playing')).toBeVisible()
    await expect(button(page, 'Start tutorial')).toBeVisible()
    await capture(page, 'continue')
    expect(await page.evaluate((key) => localStorage.getItem(key), selection)).toBe('user_Other')
    expect(await flightStorage(page, 'sandbox')).toEqual(guest)
    expect(await pilot.files('sol')).toEqual([legacy(3)])
    expect(await pilot.files('unknown')).toEqual([unknown()])
    expect(await pilot.files('sandbox')).toEqual([legacy(6), legacy(5), legacy(4)])
    expect((await pilot.history()).sandbox.map((save) => save.sourceSavedAt)).toEqual([
      savedAt + 60000,
      savedAt,
      null,
    ])
    const local = await flightStorage(page, 'sandbox', true)
    expect(local?.slot.stamp?.savedAt).toBe(savedAt + 60000)
    expect(local?.slot.pending).toBeUndefined()
    expect((await flightStorage(page, 'sol', true))?.slot.stamp?.savedAt).toBe(savedAt)
    expect((await flightStorage(page, 'unknown', true))?.slot.stamp?.savedAt).toBe(savedAt)
    await page.setViewportSize({ width: 1100, height: 850 })
    for (const route of ['/account', '/account?manage']) {
      await page.goto(pilot.origin + route)
      await expect(button(page, transfer)).toBeInViewport()
      if (route.endsWith('manage')) await expect(page.getByText('Test profile')).toBeVisible()
      await capture(page, route.endsWith('manage') ? 'settings' : 'account')
      await button(page, transfer).click()
      await expect(panel(page)).toContainText('5 flights already transferred', { timeout: 20000 })
      await button(page, 'Done').click()
    }
    // A later automatic upload rotates out the oldest guest backup. A
    // retry must not replace that newer progress with the old backup.
    const next = legacy(6).replace('"revision":1', '"revision":2').replace('17945.55', '17942.55')
    await pilot.publish(next)
    await button(page, transfer).click()
    await expect(panel(page)).toContainText('5 flights already transferred', { timeout: 20000 })
    expect(await pilot.files('sandbox')).toEqual([next, legacy(6), legacy(5)])
    expect(await flightStorage(page, 'sandbox', true)).toEqual(local)
    expect(pilot.writes).toHaveLength(5)
    expect(pilot.game).toEqual([])
  } finally {
    await pilot.close()
  }
})

test('a lost receipt and a failed mode retry without duplicating cloud history', async ({
  page,
}) => {
  const pilot = await setup(page)
  try {
    await seed(page, [
      { text: legacy(3) },
      { text: legacy(5) },
      { text: legacy(6), kind: 'recovery' },
    ])
    await page.goto(pilot.origin + '/account?manage')
    await page.route(
      '**/api/saves/sol',
      async (route) => {
        const result = await route.fetch()
        expect(result.status()).toBe(200)
        await route.abort()
      },
      { times: 1 },
    )
    await page.route('**/api/saves/sandbox', (route) => route.fulfill({ status: 503 }), {
      times: 1,
    })
    await button(page, transfer).click()
    await expect(panel(page)).toContainText('Could not finish Exploration · Earth, Sandbox')
    await expect(panel(page)).not.toContainText('uploaded')
    expect(await pilot.files('sol')).toEqual([legacy(3)])
    expect(await pilot.files('sandbox')).toEqual([])
    await button(page, 'Done').click()
    await button(page, transfer).click()
    await expect(panel(page)).toContainText('2 flights uploaded. 1 flight already transferred.')
    expect(await pilot.files('sol')).toEqual([legacy(3)])
    expect(await pilot.files('sandbox')).toEqual([legacy(6), legacy(5)])
    expect((await flightStorage(page, 'sol', true))?.slot.revision).toBe(1)
    expect(pilot.writes).toHaveLength(4)
  } finally {
    await pilot.close()
  }
})

test('a clean device resumes the newest guest flight after an older mode retries', async ({
  page,
  browser,
}) => {
  test.setTimeout(120000)
  const pilot = await setup(page)
  const other = await browser.newPage()
  try {
    const latest = savedAt + 60000
    await seed(page, [{ text: legacy(3) }, { text: legacy(5), date: latest }])
    await page.goto(pilot.origin + '/account?manage')
    await page.route('**/api/saves/sol', (route) => route.fulfill({ status: 503 }), { times: 1 })
    await button(page, transfer).click()
    await expect(panel(page)).toContainText('Could not finish Exploration · Earth')
    const original = (await pilot.history()).sandbox[0]!
    await button(page, 'Done').click()
    await button(page, transfer).click()
    await expect(panel(page)).toContainText('1 flight uploaded. 1 flight already transferred.')
    const history = await pilot.history()
    expect(history.sandbox).toEqual([original])
    expect(history.sol[0]!.savedAt).toBeGreaterThan(original.savedAt)

    await lowDetail(other)
    await pilot.connect(other)
    await other.goto(pilot.origin + '/account')
    await button(other, 'Continue to flight').click()
    await expect(other.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 60000 })
    expect((await flightStorage(other, 'sandbox', true))?.slot.stamp?.savedAt).toBe(latest)
    expect((await flightStorage(other, 'sol', true))?.slot.digest).toBeUndefined()
  } finally {
    await other.close()
    await pilot.close()
  }
})

test('an older backup is added behind the current flight and the most recent mode uploads last', async ({
  page,
}) => {
  const pilot = await setup(page)
  try {
    await seed(page, [
      { text: legacy(4), kind: 'backup' },
      { text: legacy(5) },
      { text: legacy(3), date: savedAt + 120000 },
    ])
    await pilot.publish(legacy(5))
    const original = (await pilot.history()).sandbox[0]
    const paths: string[] = []
    page.on('request', (request) => {
      if (request.method() === 'PUT') paths.push(new URL(request.url()).pathname)
    })
    await page.goto(pilot.origin + '/account?manage')
    await button(page, transfer).click()
    await expect(panel(page)).toContainText('2 flights uploaded. 1 flight already transferred.')
    expect(paths).toEqual(['/api/saves/sandbox/earlier', '/api/saves/sol'])
    expect((await pilot.history()).sandbox[0]).toEqual(original)
    expect(await pilot.files('sandbox')).toEqual([legacy(5), legacy(4)])
    expect((await flightStorage(page, 'sandbox', true))?.slot.version).toBe(5)
    expect((await pilot.history()).sol[0]!.savedAt).toBeGreaterThan(original!.savedAt)
  } finally {
    await pilot.close()
  }
})

test('a retry after newer play preserves the account head and remembers a completed batch', async ({
  page,
}) => {
  const pilot = await setup(page)
  try {
    await seed(page, [{ text: legacy(4), kind: 'backup' }, { text: legacy(5) }])
    await pilot.publish(legacy(5))
    await pilot.publish(legacy(6))
    const head = (await pilot.history()).sandbox[0]
    await page.goto(pilot.origin + '/account')
    // The server committed the missing backup but the tab lost the response.
    await page.route(
      '**/api/saves/sandbox/earlier',
      async (route) => {
        expect((await route.fetch()).status()).toBe(200)
        await route.abort()
      },
      { times: 1 },
    )
    await button(page, transfer).click()
    await expect(panel(page)).toContainText('Could not finish Sandbox')
    expect((await pilot.history()).sandbox[0]).toEqual(head)
    expect(await pilot.files('sandbox')).toEqual([legacy(6), legacy(5), legacy(4)])
    await button(page, 'Done').click()
    await button(page, transfer).click()
    await expect(panel(page)).toContainText('2 flights already transferred.')
    await button(page, 'Done').click()
    await pilot.publish(legacy(6).replace('"revision":1', '"revision":2'))
    await button(page, transfer).click()
    await expect(panel(page)).toContainText('2 flights already transferred.')
    expect((await flightStorage(page, 'sandbox', true))?.slot.digest).toBeUndefined()
    expect(pilot.writes).toHaveLength(1)
  } finally {
    await pilot.close()
  }
})

test('a backup older than three retained versions stays in the browser without rolling back play', async ({
  page,
}) => {
  const pilot = await setup(page)
  try {
    await seed(page, [{ text: legacy(4), kind: 'backup' }, { text: legacy(5) }])
    const guest = await flightStorage(page, 'sandbox')
    await pilot.publish(legacy(5))
    await pilot.publish(legacy(6))
    await pilot.publish(legacy(6).replace('"revision":1', '"revision":2'))
    const history = (await pilot.history()).sandbox
    await page.goto(pilot.origin + '/account')
    await button(page, transfer).click()
    await expect(panel(page)).toContainText('Older flights beyond the three cloud versions')
    expect((await pilot.history()).sandbox).toEqual(history)
    expect(await flightStorage(page, 'sandbox')).toEqual(guest)
    expect(pilot.writes).toEqual([])
  } finally {
    await pilot.close()
  }
})

test('an account interruption protects its mode while another mode transfers', async ({ page }) => {
  const pilot = await setup(page)
  try {
    await seed(page, [{ text: legacy(3) }, { text: legacy(5) }])
    await seed(page, [{ text: legacy(6), kind: 'recovery' }], pilot.account)
    const previous = await flightStorage(page, 'sandbox', true)
    await page.goto(pilot.origin + '/account?manage')
    await button(page, transfer).click()
    await expect(panel(page)).toContainText('1 flight uploaded.')
    await expect(panel(page)).toContainText('Check Sandbox')
    await expect(panel(page)).toContainText('Reopen the game to resume interrupted flights.')
    expect(await pilot.files('sol')).toEqual([legacy(3)])
    expect(await pilot.files('sandbox')).toEqual([])
    expect(await flightStorage(page, 'sandbox', true)).toEqual(previous)
  } finally {
    await pilot.close()
  }
})

test('a damaged account slot is reported as blocked even if the guest matches the cloud', async ({
  page,
}) => {
  const pilot = await setup(page)
  try {
    await seed(page, [{ text: legacy(3) }])
    await pilot.publish(legacy(3))
    await seed(page, [{ text: legacy(3).replace('"version":3', '"version":99') }], pilot.account)
    await page.goto(pilot.origin + '/account')
    await button(page, transfer).click()
    await expect(panel(page)).toContainText('Check Exploration · Earth')
    await expect(panel(page)).not.toContainText('already transferred')
    expect(pilot.writes).toEqual([])
  } finally {
    await pilot.close()
  }
})

test('the transfer transaction protects a checkpoint created while replacing the device flight', async ({
  page,
}) => {
  const pilot = await setup(page)
  try {
    await seed(page, [{ text: legacy(5) }])
    await seed(page, [{ text: legacy(4) }], pilot.account)
    const previous = await flightStorage(page, 'sandbox', true)
    await page.goto(pilot.origin + '/account')
    await button(page, transfer).click()
    await expect(button(page, 'Replace account flights')).toBeVisible()
    await page.evaluate(
      ({ name, text }) => {
        const transaction = IDBDatabase.prototype.transaction
        IDBDatabase.prototype.transaction = function (stores, mode, options) {
          if (this.name === name && mode === 'readwrite') {
            IDBDatabase.prototype.transaction = transaction
            // A closing game tab queues a checkpoint immediately before the
            // importing tab's final readwrite transaction begins.
            const tx = this.transaction('slots', 'readwrite')
            tx.objectStore('slots').put(
              {
                id: crypto.randomUUID(),
                savedAt: Date.now(),
                record: JSON.parse(text).record,
              },
              ['autosave', 1],
            )
          }
          return transaction.call(this, stores, mode, options)
        }
      },
      { name: pilot.account, text: legacy(6) },
    )
    await button(page, 'Replace account flights').click()
    await expect(panel(page)).toContainText('Check Sandbox')
    const after = await flightStorage(page, 'sandbox', true)
    expect(after?.slot).toEqual(previous?.slot)
    expect(after?.auto?.version).toBe(6)
    expect(await pilot.files('sandbox')).toEqual([legacy(5)])
  } finally {
    await pilot.close()
  }
})

test('a recovery duplicate recognises a previously uploaded higher slot revision', async ({
  page,
}) => {
  const pilot = await setup(page)
  try {
    const published = legacy(6).replace('"revision":1', '"revision":5')
    await pilot.publish(published)
    await seed(page, [
      { text: published },
      { text: legacy(6), kind: 'recovery', date: savedAt + 1 },
    ])
    await page.goto(pilot.origin + '/account')
    await button(page, transfer).click()
    await expect(panel(page)).toContainText('1 flight already transferred.')
    expect(pilot.writes).toEqual([])
    expect(await pilot.files('sandbox')).toEqual([published])
    expect((await flightStorage(page, 'sandbox', true))?.slot.stamp?.savedAt).toBe(savedAt + 1)
  } finally {
    await pilot.close()
  }
})

test('an earlier import can be adopted without another upload and an expired session cannot replace it', async ({
  page,
}) => {
  const pilot = await setup(page)
  try {
    await page.goto(pilot.origin + '/account')
    await button(page, transfer).click()
    await expect(panel(page)).toContainText('No guest flights found in this browser.')
    await button(page, 'Done').click()
    await pilot.publish(legacy(3))
    await seed(page, [{ text: legacy(3).replace('"revision":1', '"revision":8') }])
    await button(page, transfer).click()
    await expect(panel(page)).toContainText('1 flight already transferred.')
    const original = await flightStorage(page, 'sol', true)
    expect(original?.slot.revision).toBe(1)
    expect(original?.slot.stamp?.savedAt).toBe(savedAt)
    await button(page, 'Done').click()
    await seed(page, [{ text: legacy(3).replace('First Light', 'New Horizon') }])
    await button(page, transfer).click()
    await expect(button(page, 'Replace account flights')).toBeVisible()
    await page.evaluate(() => {
      const sdk = window as Window & { Clerk?: Clerk }
      sdk.Clerk!.session!.getToken = async () => null
    })
    await button(page, 'Replace account flights').click()
    await expect(panel(page)).toContainText('sign-in changed')
    expect(pilot.writes).toHaveLength(0)
    expect(await flightStorage(page, 'sol', true)).toEqual(original)
    expect(await pilot.files('sol')).toEqual([legacy(3)])
  } finally {
    await pilot.close()
  }
})

test('a pilot reviews replacement, cancels and cannot overwrite a changed cloud flight', async ({
  page,
}) => {
  const pilot = await setup(page)
  try {
    await seed(page, [{ text: legacy(4) }])
    await page.goto(pilot.origin + '/account')
    await button(page, transfer).click()
    await expect(panel(page)).toContainText('1 flight uploaded.')
    await button(page, 'Done').click()
    const previous = await flightStorage(page, 'sandbox', true)
    const head = (await pilot.history()).sandbox[0]!
    await seed(page, [{ text: legacy(6) }])
    await button(page, transfer).click()
    await expect(button(page, 'Cancel')).toBeFocused()
    await expect(panel(page)).toContainText('Device · Landed on Moon')
    await expect(panel(page)).toContainText('Cloud · Landed on Moon')
    await expect(panel(page)).toContainText('Incoming · Docked at Meridian')
    await capture(page, 'replace')
    await button(page, 'Cancel').click()
    await expect(panel(page)).toHaveCount(0)
    expect(pilot.writes).toHaveLength(1)
    await button(page, transfer).click()
    await expect(button(page, 'Replace account flights')).toBeVisible()
    await pilot.publish(legacy(5))
    const refused = page.waitForResponse((r) => r.status() === 409)
    await button(page, 'Replace account flights').click()
    expect((await refused).request().headers()['if-match']).toBe('"' + head.id + '"')
    await expect(panel(page)).toContainText('conflicts')
    expect(await flightStorage(page, 'sandbox', true)).toEqual(previous)
    await button(page, 'Done').click()
    await button(page, transfer).click()
    await button(page, 'Replace account flights').click()
    await expect(panel(page)).toContainText('1 flight uploaded.')
    expect(await pilot.files('sandbox')).toEqual([legacy(6), legacy(5), legacy(4)])
    expect((await flightStorage(page, 'sandbox', true))?.slot.revision).toBe(2)
  } finally {
    await pilot.close()
  }
})

test('a queued account flight stays intact while other valid guest records transfer', async ({
  page,
}) => {
  const pilot = await setup(page)
  try {
    const newer = legacy(6).replace('"version":6', '"version":99')
    const forged = legacy(4).replace('"name":"Sun"', '"name":"Forge"')
    await seed(page, [
      { text: legacy(3) },
      { text: newer },
      { text: forged, kind: 'backup' },
      { text: legacy(5), kind: 'recovery' },
    ])
    await seed(page, [{ text: legacy(3), kind: 'pending' }], pilot.account)
    const original = await flightStorage(page, 'sol', true)
    await page.goto(pilot.origin + '/account')
    await button(page, transfer).click()
    await expect(panel(page)).toContainText('1 flight uploaded.')
    await expect(panel(page)).toContainText('Could not verify 2 browser flights')
    await expect(panel(page)).toContainText('Check Exploration · Earth')
    expect(await flightStorage(page, 'sol', true)).toEqual(original)
    expect(await pilot.files('sol')).toEqual([])
    expect(await pilot.files('sandbox')).toEqual([legacy(5)])
  } finally {
    await pilot.close()
  }
})

test('a changed browser selection invalidates an open replacement review', async ({ page }) => {
  const pilot = await setup(page)
  try {
    await seed(page, [{ text: legacy(4) }], pilot.account)
    await pilot.publish(legacy(6).replace('17945.55', '17942.55'))
    await seed(page, [
      { text: legacy(4), kind: 'backup' },
      { text: legacy(5) },
      { text: legacy(6), kind: 'recovery' },
    ])
    await page.goto(pilot.origin + '/account')
    await button(page, transfer).click()
    await expect(button(page, 'Replace account flights')).toBeVisible()
    await expect(panel(page)).toContainText('replace the entire cloud history')
    await seed(page, [{ text: legacy(6).replace('"revision":1', '"revision":2') }], pilot.account)
    await button(page, 'Replace account flights').click()
    await expect(panel(page)).toContainText('conflicts')
    await button(page, 'Done').click()
    await button(page, transfer).click()
    await expect(panel(page)).toContainText('Device · Docked at Meridian')
    await page.evaluate((key) => localStorage.setItem(key, 'user_Other'), selection)
    await button(page, 'Replace account flights').click()
    await expect(panel(page)).toContainText('sign-in changed')
    expect(pilot.writes).toHaveLength(0)
    expect((await flightStorage(page, 'sandbox', true))?.slot.revision).toBe(2)
  } finally {
    await pilot.close()
  }
})

test('stopping a transfer after a server commit leaves the remaining modes for a safe retry', async ({
  page,
}) => {
  const pilot = await setup(page)
  let release!: () => void
  const hold = new Promise<void>((resolve) => {
    release = resolve
  })
  try {
    await seed(page, [{ text: legacy(3) }, { text: legacy(5) }])
    await page.goto(pilot.origin + '/account?welcome=1')
    await page.route(
      '**/api/saves/sol',
      async (route) => {
        await route.fetch()
        await hold
        await route.abort()
      },
      { times: 1 },
    )
    await button(page, transfer).click()
    await expect.poll(async () => (await pilot.history()).sol.length).toBe(1)
    await button(page, 'Cancel').click()
    release()
    await expect(panel(page)).toContainText('Transfer stopped')
    expect(await pilot.files('sandbox')).toEqual([])
    await button(page, 'Done').click()
    await button(page, transfer).click()
    await expect(panel(page)).toContainText('1 flight uploaded. 1 flight already transferred.')
    expect(await pilot.files('sol')).toEqual([legacy(3)])
    expect(await pilot.files('sandbox')).toEqual([legacy(5)])
    expect(pilot.writes).toHaveLength(2)
  } finally {
    release()
    await pilot.close()
  }
})

test('Account & saves transfers one copy of identical browser and recovery flights', async ({
  page,
}) => {
  test.setTimeout(90000)
  const pilot = await setup(page)
  try {
    await seed(page, [
      { text: legacy(6).replace('"revision":1', '"revision":5') },
      { text: legacy(6), kind: 'recovery', date: savedAt + 1 },
    ])
    await page.evaluate(({ selection, user }) => localStorage.setItem(selection, user), {
      selection,
      user: pilot.user,
    })
    await page.goto(pilot.origin + '/play?mode=sol')
    await button(page, 'Account').click({ timeout: 60000 })
    await expect(button(page, 'Sync now')).toHaveCount(0)
    await expect(button(page, transfer)).toBeVisible()
    await capture(page, 'flight')
    await button(page, transfer).click()
    await expect(panel(page)).toContainText('1 flight uploaded.', { timeout: 20000 })
    await button(page, 'Done').click()
    await expect(button(page, transfer)).toBeFocused()
    await expect(page.locator('.flight-cloud')).toContainText('Your current flight is still open')
    await expect(page.locator('.flight-cloud')).toContainText('Saved flights, then Load')
    await page.getByLabel('Save slot').selectOption('sandbox')
    await expect(page.locator('.flight-cloud')).toContainText('Docked at Meridian')
    expect(await pilot.files('sandbox')).toEqual([legacy(6)])
    expect((await flightStorage(page, 'sandbox', true))?.slot.stamp?.savedAt).toBe(savedAt + 1)
  } finally {
    await pilot.close()
  }
})
