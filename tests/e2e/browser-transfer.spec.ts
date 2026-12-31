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
import { touchViewport } from './touch'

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
  baseRevision?: number
  commitId?: string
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
        for (const row of rows) {
          const { text, kind, date = savedAt } = row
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
            store.put(
              {
                id: crypto.randomUUID(),
                savedAt: date,
                record,
                baseRevision: row.baseRevision,
                pendingCommit: row.commitId,
              },
              ['autosave', 1],
            )
          else if (kind === 'backup') {
            store.put({ bytes, digest }, ['before-transfer', mode])
            if (row.date !== undefined)
              store.put({ owner: digest, savedAt: date }, ['previous-approach', mode])
          } else {
            store.put({ bytes, digest }, mode)
            store.put(revision, ['revision', mode])
            store.put({ digest, savedAt: date, commitId: row.commitId }, ['saved-at', mode])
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
    async publish(text: string, position?: 1 | 2) {
      const { mode, seed, time }: { mode: Mode; seed: number; time: number } =
        JSON.parse(text).header
      const versions = (await storage.history(owner))[mode]
      const parent = versions[0]?.id ?? null
      const history = versions.map((v) => v.id).join(',')
      const result = await storage.save(
        owner,
        {
          mode,
          seed,
          time,
          parent,
          request: randomUUID(),
          ...(position && { earlier: { history, position } }),
        },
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
    // Continuing a transfer resumes the guest flight even if signup requested another slot.
    await page.goto(pilot.origin + '/account?welcome=1&mode=sandbox')
    await expect(page.getByLabel('Flight mode')).toHaveValue('sandbox')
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

test('a corrected clock keeps a linked interruption current on transfer and resume', async ({
  page,
}) => {
  test.setTimeout(180000)
  const pilot = await setup(page)
  const ready = { timeout: 60000 }
  const now = Date.now()
  const ahead = now + 2 * 86400000
  const target = button(page, 'Select target')
  const guest = () => flightStorage(page, 'sandbox')
  try {
    await lowDetail(page)
    await page.clock.setFixedTime(ahead)
    await page.goto(pilot.origin + '/play?mode=sandbox')
    await target.click(ready)
    await button(page, 'Moon').click()
    await expect.poll(guest, ready).toMatchObject({
      slot: { target: 'moon', stamp: { savedAt: ahead } },
      auto: null,
    })
    await page.clock.setFixedTime(now)
    await page.goto(pilot.origin + '/play')
    await expect(target).toHaveAccessibleDescription('Moon', ready)
    await target.click()
    // Close while checking the parent. Only the interruption can commit.
    await page.evaluate(() => {
      const open = IDBObjectStore.prototype.openCursor
      IDBObjectStore.prototype.openCursor = function (query, direction) {
        const request = open.call(this, query, direction)
        if (query === 'sandbox') {
          IDBObjectStore.prototype.openCursor = open
          window.dispatchEvent(new Event('pagehide'))
        }
        return request
      }
    })
    await button(page, 'Mars').click()
    await expect.poll(guest, ready).toMatchObject({
      slot: { target: 'moon', stamp: { savedAt: ahead } },
      auto: { target: 'mars', savedAt: now },
    })
    const original = await guest()
    await page.goto(pilot.origin + '/account?welcome=1')
    await button(page, transfer).click()
    await expect(panel(page)).toContainText('2 flights uploaded.', ready)
    expect(
      (await pilot.files('sandbox')).map(
        (text) => JSON.parse(text).record.voyage.snapshot.targetId,
      ),
    ).toEqual(['mars', 'moon'])
    expect((await pilot.history()).sandbox[0]?.sourceSavedAt).toBe(now)
    expect((await flightStorage(page, 'sandbox', true))?.slot).toMatchObject({
      target: 'mars',
      stamp: { savedAt: now },
    })
    expect(await guest()).toEqual(original)
    await button(page, 'Done').click()
    await button(page, 'Continue playing').click()
    await expect(target).toHaveAccessibleDescription('Mars', ready)
  } finally {
    await pilot.close()
  }
})

test('a linked write sets the replacement preview, history and cross-mode upload order', async ({
  page,
}) => {
  const pilot = await setup(page)
  const commitId = randomUUID()
  const paths: string[] = []
  page.on('request', (request) => {
    if (request.method() === 'PUT') paths.push(new URL(request.url()).pathname)
  })
  try {
    await pilot.publish(legacy(5))
    await seed(page, [
      { text: legacy(4), kind: 'backup', date: savedAt + 180000 },
      { text: legacy(5), date: savedAt + 120000, commitId },
      { text: legacy(6), kind: 'recovery', baseRevision: 0, commitId },
      { text: legacy(3), date: savedAt + 60000 },
    ])
    const guest = await flightStorage(page, 'sandbox')
    await page.goto(pilot.origin + '/account')
    await button(page, transfer).click()
    await expect(panel(page)).toContainText('Incoming · Docked at Meridian')
    await page.getByRole('checkbox', { name: 'Sandbox' }).check()
    await button(page, 'Transfer and replace').click()
    await expect(panel(page)).toContainText('3 flights uploaded. 1 flight already transferred.')
    expect(paths).toEqual(['/api/saves/sandbox', '/api/saves/sandbox/earlier', '/api/saves/sol'])
    expect(await pilot.files('sandbox')).toEqual([legacy(6), legacy(5), legacy(4)])
    expect((await flightStorage(page, 'sandbox', true))?.slot.stamp?.savedAt).toBe(savedAt)
    expect(await flightStorage(page, 'sandbox')).toEqual(guest)
  } finally {
    await pilot.close()
  }
})

function competingGuest(): Seed[] {
  return [
    { text: legacy(5), commitId: randomUUID() },
    {
      text: legacy(6),
      kind: 'recovery',
      date: savedAt + 60000,
      baseRevision: 0,
      commitId: randomUUID(),
    },
  ]
}

async function guestChoices(page: Page) {
  await expect(button(page, 'Recover Sandbox')).toHaveAccessibleDescription(
    /^Autosave · Docked at Meridian/,
    { timeout: 60000 },
  )
  await expect(button(page, 'Continue Sandbox')).toHaveAccessibleDescription(
    /^On this device · Exploring Moon/,
  )
}

test('another writer at the next revision blocks only the interrupted mode', async ({ page }) => {
  test.setTimeout(90000)
  const pilot = await setup(page)
  try {
    await lowDetail(page)
    await pilot.publish(legacy(4))
    await seed(page, [{ text: legacy(3) }, ...competingGuest()])
    await page.evaluate(({ selection, user }) => localStorage.setItem(selection, user), {
      selection,
      user: pilot.user,
    })
    const guest = await flightStorage(page, 'sandbox')
    await page.goto(pilot.origin + '/account')
    await button(page, transfer).click()
    await expect(panel(page)).toContainText(
      '1 flight uploaded. Check Sandbox. Choose Switch to guest',
    )
    await capture(page, 'guest-account')
    expect(await pilot.files('sol')).toEqual([legacy(3)])
    expect(await pilot.files('sandbox')).toEqual([legacy(4)])
    expect((await flightStorage(page, 'sandbox', true))?.slot.digest).toBeUndefined()
    await button(page, 'Done').click()
    await button(page, 'Switch to guest').click()
    await guestChoices(page)
    expect(await page.evaluate((key) => localStorage.getItem(key), selection)).toBeNull()
    expect(await flightStorage(page, 'sandbox')).toEqual(guest)
  } finally {
    await pilot.close()
  }
})

test('changing either guest copy during review prevents replacing the cloud flight', async ({
  page,
}) => {
  const pilot = await setup(page)
  try {
    await pilot.publish(legacy(4))
    const slot = { text: legacy(5), date: savedAt + 60000 }
    const recovery = { text: legacy(6), kind: 'recovery' as const, baseRevision: 1 }
    await page.goto(pilot.origin + '/account')
    await seed(page, [slot])
    await button(page, transfer).click()
    await expect(panel(page)).toContainText('Incoming · Exploring Moon')
    await seed(page, [recovery])
    await button(page, 'Replace account flights').click()
    await expect(panel(page)).toContainText('Check Sandbox. The guest save changed')
    await button(page, 'Done').click()
    for (const changed of [{ ...slot, text: legacy(4) }, recovery]) {
      await seed(page, [slot, recovery])
      await button(page, transfer).click()
      await expect(panel(page)).toContainText('Incoming · Docked at Meridian')
      await seed(page, [changed])
      const guest = await flightStorage(page, 'sandbox')
      await button(page, 'Replace account flights').click()
      await expect(panel(page)).toContainText('Check Sandbox. The guest save changed')
      await button(page, 'Done').click()
      expect(await flightStorage(page, 'sandbox')).toEqual(guest)
      expect(await pilot.files('sandbox')).toEqual([legacy(4)])
      expect(pilot.writes).toHaveLength(0)
    }
  } finally {
    await pilot.close()
  }
})

test('an older legacy interruption without a parent transfers behind the dated slot', async ({
  page,
}) => {
  const pilot = await setup(page)
  try {
    await seed(page, [
      { text: legacy(5), date: savedAt + 60000 },
      { text: legacy(6), kind: 'recovery' },
    ])
    await page.goto(pilot.origin + '/account')
    await button(page, transfer).click()
    await expect(panel(page)).toContainText('2 flights uploaded.')
    expect(await pilot.files('sandbox')).toEqual([legacy(5), legacy(6)])
    expect((await flightStorage(page, 'sandbox', true))?.slot.version).toBe(5)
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
    await expect(panel(page)).toContainText('Guest files in Preserved copies don’t transfer.')
    await expect(panel(page)).toContainText(
      'as a guest, open Flights → New & saved flights → Preserved copies',
    )
    await expect(button(page, 'Done')).toBeInViewport({ ratio: 1 })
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

test('signup can transfer Earth and leave a newer account Sandbox for a later decision', async ({
  page,
}) => {
  const pilot = await setup(page)
  try {
    await seed(page, [{ text: legacy(6), date: savedAt + 60000 }])
    await page.goto(pilot.origin + '/account?welcome=1')
    await button(page, transfer).click()
    await expect(panel(page)).toContainText('1 flight uploaded.')
    await button(page, 'Done').click()
    const before = await flightStorage(page, 'sandbox', true)
    const history = (await pilot.history()).sandbox
    await seed(page, [
      { text: legacy(3) },
      { text: legacy(4), kind: 'backup' },
      { text: legacy(5) },
    ])
    const guest = await flightStorage(page, 'sandbox')
    await button(page, transfer).click()
    const earth = panel(page).getByRole('checkbox', { name: 'Exploration · Earth' })
    const sandbox = panel(page).getByRole('checkbox', { name: 'Sandbox' })
    const all = panel(page).getByRole('checkbox', { name: 'Select all slots' })
    await expect(earth).toBeChecked()
    await expect(sandbox).not.toBeChecked()
    await expect(sandbox).toHaveAccessibleDescription(/Cloud · Docked at Meridian/)
    await capture(page, 'choose-slots')
    await button(page, 'Cancel').press('Shift+Tab')
    await expect(sandbox).toBeFocused()
    await sandbox.press('Space')
    await expect(all).toBeChecked()
    await expect(panel(page)).not.toContainText('ends your active flight')
    await expect(button(page, 'Transfer and replace')).toBeEnabled()
    await all.uncheck()
    await expect(button(page, 'Transfer selected')).toBeDisabled()
    await earth.check()
    expect(pilot.writes).toHaveLength(1)
    await button(page, 'Transfer selected').click()
    await expect(panel(page)).toContainText('1 flight uploaded. Skipped Sandbox.')
    await expect(panel(page)).not.toContainText('Earlier cloud saves')
    expect(await pilot.files('sol')).toEqual([legacy(3)])
    expect((await pilot.history()).sandbox).toEqual(history)
    expect(await flightStorage(page, 'sandbox', true)).toEqual(before)
    expect(await flightStorage(page, 'sandbox')).toEqual(guest)
    const earthCopy = await flightStorage(page, 'sol', true)
    expect(earthCopy?.slot.digest).toBe((await flightStorage(page, 'sol'))?.slot.digest)
    await button(page, 'Done').click()
    await expect(button(page, 'Continue playing')).toBeVisible()
    await page.goto(pilot.origin + '/account?manage')
    await button(page, transfer).click()
    await expect(panel(page)).toContainText('Device · Docked at Meridian')
    await expect(panel(page)).not.toContainText('Exploration · Earth')
    await button(page, 'Replace account flights').click()
    await expect(panel(page)).toContainText('2 flights uploaded. 1 flight already transferred.')
    expect(await pilot.files('sandbox')).toEqual([legacy(5), legacy(4), legacy(6)])
    expect((await flightStorage(page, 'sandbox', true))?.backup).toBe(before?.slot.digest)
    expect(await flightStorage(page, 'sandbox')).toEqual(guest)
    expect(await flightStorage(page, 'sol', true)).toEqual(earthCopy)
    expect(pilot.writes).toHaveLength(4)
  } finally {
    await pilot.close()
  }
})

test.describe('transfer choices on a phone', () => {
  test.use(touchViewport(390, 844))

  test('a shared Sandbox orbit can stay open while only the guest Earth flight transfers', async ({
    page,
  }) => {
    test.setTimeout(90000)
    const pilot = await setup(page)
    const ready = { timeout: 60000 }
    try {
      await lowDetail(page)
      await seed(page, [{ text: legacy(3) }, { text: legacy(6) }])
      await page.evaluate(({ selection, user }) => localStorage.setItem(selection, user), {
        selection,
        user: pilot.user,
      })
      const orbit = pilot.origin + '/play?seed=42&body=moon'
      await page.goto(orbit)
      await button(page, 'Flights').tap(ready)
      await button(page, 'Account & saves').tap()
      await expect(page.locator('.flight-cloud')).toContainText('No local save')
      await page.getByLabel('Save slot').selectOption('sol')
      await button(page, transfer).tap()
      const earth = panel(page).getByRole('checkbox', { name: 'Exploration · Earth' })
      const sandbox = panel(page).getByRole('checkbox', { name: 'Sandbox' })
      const warning =
        'Transferring Sandbox ends your active flight. You’ll lose unsaved progress. Load a save to continue.'
      await expect(earth).toBeChecked()
      await expect(sandbox).not.toBeChecked()
      await expect(panel(page)).toContainText('Skip Sandbox to keep flying.')
      await expect(panel(page)).not.toContainText('Older versions may be lost')
      await capture(page, 'open-orbit')
      await panel(page).getByRole('checkbox', { name: 'Select all slots' }).tap()
      await expect(sandbox).toBeChecked()
      await expect(panel(page).getByText(warning)).toBeInViewport({ ratio: 1 })
      const end = button(page, 'Transfer and end flight')
      await expect(end).toHaveAccessibleDescription(warning)
      await expect(end).toBeInViewport({ ratio: 1 })
      await capture(page, 'end-orbit')
      await sandbox.tap()
      await expect(panel(page)).not.toContainText(warning)
      expect(pilot.writes).toEqual([])
      await button(page, 'Transfer selected').tap()
      await expect(panel(page)).toContainText('1 flight uploaded. Skipped Sandbox.')
      await button(page, 'Done').tap()
      await expect(page.locator('.flight-cloud')).toContainText('Your current flight is still open')
      await button(page, 'Return to flight').tap()
      await expect(page).toHaveURL(orbit)
      expect(await pilot.files('sol')).toEqual([legacy(3)])
      expect(await pilot.files('sandbox')).toEqual([])
      expect((await flightStorage(page, 'sandbox', true))?.slot.digest).toBeUndefined()

      // Another device uploaded the same flight. Adopting it still ends
      // this orbit, even though the retry needs no upload or replacement.
      await pilot.publish(legacy(6))
      await button(page, 'Flights').tap()
      await button(page, 'Account & saves').tap()
      await button(page, transfer).tap()
      await expect(panel(page)).toContainText('Restores the current cloud flight on this device')
      await expect(end).toHaveAccessibleDescription(warning)
      await page.keyboard.press('Escape')
      await expect(button(page, 'Return to flight')).toBeEnabled()
      expect((await flightStorage(page, 'sandbox', true))?.slot.digest).toBeUndefined()
      expect(pilot.writes).toHaveLength(1)
    } finally {
      await pilot.close()
    }
  })

  test('signup directs a guest interruption to the guest chooser', async ({ page }) => {
    test.setTimeout(90000)
    const pilot = await setup(page)
    try {
      await lowDetail(page)
      await seed(page, competingGuest())
      const guest = await flightStorage(page, 'sandbox')
      await page.goto(pilot.origin + '/account?welcome=1')
      await button(page, transfer).tap()
      const status = panel(page).getByRole('status')
      await expect(status).toContainText('Check Sandbox. Choose Play as guest')
      await expect(status).not.toContainText('Account & saves')
      await expect(status).toBeInViewport({ ratio: 1 })
      await expect(button(page, 'Done')).toBeInViewport({ ratio: 1 })
      await capture(page, 'guest-signup')
      await button(page, 'Done').tap()
      await button(page, 'Play as guest').tap()
      await guestChoices(page)
      await capture(page, 'guest-choices')
      expect(await flightStorage(page, 'sandbox')).toEqual(guest)
      expect(pilot.writes).toEqual([])
    } finally {
      await pilot.close()
    }
  })

  test('an account pilot can replace just one slot after a concurrent save', async ({ page }) => {
    const pilot = await setup(page)
    try {
      await seed(page, [{ text: legacy(3) }, { text: legacy(6), date: savedAt + 60000 }])
      await page.goto(pilot.origin + '/account')
      await button(page, transfer).tap()
      await expect(panel(page)).toContainText('2 flights uploaded.')
      await button(page, 'Done').tap()
      const sandbox = await flightStorage(page, 'sandbox', true)
      const before = (await pilot.history()).sandbox
      await seed(page, [
        { text: earthWithTarget('moon'), date: savedAt + 120000 },
        { text: legacy(4) },
      ])
      const earth = panel(page).getByRole('checkbox', { name: 'Exploration · Earth' })
      const other = panel(page).getByRole('checkbox', { name: 'Sandbox' })
      await button(page, transfer).tap()
      await expect(button(page, 'Transfer selected')).toBeDisabled()
      await panel(page).getByRole('checkbox', { name: 'Select all slots' }).tap()
      await expect(earth).toBeChecked()
      await expect(other).toBeChecked()
      await other.tap()
      const confirm = button(page, 'Transfer and replace')
      await expect(confirm).toBeInViewport({ ratio: 1 })
      await capture(page, 'choose-slots-phone')
      await pilot.publish(earthWithTarget('mars'))
      await confirm.tap()
      await expect(panel(page)).toContainText('Skipped Sandbox.')
      await expect(panel(page)).toContainText('Check Exploration · Earth')
      await expect(panel(page)).not.toContainText('uploaded')
      expect(await pilot.files('sol')).toEqual([earthWithTarget('mars'), legacy(3)])
      await button(page, 'Done').tap()
      await button(page, transfer).tap()
      await expect(earth).not.toBeChecked()
      await earth.tap()
      await confirm.tap()
      await expect(panel(page)).toContainText('1 flight uploaded. Skipped Sandbox.')
      expect((await pilot.files('sol'))[0]).toEqual(earthWithTarget('moon'))
      expect((await flightStorage(page, 'sol', true))?.slot.target).toBe('moon')
      expect((await pilot.history()).sandbox).toEqual(before)
      expect(await flightStorage(page, 'sandbox', true)).toEqual(sandbox)
    } finally {
      await pilot.close()
    }
  })
})

test('skipping a backup keeps the full cloud history and leaves it eligible for retry', async ({
  page,
}) => {
  const pilot = await setup(page)
  try {
    await pilot.publish(legacy(6).replace('17945.55', '17942.55'))
    await pilot.publish(legacy(5))
    await pilot.publish(legacy(6))
    const history = (await pilot.history()).sandbox
    await seed(page, [
      { text: legacy(3) },
      { text: legacy(4), kind: 'backup' },
      { text: legacy(5) },
    ])
    const guest = await flightStorage(page, 'sandbox')
    await page.goto(pilot.origin + '/account')
    await button(page, transfer).click()
    await expect(panel(page)).toContainText('Adds to earlier versions only')
    await expect(panel(page)).toContainText('remove 1 cloud version, the oldest')
    await expect(panel(page)).toContainText('Incoming · Landed on Moon')
    await button(page, 'Transfer selected').click()
    await expect(panel(page)).toContainText('1 flight uploaded. Skipped Sandbox.')
    expect((await pilot.history()).sandbox).toEqual(history)
    await button(page, 'Done').click()
    await button(page, transfer).click()
    await button(page, 'Replace earlier versions').click()
    await expect(panel(page)).toContainText('1 flight uploaded. 2 flights already transferred.')
    expect((await pilot.history()).sandbox.slice(0, 2)).toEqual(history.slice(0, 2))
    expect(await pilot.files('sandbox')).toEqual([legacy(6), legacy(5), legacy(4)])
    expect((await flightStorage(page, 'sandbox', true))?.slot.digest).toBeUndefined()
    expect(await flightStorage(page, 'sandbox')).toEqual(guest)
  } finally {
    await pilot.close()
  }
})

test('a partial transfer names both displaced versions and checks history again on retry', async ({
  page,
}) => {
  const pilot = await setup(page)
  try {
    const commitId = randomUUID()
    await seed(page, [
      { text: legacy(4), kind: 'backup' },
      { text: legacy(5), commitId },
      { text: legacy(6), kind: 'recovery', baseRevision: 0, commitId },
    ])
    await pilot.publish(legacy(6).replace('17945.55', '17942.55'))
    await pilot.publish(legacy(5).replace('"revision":1', '"revision":2'))
    await page.goto(pilot.origin + '/account')
    await page.route('**/api/saves/sandbox/earlier', (route) => route.fulfill({ status: 503 }), {
      times: 1,
    })
    await button(page, transfer).click()
    await button(page, 'Replace account flights').click()
    await expect(panel(page)).toContainText('Could not finish Sandbox')
    await button(page, 'Done').click()
    const before = (await pilot.history()).sandbox
    expect(before).toHaveLength(3)
    await button(page, transfer).click()
    await expect(panel(page)).toContainText('remove 2 cloud versions')
    await expect(panel(page)).toContainText('Earlier cloud save 1 of 2 ·')
    await expect(panel(page)).toContainText('Earlier cloud save 2 of 2 ·')
    await capture(page, 'retry-two')
    await button(page, 'Cancel').click()
    expect((await pilot.history()).sandbox).toEqual(before)
    await button(page, transfer).click()
    await expect(button(page, 'Replace account flights')).toBeVisible()
    // A second browser inserted a version behind the same head. The
    // versions the pilot just agreed to remove are no longer the same.
    await pilot.publish(legacy(6).replace('17945.55', '17941.55'), 1)
    const changed = (await pilot.history()).sandbox
    expect(changed[0]).toEqual(before[0])
    expect(changed[1]).not.toEqual(before[1])
    await button(page, 'Replace account flights').click()
    await expect(panel(page)).toContainText('conflicts')
    expect((await pilot.history()).sandbox).toEqual(changed)
    expect(pilot.writes).toHaveLength(2)
    await button(page, 'Done').click()
    await button(page, transfer).click()
    await expect(panel(page)).toContainText('remove 2 cloud versions')
    await button(page, 'Replace account flights').click()
    await expect(panel(page)).toContainText('2 flights uploaded.')
    expect((await pilot.history()).sandbox[0]).toEqual(before[0])
    expect(await pilot.files('sandbox')).toEqual([legacy(6), legacy(5), legacy(4)])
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

test('a dated backup stays behind the restored flight and the most recent mode uploads last', async ({
  page,
}) => {
  const pilot = await setup(page)
  try {
    await seed(page, [
      // The pilot restored an earlier flight, displacing a more recent one.
      { text: legacy(4), kind: 'backup', date: savedAt + 180000 },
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
    expect((await pilot.history()).sandbox[1]?.sourceSavedAt).toBe(savedAt + 180000)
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
  test.setTimeout(90000)
  const pilot = await setup(page)
  try {
    await lowDetail(page)
    await seed(page, [{ text: legacy(3) }, { text: legacy(5) }])
    await seed(page, [{ text: legacy(6), kind: 'recovery' }], pilot.account)
    const previous = await flightStorage(page, 'sandbox', true)
    await page.goto(pilot.origin + '/account?manage')
    await button(page, transfer).click()
    await expect(panel(page)).toContainText('1 flight uploaded.')
    await expect(panel(page)).toContainText('Check Sandbox')
    await expect(panel(page)).toContainText('Reopen the game as this pilot')
    await expect(panel(page).getByRole('status')).not.toContainText('guest')
    await capture(page, 'account-interruption')
    expect(await pilot.files('sol')).toEqual([legacy(3)])
    expect(await pilot.files('sandbox')).toEqual([])
    expect(await flightStorage(page, 'sandbox', true)).toEqual(previous)
    await button(page, 'Done').click()
    await button(page, 'Continue to flight').click()
    await expect(button(page, 'Recover Sandbox')).toHaveAccessibleDescription(
      /^Autosave · Docked at Meridian/,
      { timeout: 60000 },
    )
    expect(await page.evaluate((key) => localStorage.getItem(key), selection)).toBe(pilot.user)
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
    await expect(panel(page)).toContainText(
      'Check Exploration · Earth in Flights → New & saved flights',
    )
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
    await expect(panel(page)).toContainText('Reopen the game as this pilot')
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

test('matching transfer previews still warn when the saved targets differ', async ({ page }) => {
  const pilot = await setup(page)
  try {
    await seed(page, [{ text: legacy(3) }])
    await page.goto(pilot.origin + '/account')
    await button(page, transfer).click()
    await expect(panel(page)).toContainText('1 flight uploaded.')
    await button(page, 'Done').click()
    const slot = panel(page).locator('#transfer-sol')
    const warning = 'Matching previews can hide differences in progress.'
    // Incoming has the same preview as the synced pair, but targets Mars.
    await seed(page, [{ text: earthWithTarget('mars') }])
    await button(page, transfer).click()
    await expect(slot).toContainText(warning)
    await button(page, 'Cancel').click()

    // A stale sync receipt alone cannot vouch for different device bytes.
    // Only Device and Cloud now look alike.
    await seed(page, [{ text: earthWithTarget('moon') }], pilot.account)
    await seed(page, [{ text: earthWithTarget('mars'), date: savedAt + 60000 }])
    await button(page, transfer).click()
    await expect(slot).toContainText(warning)
    await capture(page, 'different-targets')
    await button(page, 'Cancel').click()
    expect((await flightStorage(page, 'sol', true))?.slot.target).toBe('moon')
    expect((await flightStorage(page, 'sol'))?.slot.target).toBe('mars')
    expect(await pilot.files('sol')).toEqual([legacy(3)])
    expect(pilot.writes).toHaveLength(1)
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
    // Even after the last history check, the server must guard the head.
    await page.route(
      '**/api/saves/sandbox',
      async (route) => {
        await pilot.publish(legacy(5))
        await route.continue()
      },
      { times: 1 },
    )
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
    await expect(panel(page)).toContainText('Check Exploration · Earth in Account & saves')
    await expect(panel(page)).not.toContainText('interrupted flight')
    expect(await flightStorage(page, 'sol', true)).toEqual(original)
    expect(await pilot.files('sol')).toEqual([])
    expect(await pilot.files('sandbox')).toEqual([legacy(5)])
  } finally {
    await pilot.close()
  }
})

function damagedBerth() {
  const berth = JSON.parse(legacy(6))
  berth.record.voyage.snapshot.ship.position.x += 120
  return JSON.stringify(berth)
}

test('a damaged berth stays in the guest archive and cannot displace an account flight', async ({
  page,
}) => {
  const pilot = await setup(page)
  try {
    await seed(page, [{ text: damagedBerth() }, { text: legacy(3) }])
    await seed(page, [{ text: legacy(5) }], pilot.account)
    const guest = await flightStorage(page, 'sandbox')
    const account = await flightStorage(page, 'sandbox', true)
    await page.goto(pilot.origin + '/account')
    await button(page, transfer).click()
    await expect(panel(page)).toContainText('1 flight uploaded.')
    await expect(panel(page)).toContainText('Could not verify 1 browser flight')
    expect(await pilot.files('sandbox')).toEqual([])
    expect(await pilot.files('sol')).toEqual([legacy(3)])
    expect(await flightStorage(page, 'sandbox')).toEqual(guest)
    expect(await flightStorage(page, 'sandbox', true)).toEqual(account)
    expect(pilot.game).toEqual([])
  } finally {
    await pilot.close()
  }
})

test('transferring to a pilot keeps the last playable walk when the account berth is damaged', async ({
  page,
}) => {
  const pilot = await setup(page)
  try {
    await seed(page, [{ text: legacy(4) }])
    await seed(page, [{ text: damagedBerth() }, { kind: 'backup', text: legacy(5) }], pilot.account)
    const guest = await flightStorage(page, 'sandbox')
    const prior = (await flightStorage(page, 'sandbox', true))!
    await page.goto(pilot.origin + '/account')
    await button(page, transfer).click()
    await button(page, 'Replace account flights').click()
    await expect(panel(page)).toContainText('1 flight uploaded.')
    await expect(panel(page)).toContainText('Preserved copies')
    await capture(page, 'preserved-account')
    const current = await flightStorage(page, 'sandbox', true)
    expect(prior.backup).toBeTruthy()
    expect(current).toMatchObject({
      backup: prior.backup,
      slot: { revision: prior.slot.revision! + 1, landed: true, frame: 'moon', version: 4 },
    })
    expect(current?.slot.pending).toBeUndefined()
    expect(await flightStorage(page, 'sandbox')).toEqual(guest)
    expect(await pilot.files('sandbox')).toHaveLength(1)
    await button(page, 'Done').click()
    await button(page, transfer).click()
    await expect(panel(page)).toContainText('1 flight already transferred.')
    expect(await flightStorage(page, 'sandbox', true)).toEqual(current)
    expect(pilot.writes).toHaveLength(1)
    expect(pilot.game).toEqual([])
  } finally {
    await pilot.close()
  }
})

test('importing a landing over an older damaged berth keeps the walk playable', async ({
  page,
}) => {
  test.setTimeout(120000)
  const ready = { timeout: 60000 }
  const read = () => flightStorage(page, 'sandbox')
  const text = damagedBerth()
  await lowDetail(page)
  await page.goto('/privacy.html')
  await seed(page, [{ text }, { kind: 'backup', text: legacy(5) }])
  const prior = (await read())!
  expect(prior.backup).toBeTruthy()
  await page.goto('/play?mode=sandbox')
  await button(page, 'Start over…').click(ready)
  await button(page, 'Start flight').click()
  await button(page, 'Flights').click(ready)
  await button(page, 'New & saved flights').click()
  await button(page, 'Import & restore').click()
  const dialog = page.getByRole('dialog', { name: 'Import & restore' })
  await page.getByLabel('Save slot').selectOption('sandbox')
  expect(await read()).toEqual(prior)
  await dialog.locator('input[type=file]').setInputFiles({
    name: 'landing.json',
    mimeType: 'application/json',
    buffer: Buffer.from(legacy(4)),
  })
  await expect(dialog.locator('.transfer-review')).toContainText(
    /Incoming · .*Save date unavailable/,
  )
  await button(page, 'Replace local save').click()
  await expect(dialog).toContainText('Preserved copies', ready)
  await capture(page, 'preserved-import')
  // The verified import supersedes the unedited Start over choice.
  expect(await page.evaluate(() => history.state?.pendingStart)).toBeUndefined()
  const imported = (await read())!
  expect(imported).toMatchObject({
    backup: prior.backup,
    slot: { revision: prior.slot.revision! + 1, version: 4, frame: 'moon', landed: true },
  })
  await button(page, 'Restore previous local save').click()
  await expect(dialog.locator('.transfer-review')).toContainText(
    /Previous local save · Exploring Moon · .*Save date unavailable/,
  )
  await button(page, 'Replace local save').click()
  await expect(dialog).toContainText('Go back to Saved flights', ready)
  const restored = await read()
  expect(restored).toMatchObject({ backup: imported.slot.digest, slot: { version: 5 } })
  expect(restored?.slot.stamp?.savedAt).toBeUndefined()
  await button(page, 'Back to flights').click()
  await button(page, 'Preserved copies · Sandbox').click()
  const pending = page.waitForEvent('download')
  await button(page, 'Export copy · Sandbox · ' + prior.slot.digest).click()
  expect(readFileSync(await (await pending).path(), 'utf8')).toBe(text)
  await page.reload()
  await expect(page.getByRole('region', { name: 'Surface expedition' })).toBeVisible(ready)
  await expect(button(page, 'Board')).toBeDisabled()
})

test('a guest starting over can still recover an interrupted flight in an empty slot', async ({
  page,
}) => {
  // Two complete launches and two independently verified saves. Keep the
  // per-save deadline below, even on a busy software renderer.
  test.setTimeout(120000)
  const ready = { timeout: 60000 }
  await lowDetail(page)
  await page.goto('/privacy.html')
  await seed(page, [{ text: legacy(3), kind: 'recovery' }])
  const read = () => flightStorage(page, 'sol')
  const interrupted = (await read())!.auto
  expect(interrupted?.surveys).toBe(1)
  const launch = () => page.goto('/play?mode=sol')
  await launch()
  const recover = button(page, 'Recover Exploration · Earth')
  await expect(recover).toBeVisible(ready)
  await button(page, 'Start over…').click()
  await expect(page.locator('#status')).toContainText('still recover')
  await expect(page.locator('#status')).not.toContainText('cloud')
  await button(page, 'Start flight').click()
  await button(page, 'Select target').click(ready)
  await button(page, 'Moon').click()
  await expect.poll(read, ready).toMatchObject({ slot: { target: 'moon' }, auto: interrupted })
  await launch()
  await recover.click(ready)
  await expect(button(page, 'Select target')).toHaveAccessibleDescription('First Light', ready)
  await expect.poll(read, ready).toMatchObject({ slot: { surveys: 1 }, auto: null })
})

test('an unplayable file cannot replace a new flight or its last working backup', async ({
  page,
}) => {
  test.setTimeout(120000)
  const ready = { timeout: 60000 }
  const read = () => flightStorage(page, 'sol')
  const invalid = JSON.parse(legacy(3))
  invalid.record.voyage.snapshot.ship.position = { x: 100, y: 200, z: 300 }
  const text = JSON.stringify(invalid)
  await lowDetail(page)
  await page.goto('/privacy.html')
  // An earlier release accepted the invalid orbit and kept one good backup.
  await seed(page, [{ text }, { kind: 'backup', text: legacy(3) }])
  const old = (await read())!
  expect(old.backup).toBeTruthy()
  await page.goto('/play')
  await expect(page.locator('body')).toContainText('Could not load that flight', ready)
  await button(page, 'Start over…').click()
  await expect(button(page, 'Cancel')).toBeFocused()
  expect(await read()).toEqual(old)
  await button(page, 'Start flight').click()
  await button(page, 'Select target').click(ready)
  await button(page, 'Moon').click()
  await button(page, 'Flights').click()
  await button(page, 'New & saved flights').click()
  await expect.poll(read, ready).toMatchObject({
    slot: { target: 'moon', surveys: 0, revision: old.slot.revision! + 1 },
    backup: old.backup,
  })
  const current = await read()
  await button(page, 'Import & restore').click()
  const dialog = page.getByRole('dialog', { name: 'Import & restore' })
  await dialog.locator('input[type=file]').setInputFiles({
    name: 'flight.json',
    mimeType: 'application/json',
    buffer: Buffer.from(text),
  })
  await button(page, 'Replace local save').click()
  await expect(dialog).toContainText('Could not verify this flight', ready)
  expect(await read()).toEqual(current)
  await button(page, 'Restore previous local save').click()
  await button(page, 'Replace local save').click()
  await expect(dialog).toContainText('Go back to Saved flights', ready)
  expect((await read())!.slot.surveys).toBe(1)
  await page.reload()
  // The retained v3 survey renamed Earth.
  await expect(button(page, 'Select target')).toHaveAccessibleDescription('First Light', ready)
})

async function startOverLanding(page: Page) {
  test.setTimeout(120000)
  const ready = { timeout: 60000 }
  const read = () => flightStorage(page, 'sandbox')
  await lowDetail(page)
  await page.goto('/privacy.html')
  await seed(page, [{ text: legacy(4) }, { kind: 'backup', text: legacy(6) }])
  const prior = (await read())!
  expect(prior.slot.landed).toBe(true)
  expect(prior.backup).toBeTruthy()
  await page.goto('/play?mode=sandbox')
  await expect(button(page, 'Continue Sandbox')).toBeFocused(ready)
  await button(page, 'Start over…').click()
  await expect(button(page, 'Cancel')).toBeFocused()
  await button(page, 'Start flight').click()
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', ready)
  expect(await read()).toEqual(prior)
  await button(page, 'Select target').click()
  return { read, prior, ready }
}

test('a stalled landing download cannot hold the first replacement save open', async ({ page }) => {
  const { read, prior } = await startOverLanding(page)
  let release!: () => void
  const stalled = new Promise<void>((resolve) => {
    release = resolve
  })
  const terrain = /\/assets\/landingStart-[^/]+\.js$/
  await page.route(terrain, async (route) => {
    await stalled
    await route.continue()
  })
  try {
    await Promise.all([
      page.waitForRequest(terrain, { timeout: 15000 }),
      button(page, 'Mars').click(),
    ])
    await expect.poll(read, { timeout: 15000 }).toMatchObject({
      slot: { target: 'mars', revision: prior.slot.revision! + 1 },
      backup: prior.backup,
    })
  } finally {
    release()
    await page.unrouteAll({ behavior: 'wait' })
  }
  await button(page, 'Flights').click()
  await button(page, 'New & saved flights').click()
  await expect(page.locator('.flight-menu .autosave')).toContainText('Preserved copies')
  await button(page, 'Preserved copies · Sandbox').click()
  await expect(button(page, 'Export copy · Sandbox · ' + prior.slot.digest)).toBeVisible()
})

test('the first edit over a landed flight saves even when its terrain cannot load', async ({
  page,
}) => {
  const { read, prior, ready } = await startOverLanding(page)
  await page.context().setOffline(true)
  try {
    await button(page, 'Mars').click()
    await button(page, 'Flights').click()
    await button(page, 'New & saved flights').click()
    await expect.poll(read, { timeout: 15000 }).toMatchObject({
      slot: { target: 'mars', revision: prior.slot.revision! + 1 },
      backup: prior.backup,
    })
    await expect(page.locator('.flight-menu .autosave')).toContainText('Autosaved on this device')
  } finally {
    await page.context().setOffline(false)
  }
  await page.reload()
  await expect(button(page, 'Select target')).toHaveAccessibleDescription('Mars', ready)
  await button(page, 'Flights').click()
  await button(page, 'New & saved flights').click()
  await button(page, 'Preserved copies · Sandbox').click()
  const pending = page.waitForEvent('download')
  await button(page, 'Export copy · Sandbox · ' + prior.slot.digest).click()
  const download = await pending
  expect(download.suggestedFilename()).toMatch(/\.json$/)
  const buffer = readFileSync(await download.path())
  expect(buffer.toString()).toBe(legacy(4))
  await page.locator('.closePreserved').click()
  await button(page, 'Import & restore').click()
  const dialog = page.getByRole('dialog', { name: 'Import & restore' })
  await dialog.locator('input[type=file]').setInputFiles({
    name: download.suggestedFilename(),
    mimeType: 'application/json',
    buffer,
  })
  await button(page, 'Replace local save').click()
  await expect(dialog).toContainText('Go back to Saved flights', ready)
  await page.reload()
  // The surface panel replaces the orbital target selector once the ship is supported.
  const lander = button(page, 'Surface flight controls')
  await expect(lander).toContainText('Moon', ready)
  await expect(lander.getByRole('status')).toHaveText('Landed', ready)
  await expect(button(page, 'Step outside')).toBeEnabled(ready)
  expect((await read())!.slot).toMatchObject({
    frame: 'moon',
    target: prior.slot.target,
    landed: true,
    fuel: prior.slot.fuel,
  })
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
    await expect(button(page, 'Return to flight')).toBeEnabled()
    await page.getByLabel('Save slot').selectOption('sandbox')
    await expect(page.locator('.flight-cloud')).toContainText('Docked at Meridian')
    expect(await pilot.files('sandbox')).toEqual([legacy(6)])
    expect((await flightStorage(page, 'sandbox', true))?.slot.stamp?.savedAt).toBe(savedAt + 1)
  } finally {
    await pilot.close()
  }
})

test('a pilot can cancel before a browser transfer ends a never-saved Earth flight', async ({
  page,
}) => {
  test.setTimeout(120000)
  const pilot = await setup(page)
  const ready = { timeout: 60000 }
  try {
    await lowDetail(page)
    await seed(page, [{ text: legacy(3), date: Date.now() + 86_400_000 }])
    const guest = await flightStorage(page, 'sol')
    await page.goto(pilot.origin + '/account?welcome=1')
    await button(page, 'Fly on my own').click()
    await button(page, 'Account').click(ready)
    await expect(page.locator('.flight-cloud')).toContainText('No local save')
    await button(page, transfer).click()
    const confirm = button(page, 'Transfer and end flight')
    const warning =
      'Transferring Exploration · Earth ends your active flight. You’ll lose unsaved progress. Load a save to continue.'
    await expect(panel(page).getByRole('heading')).toHaveText('Transfer this browser flight?')
    await expect(panel(page)).toContainText('Incoming · Earth orbit · 1 world surveyed')
    await expect(panel(page)).toContainText('Future date')
    await expect(panel(page)).not.toContainText('Replace')
    await expect(confirm).toHaveAccessibleDescription(warning)
    await expect(button(page, 'Cancel')).toBeFocused()
    await capture(page, 'empty-earth')
    await button(page, 'Cancel').click()
    await expect(button(page, transfer)).toBeFocused()
    await button(page, 'Return to flight').click()
    await expect(button(page, 'Select target')).toHaveAccessibleDescription('Earth')
    expect(pilot.writes).toEqual([])
    expect((await flightStorage(page, 'sol', true))?.slot.digest).toBeUndefined()

    await button(page, 'Account').click()
    await button(page, transfer).click()
    await confirm.click()
    await expect(panel(page)).toContainText('1 flight uploaded.', ready)
    await button(page, 'Done').click()
    await button(page, 'Review flights').click()
    await button(page, 'Review current save').click(ready)
    await button(page, 'Load flight').click()
    await expect(button(page, 'Select target')).toHaveAccessibleDescription('First Light', ready)
    expect(await pilot.files('sol')).toEqual([legacy(3)])
    expect(await flightStorage(page, 'sol')).toEqual(guest)
    expect((await flightStorage(page, 'sol', true))?.backup).toBeUndefined()
  } finally {
    await pilot.close()
  }
})

test('a browser transfer replacing the open account flight requires a reviewed load', async ({
  page,
}) => {
  test.setTimeout(120000)
  const pilot = await setup(page)
  const ready = { timeout: 60000 }
  try {
    await lowDetail(page)
    await seed(page, [{ text: legacy(3) }, { text: legacy(6) }])
    await page.evaluate(({ selection, user }) => localStorage.setItem(selection, user), {
      selection,
      user: pilot.user,
    })
    await page.goto(pilot.origin + '/play?mode=sol')
    await button(page, 'Select target').click(ready)
    await button(page, 'Mars').click()
    await button(page, 'Account').click()
    await expect(page.locator('.flight-cloud header p')).toHaveText('Cloud up to date', ready)
    const outgoing = (await flightStorage(page, 'sol', true))!.slot
    expect(outgoing.target).toBe('mars')
    await page.getByLabel('Save slot').selectOption('sandbox')
    const desktop = page.viewportSize()!
    await page.setViewportSize({ width: 390, height: 844 })
    await button(page, transfer).click()
    const warning =
      'Transferring Exploration · Earth ends your active flight. You’ll lose unsaved progress. Load a save to continue.'
    const earth = panel(page).getByRole('checkbox', { name: 'Exploration · Earth' })
    await expect(earth).not.toBeChecked()
    await expect(panel(page).getByRole('checkbox', { name: 'Sandbox' })).toBeChecked()
    await expect(panel(page)).not.toContainText('ends your active flight')
    await panel(page).getByRole('checkbox', { name: 'Select all slots' }).click()
    await expect(earth).toBeChecked()
    await expect(panel(page).getByText(warning)).toBeInViewport({ ratio: 1 })
    const confirm = button(page, 'Transfer and replace')
    await expect(confirm).toHaveAccessibleDescription(warning)
    await expect(confirm).toBeInViewport({ ratio: 1 })
    await capture(page, 'active-batch')
    await page.setViewportSize({ width: 320, height: 480 })
    await expect(panel(page).getByText(warning)).toBeInViewport({ ratio: 1 })
    await expect(confirm).toBeInViewport({ ratio: 1 })
    await capture(page, 'active-small')
    await earth.uncheck()
    await expect(panel(page)).not.toContainText('ends your active flight')
    await expect(panel(page)).not.toContainText('lose unsaved progress')
    await page.setViewportSize({ width: 390, height: 844 })
    await button(page, 'Transfer selected').click()
    await expect(panel(page)).toContainText('Skipped Exploration · Earth.', ready)
    await button(page, 'Done').click()
    await expect(page.locator('.flight-cloud')).toContainText('Your current flight is still open')
    await page.setViewportSize(desktop)
    await button(page, transfer).click()
    await expect(button(page, 'Replace account flights')).toHaveAccessibleDescription(warning)
    await capture(page, 'active-single')
    await button(page, 'Replace account flights').click()
    await expect(panel(page)).toContainText('1 flight uploaded.', ready)
    await expect(panel(page)).not.toContainText('ends your active flight')
    await button(page, 'Done').click()
    await button(page, 'Review flights').click()
    await expect(button(page, 'Review current save')).toBeEnabled(ready)
    await page.keyboard.press('Escape')
    await expect(button(page, 'Return to flight')).toHaveCount(0)
    await button(page, 'Review current save').click()
    await button(page, 'Load flight').click()
    await expect(button(page, 'Select target')).toHaveAccessibleDescription('First Light', ready)
    expect((await flightStorage(page, 'sol', true))?.backup).toBe(outgoing.digest)
  } finally {
    await pilot.close()
  }
})

function earthWithTarget(target: string) {
  return legacy(3).replace('"targetId":"earth"', '"targetId":"' + target + '"')
}

test('a failed upload cannot overwrite the same file imported on another device', async ({
  page: a,
  browser,
}) => {
  test.setTimeout(150_000)
  const pilot = await setup(a)
  const b = await browser.newPage()
  const endpoint = pilot.origin + '/api/saves/sol'
  const status = (page: Page) => page.locator('.flight-cloud header p')
  const ready = { timeout: 60000 }
  async function importMoon(page: Page) {
    await page.locator('.flight-cloud input[type=file]').setInputFiles({
      name: 'moon.json',
      mimeType: 'application/json',
      buffer: Buffer.from(earthWithTarget('moon')),
    })
    await button(page, 'Replace local save').click()
    await expect(page.locator('.transfer-message')).toContainText('Choose Saved flights')
  }
  try {
    await pilot.publish(earthWithTarget('mars'))
    await pilot.connect(b)
    await b.goto(pilot.origin)
    for (const page of [a, b]) {
      await lowDetail(page)
      await page.evaluate(({ selection, user }) => localStorage.setItem(selection, user), {
        selection,
        user: pilot.user,
      })
      await page.goto(pilot.origin + '/play')
      await expect(button(page, 'Select target')).toHaveAccessibleDescription('Mars', ready)
      await button(page, 'Account').click()
      await expect(status(page)).toHaveText('Cloud up to date')
    }

    await a.route(endpoint, (route) => route.fulfill({ status: 503 }))
    await importMoon(a)
    await expect(status(a)).toContainText('Sync paused')
    const moon = (await flightStorage(a, 'sol', true))!.slot
    expect(moon.target).toBe('moon')
    expect(moon.pending).toBe(moon.digest)
    await button(a, 'Restore from cloud').click()
    await button(a, 'Replace local save').click()
    await expect.poll(async () => (await flightStorage(a, 'sol', true))?.slot.target).toBe('mars')
    await a.unroute(endpoint)
    await a.evaluate(() => window.dispatchEvent(new Event('online')))
    await expect(status(a)).toHaveText('Cloud up to date')

    // Both imports have the same parent, revision, bytes and unknown date.
    // Only the original request ID distinguishes the two uploads.
    await importMoon(b)
    await expect(status(b)).toHaveText('Cloud up to date')
    const imported = (await pilot.history()).sol
    expect(imported[0]?.digest).toBe(moon.digest)
    const checks: string[] = []
    a.on('request', (request) => {
      if (request.url().startsWith(endpoint)) checks.push(request.method())
    })
    for (let pass = 0; pass < 3; pass++) {
      const listed = a.waitForResponse(pilot.origin + '/api/saves')
      await a.evaluate(() => window.dispatchEvent(new Event('focus')))
      await listed
      await expect(status(a)).toHaveText('Cloud save available')
    }
    expect(checks).toEqual(['GET', 'PUT'])
    expect((await pilot.history()).sol).toEqual(imported)
    await b.reload()
    await expect(button(b, 'Select target')).toHaveAccessibleDescription('Moon', ready)
  } finally {
    await b.close()
    await pilot.close()
  }
})

const interruptedEarth: Seed[] = [
  { text: legacy(3), kind: 'backup' },
  { text: earthWithTarget('moon'), date: savedAt + 60000 },
  { text: earthWithTarget('mars'), kind: 'recovery' },
]

test('keeping the current device flight archives the interruption and allows a new exit copy', async ({
  page,
}) => {
  test.setTimeout(180000)
  const ready = { timeout: 60000 }
  await lowDetail(page)
  await page.goto('/privacy.html')
  await seed(page, interruptedEarth)
  const read = () => flightStorage(page, 'sol')
  const prior = (await read())!
  await page.goto('/play')
  const device = button(page, 'Continue Exploration · Earth')
  await device.click(ready)
  await expect(button(page, 'Cancel')).toBeFocused()
  await expect(page.locator('#status')).toContainText('Preserved copies')
  await capture(page, 'keep-current')
  await page.keyboard.press('Escape')
  expect(await read()).toEqual(prior)
  await page.setViewportSize({ width: 390, height: 844 })
  await device.click()
  const keep = button(page, 'Keep current flight')
  await expect(keep).toBeInViewport({ ratio: 1 })
  await capture(page, 'keep-current-phone')
  await keep.click()
  const target = button(page, 'Select target')
  await expect(target).toHaveAccessibleDescription('Moon', ready)
  expect(await read()).toEqual({ ...prior, auto: null })
  await button(page, 'Flights').click()
  await button(page, 'New & saved flights').click()
  await button(page, 'Preserved copies · Exploration · Earth').click()
  const preserved = page.locator('dialog.preserved')
  await expect(preserved.locator('li strong')).toHaveText('Earth orbit · 1 world surveyed', ready)
  await capture(page, 'archived-interruption')
  const download = page.waitForEvent('download')
  await preserved.getByRole('button', { name: /^Export copy/ }).click()
  const file = readFileSync(await (await download).path(), 'utf8')
  expect(JSON.parse(file)).toEqual(JSON.parse(earthWithTarget('mars')))
  await preserved.locator('.closePreserved').click()
  await button(page, 'Return to flight').click()
  await expect(target).toHaveAccessibleDescription('Moon', ready)
  await target.click()
  await button(page, 'Sun').evaluate((node: HTMLElement) => {
    node.click()
    window.dispatchEvent(new Event('pagehide'))
  })
  await expect.poll(read, ready).toMatchObject({
    slot: prior.slot,
    backup: prior.backup,
    auto: { target: 'sun' },
  })
  await page.reload()
  await expect(target).toHaveAccessibleDescription('Sun', ready)
  await expect.poll(read, ready).toMatchObject({
    slot: { target: 'sun' },
    backup: prior.backup,
    auto: null,
  })
  await page.reload()
  await expect(target).toHaveAccessibleDescription('Sun', ready)
})

test('an unplayable device flight cannot retire an interrupted flight', async ({ page }) => {
  test.setTimeout(90000)
  const ready = { timeout: 60000 }
  await lowDetail(page)
  await page.goto('/privacy.html')
  const invalid = JSON.parse(earthWithTarget('moon'))
  invalid.record.voyage.snapshot.ship.position = { x: 100, y: 200, z: 300 }
  await seed(page, [...interruptedEarth, { text: JSON.stringify(invalid) }])
  const prior = await flightStorage(page, 'sol')
  await page.goto('/play')
  await button(page, 'Continue Exploration · Earth').click(ready)
  await button(page, 'Keep current flight').click()
  await expect(page.locator('#status')).toContainText('Could not load that flight', ready)
  expect(await flightStorage(page, 'sol')).toEqual(prior)
  await button(page, 'Recover Exploration · Earth').click()
  await expect(button(page, 'Select target')).toHaveAccessibleDescription('Mars', ready)
})

test('a later interruption during device loading and a failed archive both leave recovery available', async ({
  page,
  context,
}) => {
  test.setTimeout(180000)
  const ready = { timeout: 60000 }
  await lowDetail(page)
  await page.goto('/privacy.html')
  await seed(page, interruptedEarth)
  const read = () => flightStorage(page, 'sol')
  const prior = (await read())!
  const other = await context.newPage()
  await other.goto('/privacy.html')
  await page.bringToFront()
  await page.goto('/play')
  const device = button(page, 'Continue Exploration · Earth')
  const keep = button(page, 'Keep current flight')
  await device.click(ready)
  // Hold the export digest after the chosen flight has loaded. Another tab
  // replaces the interruption before our preservation transaction starts.
  await page.evaluate(() => {
    const digest = crypto.subtle.digest.bind(crypto.subtle)
    crypto.subtle.digest = async (algorithm, input) => {
      if (new TextDecoder().decode(input).includes('"targetId":"mars"')) {
        crypto.subtle.digest = digest
        document.body.dataset.archiving = 'true'
        await new Promise<void>((resolve) =>
          window.addEventListener('resume-archive', () => resolve(), { once: true }),
        )
      }
      return digest(algorithm, input)
    }
  })
  await keep.click()
  await expect(page.locator('body')).toHaveAttribute('data-archiving', 'true', ready)
  await seed(other, [{ text: earthWithTarget('sun'), kind: 'recovery' }])
  const newer = (await read())!
  expect(newer.auto?.id).not.toBe(prior.auto?.id)
  await page.evaluate(() => window.dispatchEvent(new Event('resume-archive')))
  await expect(page.locator('#status')).toContainText('changed in another tab', ready)
  expect(await read()).toEqual(newer)
  await other.close()
  await device.click()
  // Reject the whole transaction after queuing the export and deletion.
  await page.evaluate(() => {
    const remove = IDBObjectStore.prototype.delete
    IDBObjectStore.prototype.delete = function (key) {
      const request = remove.call(this, key)
      if (Array.isArray(key) && key[0] === 'autosave') {
        IDBObjectStore.prototype.delete = remove
        this.transaction.abort()
      }
      return request
    }
  })
  await keep.click()
  await expect(page.locator('#status')).toContainText('Could not archive', ready)
  expect(await read()).toEqual(newer)
  await device.click()
  await button(page, 'Continue without archiving').click()
  await expect(button(page, 'Select target')).toHaveAccessibleDescription('Moon', ready)
  expect(await read()).toEqual(newer)
  await page.reload()
  await button(page, 'Recover Exploration · Earth').click(ready)
  await expect(button(page, 'Select target')).toHaveAccessibleDescription('Sun', ready)
})

test('an offline pilot can archive only the same mode without touching other saves or uploads', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'chromium', 'Isolated account fixture')
  test.setTimeout(150000)
  const ready = { timeout: 60000 }
  const pilot = await setup(page)
  try {
    await lowDetail(page)
    await seed(page, interruptedEarth)
    await seed(
      page,
      [
        ...interruptedEarth,
        { text: earthWithTarget('moon'), kind: 'pending' },
        { text: legacy(6) },
      ],
      pilot.account,
    )
    await page.evaluate(({ selection, user }) => localStorage.setItem(selection, user), {
      selection,
      user: pilot.user,
    })
    await page.route('**/api/saves**', (route) => route.abort())
    const read = () => flightStorage(page, 'sol', true)
    const prior = (await read())!
    expect(prior.slot.pending).toBe(prior.slot.digest)
    const guest = await flightStorage(page, 'sol')
    const sandbox = await flightStorage(page, 'sandbox', true)
    await page.goto(pilot.origin + '/play')
    await button(page, 'Continue Sandbox').click(ready)
    await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', ready)
    expect(await read()).toEqual(prior)
    await page.reload()
    await button(page, 'Continue Exploration · Earth').click(ready)
    await button(page, 'Keep current flight').click()
    await expect(button(page, 'Select target')).toHaveAccessibleDescription('Moon', ready)
    expect(await read()).toEqual({ ...prior, auto: null })
    expect(await flightStorage(page, 'sol')).toEqual(guest)
    expect((await flightStorage(page, 'sandbox', true))?.slot).toEqual(sandbox?.slot)
    expect(await pilot.files('sol')).toEqual([])
  } finally {
    await pilot.close()
  }
})

test('account page and browser transfer dialog scale at 200% browser text size', async ({
  page,
}) => {
  const pilot = await setup(page)
  try {
    await page.setViewportSize({ width: 390, height: 844 })
    await seed(page, [{ text: legacy(3) }])
    await page.goto(pilot.origin + '/account')
    await expect(button(page, transfer)).toBeVisible({ timeout: 60_000 })
    const readAccount = () =>
      page.evaluate(() => ({
        h1: parseFloat(
          getComputedStyle(document.querySelector('body.accounts > main > h1')!).fontSize,
        ),
        body: parseFloat(
          getComputedStyle(document.querySelector('body.accounts > main > p')!).fontSize,
        ),
        button: parseFloat(
          getComputedStyle(document.querySelector('body.accounts .options .primary')!).fontSize,
        ),
        overflow: document.documentElement.scrollWidth - window.innerWidth,
      }))
    const accBefore = await readAccount()
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%'
    })
    const accAfter = await readAccount()
    expect(accAfter.h1).toBeGreaterThanOrEqual(accBefore.h1 * 1.9)
    expect(accAfter.body).toBeGreaterThanOrEqual(accBefore.body * 1.9)
    expect(accAfter.button).toBeGreaterThanOrEqual(accBefore.button * 1.9)
    expect(accAfter.overflow).toBeLessThanOrEqual(0)

    await page.evaluate(() => {
      document.documentElement.style.fontSize = ''
    })
    await button(page, transfer).click()
    await expect(panel(page)).toBeVisible({ timeout: 60_000 })
    const readDialog = () =>
      page.evaluate(() => {
        const d = document.querySelector<HTMLElement>('dialog.browser-transfer[open]')!
        return {
          h2: parseFloat(getComputedStyle(d.querySelector('h2')!).fontSize),
          body: parseFloat(getComputedStyle(d.querySelector('section > p')!).fontSize),
          button: parseFloat(
            getComputedStyle(d.querySelector('footer button:last-child')!).fontSize,
          ),
          overflow: d.scrollWidth - d.clientWidth,
        }
      })
    const dlgBefore = await readDialog()
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%'
    })
    const dlgAfter = await readDialog()
    expect(dlgAfter.h2).toBeGreaterThanOrEqual(dlgBefore.h2 * 1.9)
    expect(dlgAfter.body).toBeGreaterThanOrEqual(dlgBefore.body * 1.9)
    expect(dlgAfter.button).toBeGreaterThanOrEqual(dlgBefore.button * 1.9)
    expect(dlgAfter.overflow).toBeLessThanOrEqual(0)
  } finally {
    await pilot.close()
  }
})
