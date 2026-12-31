import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { digest } from '../../tools/cloud/storage'
import { issuer } from '../cloudFixture'
import { savedTime } from './flightAutosave'
import { enter, testPilot } from './testPilot'
import { flightStorage } from './flightStorage'
import { lowDetail } from './lowDetail'

const ready = { timeout: 60_000 }
const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' })
const opened = (page: Page) =>
  expect(page.locator('body')).toHaveAttribute('data-flight', 'active', ready)
const warning = (page: Page) =>
  page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })))
const capture = async (page: Page, view: string) => {
  if (process.env.RESUME_CAPTURE)
    await page.screenshot({
      path: process.env.RESUME_CAPTURE + '/' + test.info().project.name + '-' + view + '.png',
    })
}
async function flights(page: Page) {
  await button(page, 'Flights').click()
  await button(page, 'New & saved flights').click()
  await expect(button(page, 'New flight')).toBeEnabled(ready)
}
async function hide(page: Page) {
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true })
    try {
      document.dispatchEvent(new Event('visibilitychange'))
    } finally {
      Reflect.deleteProperty(document, 'hidden')
      document.dispatchEvent(new Event('visibilitychange'))
    }
  })
}

test.beforeEach(async ({ page }) => {
  test.setTimeout(180_000)
  await lowDetail(page)
})

test('a guest scan and target autosave without opening Flights, and reload without a prompt', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1050, height: 760 })
  await page.goto('/play')
  await button(page, 'Fly on my own').click()
  await opened(page)
  const storage = () => flightStorage(page, 'sol')
  await button(page, /^Scan/).click()
  await expect(button(page, /^Collect/)).toBeEnabled(ready)
  await expect
    .poll(async () => (await storage())?.slot, ready)
    .toMatchObject({
      mode: 'sol',
      frame: 'earth',
      surveys: 1,
      target: 'earth',
    })
  const first = (await storage())!.slot
  expect(first.stamp?.digest).toBe(first.digest)
  expect(first.stamp?.savedAt).toBeGreaterThan(0)
  await button(page, 'Select target').click()
  await button(page, 'Moon').click()
  await expect(button(page, 'Select target')).toHaveAccessibleDescription('Moon')
  await hide(page)
  await expect
    .poll(async () => (await storage())?.slot, ready)
    .toMatchObject({
      surveys: 1,
      target: 'moon',
    })
  expect((await storage())!.slot.revision).toBeGreaterThan(first.revision!)
  await expect.poll(async () => (await storage())?.auto).toBeNull()
  expect(await warning(page)).toBe(false)
  const prompts: string[] = []
  page.on('dialog', (dialog) => {
    prompts.push(dialog.type())
    void dialog.accept()
  })
  await page.reload()
  await opened(page)
  expect(prompts).toEqual([])
  await expect(button(page, 'Select target')).toHaveAccessibleDescription('Moon')
  await flights(page)
  await expect(button(page, 'Save flight')).toHaveCount(0)
  await expect(button(page, 'Replace save')).toHaveCount(0)
  await expect(button(page, 'Load Exploration · Earth')).toHaveAccessibleDescription(
    'Earth orbit · 1 world surveyed · ' + (await savedTime(page, 'sol')),
    ready,
  )
  await capture(page, 'guest-autosave')
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(button(page, 'Load Exploration · Earth')).toBeInViewport()
  await capture(page, 'phone-saves')
})

test('a stalled GPU request can retry or finish loading the saved flight in WebGL', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'chromium', 'Exercise a stalled WebGPU adapter on Chromium')
  await page.setViewportSize({ width: 320, height: 480 })
  await page.goto('/play?mode=sol')
  await opened(page)
  await button(page, 'Select target').click()
  await button(page, 'Moon').click()
  const read = () => flightStorage(page, 'sol')
  await expect.poll(read, ready).toMatchObject({ slot: { target: 'moon' }, auto: null })
  const previous = await read()
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'gpu', {
      value: { requestAdapter: () => new Promise(() => {}) },
    })
  })
  await page.reload()
  const retry = button(page, 'Retry loading')
  await expect(retry).toBeInViewport({ ratio: 1, timeout: 15000 })
  await expect(page.locator('#status')).toContainText('graphics')
  await expect(page.locator('#retry')).toBeHidden()
  expect(await read()).toEqual(previous)
  await capture(page, 'retry-graphics')
  await Promise.all([page.waitForEvent('domcontentloaded'), retry.click()])
  await expect(retry).toBeVisible({ timeout: 15000 })
  await opened(page)
  await expect(retry).toBeHidden()
  await expect(page.locator('#space')).toHaveAttribute('data-backend', 'webgl2')
  await expect(button(page, 'Select target')).toHaveAccessibleDescription('Moon')
  expect(await read()).toEqual(previous)
})

test('a stale tab cannot overwrite a later flight even after automatic retries', async ({
  page,
  context,
}) => {
  await page.goto('/play?mode=sandbox')
  await opened(page)
  await button(page, 'Select target').click()
  await button(page, 'Moon').click()
  const read = async () => (await flightStorage(page, 'sandbox'))?.slot
  await expect.poll(read, ready).toMatchObject({ target: 'moon' })
  // Keep the first tab at this revision while the other one boots.
  // Both pages can remain visible to the browser's coast timer.
  await flights(page)
  const other = await context.newPage()
  try {
    await lowDetail(other)
    await other.goto('/play')
    await opened(other)
    await expect(button(other, 'Select target')).toHaveAccessibleDescription('Moon')
    await button(other, 'Select target').click()
    await button(other, 'Mars').click()
    await flights(other)
    await expect.poll(read, ready).toMatchObject({ target: 'mars' })
    const newer = await read()
    await page.bringToFront()
    await button(page, 'Return to flight').click()
    await button(page, 'Select target').click()
    await button(page, 'Sun').click()
    await flights(page)
    await expect(page.locator('.flight-menu .autosave')).toContainText('Another flight changed')
    await hide(page)
    expect(await read()).toEqual(newer)
    await expect(button(page, 'Load Sandbox')).toBeEnabled(ready)
    await expect(page.locator('.flight-menu')).not.toContainText('Some slots unavailable')
    await button(page, 'Load Sandbox').click()
    await button(page, 'Load flight').click()
    await expect(button(page, 'Select target')).toHaveAccessibleDescription('Mars', ready)
  } finally {
    await other.close()
  }
})

test('an edit made while closing becomes a verified autosave after a real reload', async ({
  page,
}) => {
  await page.goto('/play?mode=sandbox')
  await opened(page)
  // Establish the connection and a known parent, then leave in the same
  // task as the next edit. No frame or debounce can run before navigation.
  await button(page, 'Select target').click()
  await button(page, 'Moon').click()
  const read = () => flightStorage(page, 'sandbox')
  await expect.poll(async () => (await read())?.slot.target, ready).toBe('moon')
  await button(page, 'Select target').click()
  await Promise.all([
    page.waitForEvent('framenavigated'),
    button(page, 'Mars').evaluate((mars: HTMLElement) => {
      mars.click()
      location.reload()
    }),
  ])
  await opened(page)
  await expect(button(page, 'Select target')).toHaveAccessibleDescription('Mars', ready)
  await expect.poll(async () => (await read())?.slot.target, ready).toBe('mars')
  await expect.poll(async () => (await read())?.auto).toBeNull()
})

test('starting over retains the previous flight across an interrupted first edit', async ({
  page,
}) => {
  const read = () => flightStorage(page, 'sol')
  await page.goto('/play?mode=sol')
  await opened(page)
  await button(page, 'Select target').click()
  await button(page, 'Moon').click()
  await flights(page)
  const original = (await read())!.slot
  expect(original.target).toBe('moon')
  await button(page, 'New flight').click()
  await page.getByLabel('Seed', { exact: true }).fill('73')
  await page.locator('.launch[data-mode=sol]').click()
  await button(page, 'Start flight').click()
  await expect(page.locator('dialog.flight-menu')).toHaveCount(0, ready)
  await expect(button(page, 'Select target')).toHaveAccessibleDescription('Earth', ready)
  await flights(page)
  await expect(page.locator('.flight-menu .autosave')).toContainText('Autosave starts when you fly')
  expect((await read())?.slot).toEqual(original)
  await button(page, 'Return to flight').click()
  await button(page, 'Select target').click()
  await Promise.all([
    page.waitForEvent('framenavigated'),
    button(page, 'Mars').evaluate((target: HTMLElement) => {
      target.click()
      location.reload()
    }),
  ])
  await opened(page)
  await expect(button(page, 'Select target')).toHaveAccessibleDescription('Mars', ready)
  await expect.poll(read, ready).toMatchObject({
    slot: { target: 'mars', revision: original.revision! + 1 },
    backup: original.digest,
    auto: null,
  })
  await flights(page)
  await expect(page.locator('.flight-menu .current')).toContainText('Seed 73')
})

// Deliver pagehide after IndexedDB has committed the save, but
// before the flight gets its completion callback and advances its revision.
async function interruptCommit(page: Page) {
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (value, key) {
      const request = put.call(this, value, key)
      if (key === 'sol') {
        IDBObjectStore.prototype.put = put
        const complete = this.transaction.oncomplete
        this.transaction.oncomplete = function (event) {
          window.dispatchEvent(new Event('pagehide'))
          document.body.dataset.exitDuringCommit = 'true'
          complete?.call(this, event)
        }
      }
      return request
    }
  })
}

for (const timing of ['during commit', 'after hiding'] as const)
  test(`closing ${timing} resumes a replacement without displacing the backup twice`, async ({
    page,
  }) => {
    const read = () => flightStorage(page, 'sol')
    await page.goto('/play?mode=sol')
    await opened(page)
    await button(page, 'Select target').click()
    await button(page, 'Moon').click()
    await flights(page)
    const original = (await read())!.slot
    expect(original.target).toBe('moon')
    await page.goto('/play?mode=sol')
    await button(page, 'Start over…').click(ready)
    await button(page, 'Start flight').click()
    await opened(page)
    await expect(button(page, 'Select target')).toHaveAccessibleDescription('Earth')
    await interruptCommit(page)
    await button(page, 'Select target').click()
    await button(page, 'Mars').click()
    if (timing === 'after hiding') await hide(page)
    await expect.poll(read, ready).toMatchObject({
      slot: { target: 'mars', revision: original.revision! + 1 },
      backup: original.digest,
      auto: { target: 'mars' },
    })
    await page.reload()
    await opened(page)
    await expect(button(page, 'Select target')).toHaveAccessibleDescription('Mars', ready)
    await expect.poll(read, ready).toMatchObject({
      slot: { target: 'mars', revision: original.revision! + 2 },
      backup: original.digest,
      auto: null,
    })
  })

// Check the whole interruption and any displaced backup without taking
// the flight records out of the browser.
function retainedCopies(page: Page) {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open('thegreatunknown-archive')
      open.onsuccess = () => resolve(open.result)
      open.onerror = () => reject(open.error)
    })
    const tx = db.transaction('slots')
    const store = tx.objectStore('slots')
    const recovery = store.get(['autosave', 1])
    type Row = { bytes: Uint8Array<ArrayBuffer> }
    const backup: IDBRequest<Row | undefined> = store.get(['before-transfer', 'sol'])
    const preserved: IDBRequest<Row[]> = store.getAll(
      IDBKeyRange.bound(['preserved'], ['preserved', []]),
    )
    db.close()
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(tx.error)
    })
    const hash = async (bytes: Uint8Array<ArrayBuffer>) =>
      Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (b) =>
        b.toString(16).padStart(2, '0'),
      ).join('')
    return {
      interruption: await hash(new TextEncoder().encode(JSON.stringify(recovery.result))),
      backup: backup.result && (await hash(backup.result.bytes)),
      preserved: await Promise.all(preserved.result.map((row) => hash(row.bytes))),
    }
  })
}

for (const choice of ['a fresh launch', 'Start over', 'Continue'] as const)
  test(`closing during commit after ${choice} keeps the new Earth save and the reserved Sandbox interruption`, async ({
    page,
  }) => {
    const read = () => flightStorage(page, 'sol')
    const target = button(page, 'Select target')
    const resume = button(page, 'Continue Exploration · Earth')
    const restart = async () => {
      await button(page, 'Start over…').click(ready)
      await button(page, 'Start flight').click()
    }
    if (choice !== 'a fresh launch') {
      // Give the first backup earned progress. Another restart must
      // preserve that survey separately when Moon becomes the backup.
      await page.goto('/play?mode=sol')
      await opened(page)
      await button(page, /^Scan/).click()
      await expect(button(page, /^Collect/)).toBeEnabled(ready)
      await flights(page)
      const survey = (await read())!.slot
      expect(survey.surveys).toBe(1)
      await page.goto('/play?mode=sol')
      await restart()
      await target.click(ready)
      await button(page, 'Moon').click()
      await flights(page)
      expect(await read()).toMatchObject({ slot: { target: 'moon' }, backup: survey.digest })
    }

    // Stop Sandbox in the same task as the edit. The next document
    // must discover the occupied key before opening Earth.
    await page.goto('/play?mode=sandbox')
    await target.click(ready)
    await button(page, 'Sun').evaluate((sun: HTMLElement) => {
      sun.click()
      window.dispatchEvent(new Event('pagehide'))
    })
    await expect.poll(read, ready).toMatchObject({ auto: { mode: 'sandbox', target: 'sun' } })
    const before = (await read())!
    const copies = await retainedCopies(page)
    expect(copies.backup).toBe(before.backup)
    expect(copies.preserved).toEqual([])
    if (choice === 'a fresh launch') expect(before.slot.digest).toBeUndefined()

    await page.goto('/play?mode=sol')
    if (choice === 'Start over') await restart()
    if (choice === 'Continue') await resume.click(ready)
    await expect(target).toHaveAccessibleDescription(
      choice === 'Continue' ? 'Moon' : 'Earth',
      ready,
    )
    expect(await read()).toEqual(before)
    const previous = before.slot.stamp
    const continued = previous && 'commitId' in previous && previous.commitId
    if (choice === 'Continue') {
      expect(continued).toEqual(expect.any(String))
      expect(await page.evaluate(() => history.state.startCommit)).toEqual({ continued })
    }
    await interruptCommit(page)
    await target.click()
    await button(page, 'Mars').click()
    await expect(page.locator('body')).toHaveAttribute('data-exit-during-commit', 'true', ready)
    const committed = (await read())!
    const { slot } = committed
    expect(slot).toMatchObject({
      target: 'mars',
      revision: (before.slot.revision ?? 0) + 1,
      stamp: { digest: slot.digest, commitId: expect.any(String) },
    })
    expect(slot.digest).not.toBe(before.slot.digest)
    expect(committed.auto).toEqual(before.auto)
    const expected = {
      interruption: copies.interruption,
      backup: choice === 'Start over' ? before.slot.digest : before.backup,
      preserved: choice === 'Start over' ? [before.backup] : [],
    }
    expect(committed.backup).toBe(expected.backup)
    expect(await retainedCopies(page)).toEqual(expected)
    const exit = await page.evaluate(() => history.state)
    expect(exit.pendingStart).toBe('mode=sol')
    await page.reload()
    if (choice === 'Continue') {
      // The verified choice still identifies Moon. The newer write
      // needs a decision and must be available when the pilot accepts.
      expect(exit.startCommit).toEqual({ continued })
      await expect(resume).toBeFocused(ready)
      expect(await read()).toEqual(committed)
      await resume.click()
      await expect(target).toHaveAccessibleDescription('Mars', ready)
      // Accepting the new revision must break the prompt loop.
      await page.reload()
    } else {
      await expect(target.or(resume)).toBeVisible(ready)
      await expect(resume).toHaveCount(0)
      expect(slot.stamp).toMatchObject({ commitId: exit.startCommit })
      expect(await page.evaluate(() => history.state?.pendingStart)).toBeUndefined()
      expect(await page.evaluate(() => history.state?.startCommit)).toBeUndefined()
    }
    await opened(page)
    await expect(target).toHaveAccessibleDescription('Mars', ready)
    expect(await read()).toEqual(committed)
    expect(await retainedCopies(page)).toEqual(expected)
  })

for (const launch of ['ordinary flight', 'replacement'] as const)
  test(`an interrupted offline save resumes once and syncs with the correct backup · ${launch}`, async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'chromium', 'Isolated signed-in account fixture')
    const pilot = await testPilot()
    const read = () => flightStorage(page, 'sol', true)
    const api = pilot.origin + '/api/saves**'
    try {
      await pilot.signIn(page)
      await opened(page)
      await button(page, 'Select target').click()
      await button(page, 'Moon').click()
      await flights(page)
      await expect(page.locator('.player-entry span')).toHaveText('Cloud up to date', ready)
      const { slot: original, backup } = (await read())!
      expect(original.target).toBe('moon')
      const expectedBackup = launch === 'replacement' ? original.digest : backup
      if (launch === 'replacement') {
        await page.goto(pilot.origin + '/play?mode=sol')
        await button(page, 'Start over…').click(ready)
        await button(page, 'Start flight').click()
      } else {
        await page.goto(pilot.origin + '/play')
        await expect(button(page, 'Select target')).toHaveAccessibleDescription('Moon', ready)
      }
      await opened(page)
      await page.route(api, (route) => route.abort())
      await interruptCommit(page)
      await button(page, 'Select target').click()
      await button(page, 'Mars').click()
      await hide(page)
      await expect(page.locator('body')).toHaveAttribute('data-exit-during-commit', 'true', ready)
      await expect.poll(read, ready).toMatchObject({
        slot: { target: 'mars', revision: original.revision! + 1, pending: expect.any(String) },
        backup: expectedBackup,
        auto: { target: 'mars' },
      })
      await page.reload()
      await opened(page)
      await expect(page.locator('.mission')).toContainText(
        'Offline · Flight recovered on this device',
      )
      await expect(button(page, 'Select target')).toHaveAccessibleDescription('Mars', ready)
      await expect.poll(read, ready).toMatchObject({
        slot: { target: 'mars', revision: original.revision! + 2, pending: expect.any(String) },
        backup: expectedBackup,
        auto: null,
      })
      expect((await pilot.saved('sol')).voyage.snapshot.targetId).toBe('moon')
      await page.unroute(api)
      await page.evaluate(() => window.dispatchEvent(new Event('online')))
      await expect.poll(async () => (await read())?.slot.pending, ready).toBeUndefined()
      const current = (await read())!
      expect(current.backup).toBe(expectedBackup)
      expect((await pilot.saved('sol', current.slot.digest)).voyage.snapshot.targetId).toBe('mars')
      expect(await flightStorage(page, 'sol')).toBeNull()
    } finally {
      await pilot.close()
    }
  })

test('the next revision from another tab still needs a choice after an interrupted write', async ({
  page,
  context,
}) => {
  const minute = Math.floor(Date.now() / 60_000) * 60_000 - 60_000
  await page.clock.setFixedTime(minute + 12000)
  const read = () => flightStorage(page, 'sol')
  await page.goto('/play?mode=sol')
  await opened(page)
  await button(page, 'Select target').click()
  await button(page, 'Moon').click()
  // Keep both tabs on this revision until the deliberate target edits.
  // A 30-second coast save can otherwise consume the pagehide hook.
  await button(page, 'Pause').click()
  await flights(page)
  const original = (await read())!.slot
  expect(original.target).toBe('moon')
  const other = await context.newPage()
  try {
    await lowDetail(other)
    await other.goto('/play')
    await opened(other)
    await button(other, 'Pause').click()
    await flights(other)
    await page.bringToFront()
    await button(page, 'Return to flight').click()
    await expect(page.locator('.factor')).toHaveText('Paused')
    await button(page, 'Select target').click()
    // Close after the writer starts checking its parent, before the
    // replacement transaction. Only the interruption copy can land here.
    await page.evaluate(() => {
      const open = IDBObjectStore.prototype.openCursor
      IDBObjectStore.prototype.openCursor = function (query, direction) {
        const request = open.call(this, query, direction)
        if (query === 'sol') {
          IDBObjectStore.prototype.openCursor = open
          window.dispatchEvent(new Event('pagehide'))
        }
        return request
      }
    })
    await button(page, 'Sun').click()
    await expect.poll(read, ready).toMatchObject({
      slot: original,
      auto: { target: 'sun' },
    })
    await other.bringToFront()
    await other.clock.setFixedTime(minute + 31000)
    await button(other, 'Return to flight').click()
    await expect(other.locator('.factor')).toHaveText('Paused')
    await button(other, 'Select target').click()
    await button(other, 'Mars').click()
    await flights(other)
    await expect.poll(read, ready).toMatchObject({
      slot: { target: 'mars', revision: original.revision! + 1 },
      auto: { target: 'sun' },
    })
    await page.bringToFront()
    await page.reload()
    await expect(button(page, 'Recover Exploration · Earth')).toBeVisible(ready)
    await expect(button(page, 'Continue Exploration · Earth')).toBeVisible(ready)
    await expect(button(page, 'Recover Exploration · Earth')).toHaveAccessibleDescription(
      /^Autosave · .* at \d\d:\d\d:12$/,
    )
    await expect(button(page, 'Continue Exploration · Earth')).toHaveAccessibleDescription(
      /^On this device · .* at \d\d:\d\d:31$/,
    )
    await button(page, 'Continue Exploration · Earth').click()
    await expect(page.locator('#status')).toContainText(/interrupted flight \(.*:12\)/)
    await expect(button(page, 'Keep current flight')).toHaveAccessibleDescription(
      /^On this device · .*:31$/,
    )
    await button(page, 'Cancel').click()
    const saved = (await read())!.slot
    await button(page, 'Recover Exploration · Earth').click()
    await opened(page)
    await expect(button(page, 'Select target')).toHaveAccessibleDescription('Sun', ready)
    await expect.poll(read, ready).toMatchObject({
      slot: { target: 'sun', revision: original.revision! + 2 },
      backup: saved.digest,
      auto: null,
    })
  } finally {
    await other.close()
  }
})

test('an untouched shared link and the device lab preserve a guest flight until the pilot flies', async ({
  page,
}) => {
  await page.goto('/play?mode=sandbox')
  await opened(page)
  await button(page, 'Select target').click()
  await button(page, 'Moon').click()
  const read = async () => (await flightStorage(page, 'sandbox'))?.slot
  await expect.poll(read, ready).toMatchObject({ mode: 'sandbox', target: 'moon' })
  const saved = await read()
  await page.goto('/')
  const resume = page.getByRole('link', { name: 'Continue playing' })
  await expect(resume).toHaveCount(2)
  await resume.first().click()
  await opened(page)
  await expect(button(page, 'Select target')).toHaveAccessibleDescription('Moon')
  await page.goto('/play?selftest')
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'lab', ready)
  expect(await read()).toEqual(saved)
  const link = '/play?seed=42&body=mars'
  await page.goto(link)
  await opened(page)
  const guard = page.getByRole('dialog', { name: 'Fly here?' })
  await expect(guard).toContainText('Sandbox')
  await expect(guard).toContainText('selecting a target')
  await hide(page)
  await expect(page).toHaveURL(link)
  expect(await read()).toEqual(saved)
  await button(page, 'Fly here').click()
  await expect(button(page, 'Select target')).toHaveAccessibleDescription('Mars')
  expect(await read()).toEqual(saved)
  await button(page, 'Select target').click()
  await button(page, 'Moon').click()
  await expect(page).toHaveURL('/play')
  await expect.poll(read, ready).toMatchObject({ frame: 'mars', target: 'moon' })
  await page.reload()
  await opened(page)
  await expect(button(page, 'Select target')).toHaveAccessibleDescription('Moon')
  await flights(page)
  await expect(button(page, 'Load Sandbox')).toHaveAccessibleDescription(/Mars orbit/, ready)
  await button(page, 'Import & restore').click()
  await expect(button(page, 'Restore previous local save')).toBeVisible()
})

test('an explicit start on a new phone checks the requested cloud slot before flying', async ({
  page,
  browser,
}, info) => {
  test.skip(info.project.name !== 'chromium', 'Isolated signed-in account fixture')
  const pilot = await testPilot()
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true })
  try {
    await pilot.signIn(page)
    await opened(page)
    await button(page, 'Select target').click()
    await button(page, 'Moon').click()
    await flights(page)
    await expect(page.locator('.player-entry span')).toHaveText('Cloud up to date', ready)
    const original = await pilot.saved('sol')
    expect(original.voyage.snapshot.targetId).toBe('moon')
    await lowDetail(phone)
    await phone.route(
      pilot.origin + '/play',
      (route) => route.fulfill({ status: 302, headers: { Location: '/play?mode=sol' } }),
      { times: 1 },
    )
    await pilot.signIn(phone)
    const resume = button(phone, 'Continue Exploration · Earth')
    await expect(resume).toHaveAccessibleDescription(/^Cloud · Earth orbit/, ready)
    await capture(phone, 'cloud-start')
    await button(phone, 'Start over…').tap()
    await button(phone, 'Cancel').tap()
    expect(await flightStorage(phone, 'sol', true)).toBeNull()
    await resume.tap()
    await opened(phone)
    await expect(button(phone, 'Select target')).toHaveAccessibleDescription('Moon')
    expect(await pilot.saved('sol')).toEqual(original)
    expect(await flightStorage(phone, 'sol')).toBeNull()
  } finally {
    await phone.close()
    await pilot.close()
  }
})

test('flying from a shared place cannot displace an unseen cloud flight on a second device', async ({
  page,
  browser,
}, info) => {
  test.skip(info.project.name !== 'chromium', 'Isolated signed-in account fixture')
  const pilot = await testPilot()
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true })
  try {
    await lowDetail(phone)
    await pilot.signIn(phone)
    await opened(phone)
    // Leave Earth before setting up Sandbox. A phone still coasting can
    // upload an unrelated Earth save and change the desktop's cloud status.
    await phone.goto(pilot.origin)
    await pilot.signIn(page)
    await opened(page)
    await page.goto(pilot.origin + '/play?mode=sandbox')
    await opened(page)
    await button(page, 'Select target').click()
    await button(page, 'Moon').click()
    await flights(page)
    await expect(page.locator('.player-entry span')).toHaveText('Cloud up to date', ready)
    const original = await pilot.saved('sandbox')
    expect(original.voyage.snapshot.targetId).toBe('moon')
    const local = () => flightStorage(phone, 'sandbox', true)
    await phone.goto(pilot.origin + '/play?seed=1&body=mars')
    await opened(phone)
    await expect(button(phone, 'Select target')).toHaveAccessibleDescription('Mars')
    expect((await local())?.slot.revision).toBeUndefined()
    await button(phone, 'Select target').tap()
    await button(phone, 'Sun').tap()
    await flights(phone)
    await expect.poll(local, ready).toMatchObject({ slot: { frame: 'mars', target: 'sun' } })
    await expect(phone.locator('.player-entry span')).toHaveText(
      'Two saves · Choose which to keep',
      ready,
    )
    expect(await pilot.saved('sandbox')).toEqual(original)
    await capture(phone, 'cloud-conflict')
    await phone.reload()
    const review = button(phone, 'Review cloud save for Sandbox')
    await expect(review).toBeVisible(ready)
    await expect(button(phone, 'Continue Sandbox')).toHaveAccessibleDescription(/Mars orbit/)
    await review.tap()
    await expect(button(phone, 'Cancel')).toBeFocused()
    await button(phone, 'Cancel').tap()
    expect((await local())?.slot.target).toBe('sun')
    expect(await pilot.saved('sandbox')).toEqual(original)
    await review.tap()
    await button(phone, 'Replace device save').tap()
    await opened(phone)
    await expect(button(phone, 'Select target')).toHaveAccessibleDescription('Moon')
    expect((await local())?.backup).toBeTruthy()
    expect(await pilot.saved('sandbox')).toEqual(original)
  } finally {
    await phone.close()
    await pilot.close()
  }
})

test('a lapsed or mismatched sign-in offers the device copy before resuming a newer survey', async ({
  page,
  browser,
}) => {
  const pilot = await testPilot()
  const other = await browser.newPage()
  const device = () => flightStorage(page, 'sol', true)
  try {
    await pilot.signIn(page)
    await opened(page)
    await button(page, 'Select target').click()
    await button(page, 'Moon').click()
    await flights(page)
    await expect(page.locator('.player-entry span')).toHaveText('Cloud up to date', ready)
    const original = await device()
    expect(original?.slot).toMatchObject({ target: 'moon', surveys: 0 })
    await page.goto(pilot.origin)
    await expect(page.locator('.launch-note')).toContainText('active sign-in')

    await lowDetail(other)
    await pilot.signIn(other)
    await opened(other)
    await expect(button(other, 'Select target')).toHaveAccessibleDescription('Moon')
    await button(other, 'Select target').click()
    await button(other, 'Earth').click()
    await expect(button(other, 'Select target')).toHaveAccessibleDescription('Earth')
    await button(other, /^Scan/).click()
    await expect(button(other, /^Collect/)).toBeEnabled(ready)
    await flights(other)
    await expect(other.locator('.player-entry span')).toHaveText('Cloud up to date', ready)
    const newer = await pilot.saved('sol', (await flightStorage(other, 'sol', true))!.slot.digest)
    expect(newer.voyage.snapshot.journal.discoveries).toHaveLength(1)

    const requests: string[] = []
    page.on('request', (request) => {
      if (request.url().includes('/api/saves')) requests.push(request.method())
    })
    await page.setViewportSize({ width: 360, height: 640 })
    // Override only the next two flight documents. The account page can
    // then restore the original pilot's session through the fixture.
    for (const expired of [true, false]) {
      const identity = expired
        ? 'user:null,session:null'
        : "user:{id:'user_different'},session:{getToken:async()=>'different-pilot'}"
      await page.route(
        issuer + '/**',
        (route) =>
          route.fulfill({
            contentType: 'text/javascript',
            headers: { 'Access-Control-Allow-Origin': '*' },
            body: 'window.Clerk={load:async()=>{},' + identity + '}',
          }),
        { times: 1 },
      )
      await page.getByRole('link', { name: 'Continue playing' }).first().click()
      await expect(button(page, 'Sign in')).toBeFocused(ready)
      await expect(page.locator('#status')).toContainText('older progress')
      await expect(page.locator('body')).not.toHaveAttribute('data-flight', 'active')
      const local = button(page, 'Continue Exploration · Earth')
      await expect(local).toHaveAccessibleDescription(/On this device · Earth orbit · 0 worlds/)
      await expect(local).toBeInViewport({ ratio: 1 })
      expect(await device()).toEqual(original)
      expect(requests).toEqual([])
      if (expired) {
        await capture(page, 'expired-device')
        await local.click()
        await opened(page)
        await expect(button(page, 'Select target')).toHaveAccessibleDescription('Moon')
        await page.goto(pilot.origin)
      }
    }
    await button(page, 'Sign in').click()
    await expect(page).toHaveURL(pilot.origin + '/account')
    await button(page, 'Continue to flight').click()
    await opened(page)
    await expect(button(page, 'Select target')).toHaveAccessibleDescription('Earth')
    expect((await device())?.slot).toMatchObject({ target: 'earth', surveys: 1 })
    expect(requests).toContain('GET')
    expect(requests).not.toContain('PUT')
    expect(await pilot.saved('sol')).toEqual(newer)
    expect(await flightStorage(page, 'sol')).toBeNull()
  } finally {
    await other.close()
    await pilot.close()
  }
})

async function delayFirstCheck(page: Page, origin: string) {
  let release!: () => void
  const delayed = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route(
    origin + '/api/saves',
    async (route) => {
      await delayed
      await route.continue()
    },
    { times: 1 },
  )
  return release
}

test('a slow pilot check distinguishes unreadable storage from an empty flight slot', async ({
  page,
}) => {
  const pilot = await testPilot()
  let release: (() => void) | undefined
  try {
    await lowDetail(page)
    await pilot.signIn(page)
    await opened(page)
    await button(page, 'Select target').click()
    await button(page, 'Moon').click()
    await flights(page)
    await expect(page.locator('.player-entry span')).toHaveText('Cloud up to date', ready)
    const original = (await flightStorage(page, 'sol', true))!.slot
    release = await delayFirstCheck(page, pilot.origin)
    await page.setViewportSize({ width: 360, height: 640 })
    await page.addInitScript(() => {
      const open = IDBObjectStore.prototype.openCursor
      IDBObjectStore.prototype.openCursor = function (query, direction) {
        if (query === 'sol' && this.name === 'slots') {
          IDBObjectStore.prototype.openCursor = open
          throw new DOMException('Device storage unavailable', 'SecurityError')
        }
        return open.call(this, query, direction)
      }
    })
    await page.goto(pilot.origin + '/play?mode=sol')
    const review = button(page, 'Review device saves')
    await expect(review).toBeInViewport({ ratio: 1, ...ready })
    await expect(page.locator('#status')).toContainText('could not be opened')
    await expect(button(page, /Start new flight/)).toHaveCount(0)
    await capture(page, 'slow-unreadable')
    await review.click()
    await expect(page.locator('.flight-choices')).toContainText('Check saves again')
    await expect(page.locator('#status')).toContainText('Some saves could not be opened')
    expect((await flightStorage(page, 'sol', true))!.slot).toEqual(original)
    await expect(page.locator('body')).not.toHaveAttribute('data-flight', 'active')
  } finally {
    release?.()
    await pilot.close()
  }
})

test('starting a new flight during a slow check keeps both devices’ saves for review', async ({
  page,
  browser,
}) => {
  const pilot = await testPilot()
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true })
  const release = await delayFirstCheck(phone, pilot.origin)
  try {
    // Different target edits can have exactly the same visible save details.
    const instant = Date.now() - 60_000
    await page.clock.setFixedTime(instant)
    await phone.clock.setFixedTime(instant)
    await pilot.signIn(page)
    await opened(page)
    await button(page, 'Select target').click()
    await button(page, 'Moon').click()
    await flights(page)
    await expect(page.locator('.player-entry span')).toHaveText('Cloud up to date', ready)
    const original = await pilot.saved('sol')
    expect(original.voyage.snapshot.targetId).toBe('moon')

    await lowDetail(phone)
    await pilot.signIn(phone)
    const fresh = button(phone, 'Start new flight · Exploration · Earth')
    await expect(fresh).toBeInViewport({ ratio: 1, ...ready })
    await expect(phone.locator('#status')).toContainText('No device save')
    await expect(phone.locator('#status')).toContainText('choose which to keep')
    await expect(phone.locator('body')).not.toHaveAttribute('data-flight', 'active')
    await capture(phone, 'slow-new')
    await fresh.tap()
    await opened(phone)
    await expect(phone.locator('.mission')).not.toContainText('Offline ·')
    await expect(button(phone, 'Select target')).toHaveAccessibleDescription('Earth')
    await button(phone, 'Select target').tap()
    await button(phone, 'Mars').tap()
    await flights(phone)
    const local = () => flightStorage(phone, 'sol', true)
    await expect
      .poll(local, ready)
      .toMatchObject({ slot: { target: 'mars', pending: expect.any(String) } })
    release()
    await expect(phone.locator('.player-entry span')).toHaveText(
      'Two saves · Choose which to keep',
      ready,
    )
    await phone.reload()
    await expect(button(phone, 'Review cloud save for Exploration · Earth')).toBeVisible(ready)
    await expect(button(phone, 'Continue Exploration · Earth')).toHaveAccessibleDescription(
      /^On this device/,
    )
    const review = button(phone, 'Review cloud save for Exploration · Earth')
    const details = await review.getAttribute('aria-description')
    expect(details).toMatch(
      /^Cloud · Earth orbit · 0 worlds surveyed · Saved .* at \d\d:\d\d:\d\d$/,
    )
    await expect(button(phone, 'Continue Exploration · Earth')).toHaveAccessibleDescription(
      details!.replace(/^Cloud/, 'On this device'),
    )
    await expect(phone.locator('#status')).toContainText('Matching previews')
    await capture(phone, 'slow-conflict')
    await review.tap()
    await expect(phone.locator('#status')).toContainText('Matching previews')
    await expect(button(phone, 'Replace device save')).toHaveAccessibleDescription(details!)
    await button(phone, 'Cancel').tap()
    expect((await local())?.slot.target).toBe('mars')
    expect(await pilot.saved('sol')).toEqual(original)
  } finally {
    release()
    await phone.close()
    await pilot.close()
  }
})

test('distant cloud and device copies keep their seeds and save seconds through review', async ({
  page,
  browser,
}) => {
  const pilot = await testPilot()
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true })
  const mode = 'Exploration · The Great Unknown'
  const minute = Math.floor(Date.now() / 60_000) * 60_000 - 60_000
  try {
    await lowDetail(phone)
    await page.clock.setFixedTime(minute + 7000)
    await phone.clock.setFixedTime(minute + 42000)
    for (const device of [page, phone]) {
      await pilot.signIn(device)
      await opened(device)
    }
    await page.goto(pilot.origin + '/play?mode=unknown&galaxy=42')
    await opened(page)
    await button(page, /^Scan/).click()
    await expect(button(page, /^Collect/)).toBeEnabled(ready)
    await flights(page)
    await expect(page.locator('.player-entry span')).toHaveText('Cloud up to date', ready)
    const original = await pilot.saved('unknown')
    expect(original.voyage.snapshot.journal.seed).toBe(42)

    const downloads: string[] = []
    phone.on('request', (request) => {
      if (request.url().startsWith(pilot.origin + '/api/saves/unknown/'))
        downloads.push(request.url())
    })
    await phone.goto(pilot.origin + '/play?mode=unknown&galaxy=7')
    const local = button(phone, 'Continue ' + mode)
    await expect(local).toHaveAccessibleDescription(/^Cloud · .* at \d\d:\d\d · Seed 42$/, ready)
    await button(phone, 'Start over…').tap()
    await expect(phone.locator('#status')).toContainText('Seed 7')
    await button(phone, 'Start flight').tap()
    await opened(phone)
    await button(phone, /^Scan/).tap()
    await expect(button(phone, /^Collect/)).toBeEnabled(ready)
    await flights(phone)
    await expect(phone.locator('.player-entry span')).toHaveText(
      'Two saves · Choose which to keep',
      ready,
    )
    const device = await flightStorage(phone, 'unknown', true)
    expect(device?.slot.pending).toBeTruthy()
    await button(phone, 'Account & saves').tap()
    const panel = phone.getByRole('dialog', { name: 'Account & saves' })
    const card = panel
      .locator('.transfer-card')
      .filter({ hasText: 'Which flight should you keep?' })
    await expect(card).toContainText(/Cloud · .*:07 · Seed 42\s+Device · .*:42 · Seed 7/, ready)
    await button(phone, 'Use cloud save').tap()
    await expect(panel.locator('.transfer-review')).toContainText(
      /Cloud · .*:07 · Seed 42\s+Replacing · Device · .*:42 · Seed 7/,
    )
    await button(phone, 'Cancel').tap()
    await button(phone, 'Keep device save').tap()
    await expect(panel.locator('.transfer-review')).toContainText(
      /Device · .*:42 · Seed 7\s+Cloud · .*:07 · Seed 42/,
    )
    await button(phone, 'Cancel').tap()
    await phone.reload()
    const review = button(phone, 'Review cloud save for ' + mode)
    await expect(review).toHaveAccessibleDescription(
      /^Cloud · .* at \d\d:\d\d:07 · Seed 42$/,
      ready,
    )
    await expect(local).toHaveAccessibleDescription(
      /^On this device · .* at \d\d:\d\d:42 · Seed 7$/,
    )
    await expect(phone.locator('#status')).not.toContainText('Matching previews')
    await expect(review).toBeInViewport({ ratio: 1 })
    await expect(local).toBeInViewport({ ratio: 1 })
    await capture(phone, 'distant-conflict')
    await review.tap()
    await expect(button(phone, 'Cancel')).toBeFocused()
    await expect(phone.locator('#status')).toContainText(/:42 · Seed 7\./)
    await expect(button(phone, 'Replace device save')).toHaveAccessibleDescription(
      /^Cloud · .*:07 · Seed 42$/,
    )
    await capture(phone, 'distant-replace')
    await button(phone, 'Cancel').tap()
    expect(downloads).toEqual([])
    expect(await flightStorage(phone, 'unknown', true)).toEqual(device)
    expect(await pilot.saved('unknown')).toEqual(original)
  } finally {
    await phone.close()
    await pilot.close()
  }
})

test('a signed-in pilot continues a cloud-only flight on another device without re-uploading it', async ({
  page,
  browser,
}, info) => {
  test.skip(
    info.project.name !== 'chromium',
    'The mock pilot uses the isolated Chromium account fixture',
  )
  const pilot = await testPilot()
  const other = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true })
  try {
    await pilot.signIn(page)
    await opened(page)
    await page.goto(pilot.origin + '/play?mode=sandbox')
    await opened(page)
    await button(page, 'Select target').click()
    await button(page, 'Moon').click()
    await flights(page)
    await expect(page.locator('.flight-menu .autosave')).toContainText(
      'Autosaved on this device',
      ready,
    )
    await expect(page.locator('.player-entry span')).toHaveText('Cloud up to date', ready)
    const onFile = await pilot.saved('sandbox')
    expect(onFile.voyage.snapshot.targetId).toBe('moon')
    const writes: string[] = []
    other.on('request', (req) => {
      if (req.url().includes('/api/saves') && req.method() !== 'GET') writes.push(req.method())
    })
    await lowDetail(other)
    const release = await delayFirstCheck(other, pilot.origin)
    try {
      await pilot.signIn(other)
      await expect(button(other, 'Start new flight · Exploration · Earth')).toBeVisible(ready)
      await expect(other.locator('body')).not.toHaveAttribute('data-flight', 'active')
    } finally {
      release()
    }
    await opened(other)
    await capture(other, 'phone-cloud')
    await expect(button(other, 'Select target')).toHaveAccessibleDescription('Moon')
    expect(await warning(other)).toBe(false)
    expect((await flightStorage(other, 'sandbox', true))?.slot.revision).toBe(1)
    expect(await flightStorage(other, 'sandbox')).toBeNull()
    await other.goto(pilot.origin)
    await other.getByRole('link', { name: 'Continue playing' }).first().tap()
    await opened(other)
    await expect(button(other, 'Select target')).toHaveAccessibleDescription('Moon')
    expect(writes).toEqual([])
  } finally {
    await other.close()
    await pilot.close()
  }
})

test('a pilot can fly the device save without waiting for a slow cloud', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'Uses the isolated account fixture')
  const pilot = await testPilot()
  let release!: () => void
  const delayed = new Promise<void>((resolve) => {
    release = resolve
  })
  try {
    await pilot.signIn(page)
    await opened(page)
    await page.goto(pilot.origin + '/play?mode=sandbox')
    await opened(page)
    await button(page, 'Select target').click()
    await button(page, 'Moon').click()
    await flights(page)
    await expect(page.locator('.flight-menu .autosave')).toContainText(
      'Autosaved on this device',
      ready,
    )
    await expect(page.locator('.player-entry span')).toHaveText('Cloud up to date', ready)
    const { slot } = (await flightStorage(page, 'sandbox', true))!
    // Another device's save arrives only after this pilot has moved on.
    const newer = {
      id: 'aaaaaaab-1111-4111-8111-bbbbbbbbbbbb',
      digest: 'f'.repeat(64),
      size: 14,
      seed: 42,
      time: 100,
      savedAt: Date.now() + 60_000,
    }
    await page.route(pilot.origin + '/api/saves', async (route) => {
      await delayed
      await route.fulfill({ json: { sol: [], unknown: [], sandbox: [newer] } })
    })
    // A save in another mode cannot resume this explicit distant start.
    await page.goto(pilot.origin + '/play?mode=unknown&galaxy=42')
    await expect(
      button(page, 'Start new flight · Exploration · The Great Unknown · Seed 42'),
    ).toBeVisible(ready)
    // A reload would preserve the unanswered request in this history entry.
    await page.goto(pilot.origin)
    await page.getByRole('link', { name: 'Continue playing' }).first().click()
    await expect(page.locator('#status')).toContainText('older progress', ready)
    await button(page, 'Use device saves').click()
    await opened(page)
    const late = page.waitForResponse('**/api/saves')
    release()
    await late
    await flights(page)
    await expect(page.locator('body')).toHaveAttribute('data-flight', 'active')
    expect((await flightStorage(page, 'sandbox', true))?.slot).toEqual(slot)
  } finally {
    release()
    await pilot.close()
  }
})

test('a corrected device clock leaves both flights available without favouring the future save', async ({
  page,
}) => {
  const now = Date.now()
  const ahead = now + 2 * 86_400_000
  await page.clock.setFixedTime(ahead)
  await page.goto('/play?mode=sandbox')
  await opened(page)
  await button(page, 'Select target').click()
  await button(page, 'Moon').click()
  await flights(page)
  const sandbox = await flightStorage(page, 'sandbox')
  expect(sandbox).toMatchObject({ slot: { target: 'moon', stamp: { savedAt: ahead } }, auto: null })

  await page.clock.setFixedTime(now)
  await page.goto('/play')
  await opened(page)
  await expect(button(page, 'Select target')).toHaveAccessibleDescription('Moon')
  await page.goto('/play?mode=sol')
  await opened(page)
  await button(page, 'Select target').click()
  await button(page, 'Mars').click()
  await flights(page)
  const earth = await flightStorage(page, 'sol')
  expect(earth).toMatchObject({ slot: { target: 'mars', stamp: { savedAt: now } }, auto: null })

  await page.goto('/')
  await page.getByRole('link', { name: 'Continue playing' }).first().click()
  const current = button(page, 'Continue Exploration · Earth')
  const future = button(page, 'Continue Sandbox')
  await expect(page.locator('#status')).toContainText('ahead of this device', ready)
  await expect(current).toBeFocused()
  await expect(current).not.toHaveAccessibleDescription(/Future date/)
  await expect(future).toHaveAccessibleDescription(
    'On this device · Earth orbit · 0 worlds surveyed · ' +
      (await savedTime(page, 'sandbox')) +
      ' · Future date',
  )
  await expect(button(page, 'Check saves again')).toHaveCount(0)
  await capture(page, 'clock-choice')
  await current.press('Enter')
  await opened(page)
  await expect(button(page, 'Select target')).toHaveAccessibleDescription('Mars')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload()
  await expect(future).toBeInViewport({ ratio: 1, ...ready })
  await capture(page, 'clock-choice-phone')
  await future.click()
  await opened(page)
  await expect(button(page, 'Select target')).toHaveAccessibleDescription('Moon')
  expect(await flightStorage(page, 'sol')).toEqual(earth)
  expect(await flightStorage(page, 'sandbox')).toEqual(sandbox)
})

test('an undated file stays loadable without taking Continue away from the last played flight', async ({
  page,
}) => {
  await page.goto('/play?mode=sandbox')
  await opened(page)
  await button(page, 'Select target').click()
  await button(page, 'Mars').click()
  await flights(page)
  await expect.poll(async () => (await flightStorage(page, 'sandbox'))?.slot.target).toBe('mars')
  await button(page, 'Import & restore').click()
  await page.locator('.flight-cloud input[type=file]').setInputFiles({
    name: 'earth.json',
    mimeType: 'application/json',
    buffer: readFileSync('tests/fixtures/archive/flight-v3.txt'),
  })
  await button(page, 'Import save').click()
  await expect(page.locator('.transfer-message')).toContainText('saved.')
  await button(page, 'Back to flights').click()
  const earth = button(page, 'Load Exploration · Earth')
  await expect(earth).toHaveAccessibleDescription(/Save date unavailable/)
  await capture(page, 'imported-date')
  await page.goto('/')
  await page.getByRole('link', { name: 'Continue playing' }).first().click()
  await opened(page)
  await expect(button(page, 'Select target')).toHaveAccessibleDescription('Mars')
  await flights(page)
  await expect(earth).toHaveAccessibleDescription(/Save date unavailable/)
  await earth.click()
  await button(page, 'Load flight').click()
  await expect(button(page, /^Inspect/)).toBeEnabled(ready)
})

test('let a pilot choose when one release save has no reliable date without rewriting either', async ({
  page,
}) => {
  const rows = [3, 6].map((version) => {
    const file = readFileSync('tests/fixtures/archive/flight-v' + version + '.txt')
    return { text: file.toString(), digest: digest(file) }
  })
  await page.goto('/about.html')
  await page.evaluate(async (rows) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open('thegreatunknown-archive', 1)
      open.onupgradeneeded = () => open.result.createObjectStore('slots')
      open.onsuccess = () => resolve(open.result)
      open.onerror = () => reject(open.error)
    })
    try {
      const tx = db.transaction('slots', 'readwrite')
      const store = tx.objectStore('slots')
      for (const { text, digest } of rows) {
        const { header } = JSON.parse(text)
        store.put({ bytes: new TextEncoder().encode(text), digest }, header.mode)
        store.put(header.revision, ['revision', header.mode])
      }
      // A previous client overwrote this mode after a newer client saved.
      // Its stale sidecar must not decide which of these saves to resume.
      store.put({ digest: rows[1]!.digest, savedAt: Date.now() }, ['saved-at', 'sol'])
      store.put({ digest: rows[1]!.digest, savedAt: Date.now() }, ['saved-at', 'sandbox'])
      await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve()
        tx.onabort = () => reject(tx.error)
      })
    } finally {
      db.close()
    }
  }, rows)
  const sol = (await flightStorage(page, 'sol'))?.slot
  const sandbox = (await flightStorage(page, 'sandbox'))?.slot
  await page.goto('/')
  await page.getByRole('link', { name: 'Continue playing' }).first().click()
  await expect(button(page, 'Continue Sandbox')).toHaveAccessibleDescription(
    new RegExp('Docked at Meridian .*' + (await savedTime(page, 'sandbox'))),
    ready,
  )
  const choice = button(page, 'Continue Exploration · Earth')
  await expect(choice).toHaveAccessibleDescription(
    /Earth orbit · 1 world surveyed · Save date unavailable/,
  )
  await choice.click()
  await opened(page)
  await expect(button(page, /^Inspect/)).toBeEnabled(ready)
  await flights(page)
  await expect(button(page, 'Load Sandbox')).toHaveAccessibleDescription(
    new RegExp('Docked at Meridian .*' + (await savedTime(page, 'sandbox'))),
  )
  expect((await flightStorage(page, 'sol'))?.slot).toEqual(sol)
  expect((await flightStorage(page, 'sandbox'))?.slot).toEqual(sandbox)
})

test('account navigation waits for guest autosave without an unsaved-flight prompt', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'chromium', 'Uses the isolated account fixture')
  const pilot = await testPilot()
  const dialogs: string[] = []
  page.on('dialog', (dialog) => {
    dialogs.push(dialog.type())
    void dialog.accept()
  })
  try {
    await page.route(pilot.origin + '/account', (route) =>
      route.fulfill({ contentType: 'text/html', body: 'Pilot account' }),
    )
    await page.goto(pilot.origin + '/play')
    await button(page, 'Fly on my own').click()
    await opened(page)
    await button(page, 'Select target').click()
    await button(page, 'Moon').click()
    expect(await warning(page)).toBe(false)
    await button(page, 'Account').click()
    await button(page, 'Sign in or create account').click()
    await button(page, 'Cancel').click()
    expect(await warning(page)).toBe(false)
    expect((await flightStorage(page, 'sol'))?.slot.target).toBe('moon')
    await button(page, 'Sign in or create account').click()
    await button(page, 'Continue').click()
    await expect(page).toHaveURL(pilot.origin + '/account')
    expect(dialogs).toEqual([])
  } finally {
    await pilot.close()
  }
})
test('signed-in edits sync with no menus, survive an outage and resume on a second device', async ({
  page,
  browser,
}, info) => {
  test.skip(info.project.name !== 'chromium', 'Isolated signed-in account fixture')
  const pilot = await testPilot()
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true })
  const local = async () => (await flightStorage(page, 'sol', true))?.slot
  const target = async (name: string) => {
    await button(page, 'Select target').click()
    await button(page, name).click()
  }
  try {
    await pilot.signIn(page)
    await opened(page)
    await target('Moon')
    await expect.poll(async () => (await local())?.target, ready).toBe('moon')
    await expect.poll(async () => (await local())?.pending, ready).toBeUndefined()
    expect((await pilot.saved('sol')).voyage.snapshot.targetId).toBe('moon')
    await page.route(pilot.origin + '/api/saves**', (route) => route.abort())
    await target('Mars')
    await expect.poll(local, ready).toMatchObject({ target: 'mars', pending: expect.any(String) })
    // We have seen the offline edit autosave in flight. Pause so a new
    // 30-second coast save cannot start between verification and reload.
    // An exit during commit correctly takes the interruption path above.
    await button(page, 'Pause').click()
    await expect(page.locator('.factor')).toHaveText('Paused')
    await hide(page)
    await expect
      .poll(() => flightStorage(page, 'sol', true), ready)
      .toMatchObject({
        slot: { target: 'mars', pending: expect.any(String) },
        auto: null,
      })
    const offline = (await local())!
    expect(offline.stamp?.digest).toBe(offline.digest)
    expect(offline.pending).toBe(offline.digest)
    expect((await pilot.saved('sol')).voyage.snapshot.targetId).toBe('moon')
    await page.reload()
    await opened(page)
    await expect(page.locator('.mission:visible')).toContainText(
      'Offline · Resumed this device’s save',
    )
    await expect(button(page, 'Select target')).toHaveAccessibleDescription('Mars')
    expect((await local())?.pending).toBe(offline.digest)
    await page.unroute(pilot.origin + '/api/saves**')
    await page.evaluate(() => window.dispatchEvent(new Event('online')))
    await expect.poll(async () => (await local())?.pending, ready).toBeUndefined()
    expect((await pilot.saved('sol')).voyage.snapshot.targetId).toBe('mars')
    await lowDetail(phone)
    await pilot.signIn(phone)
    await opened(phone)
    await expect(button(phone, 'Select target')).toHaveAccessibleDescription('Mars')
    await expect(phone.locator('.mission')).not.toContainText('Offline ·')
    expect(await flightStorage(phone, 'sol')).toBeNull()
  } finally {
    await phone.close()
    await pilot.close()
  }
})

test('an available flight in another mode preserves the upload interval until pause', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'chromium', 'Isolated signed-in account fixture')
  const pilot = await testPilot()
  const local = async () => (await flightStorage(page, 'sol', true))?.slot
  const target = async (name: string) => {
    await button(page, 'Select target').click()
    await button(page, name).click()
    // Present the selection, then pass the four-second local write interval.
    await page.clock.fastForward(50)
    await page.clock.fastForward(4_100)
    await expect.poll(async () => (await local())?.target, ready).toBe(name.toLowerCase())
  }
  let uploads = 0
  try {
    await page.route(pilot.origin + '/api/saves', async (route) => {
      const response = await route.fetch()
      const history = await response.json()
      history.sandbox = [
        {
          id: 'aaaaaaab-1111-4111-8111-bbbbbbbbbbbb',
          digest: 'a'.repeat(64),
          size: 14,
          seed: 42,
          time: 100,
          savedAt: 1,
        },
      ]
      await route.fulfill({ response, json: history })
    })
    page.on('request', (request) => {
      if (request.method() === 'PUT') uploads++
    })
    // On a software renderer just waiting for a clickable button can
    // exhaust the 20 s upload interval and reach the 30 s coast save.
    await page.clock.install()
    await enter(page, true, pilot)
    await page.clock.pauseAt(new Date((await page.evaluate(() => Date.now())) + 5_000))
    await target('Moon')
    await expect.poll(async () => (await local())?.pending, ready).toBeUndefined()
    expect(uploads).toBe(1)
    await target('Mars')
    await target('Moon')
    expect(uploads).toBe(1)
    expect((await local())?.pending).toBeTruthy()
    // Flights opens a live picker. Only a real pause should flush the
    // pending change before the next routine upload is due.
    await button(page, 'Pause').click()
    await page.clock.fastForward(50)
    await expect(button(page, 'Resume')).toBeVisible()
    await expect.poll(async () => (await local())?.pending, ready).toBeUndefined()
    expect(uploads).toBe(2)
    expect((await pilot.saved('sol')).voyage.snapshot.targetId).toBe('moon')
  } finally {
    await pilot.close()
  }
})

test('a new autosave after a lost upload receipt follows its own cloud version on reload', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'chromium', 'Uses the isolated account fixture')
  const pilot = await testPilot()
  const local = async () => (await flightStorage(page, 'sol', true))?.slot
  const aim = async (name: string) => {
    await button(page, 'Select target').click()
    await button(page, name).click()
  }
  const uploads: string[] = []
  const requests: string[] = []
  try {
    await pilot.signIn(page)
    await opened(page)
    const endpoint = pilot.origin + '/api/saves/sol'
    page.on('request', (req) => {
      if (req.url() === endpoint && req.method() === 'PUT') {
        uploads.push(req.headers()['if-match'] ?? req.headers()['if-none-match']!)
        requests.push(req.headers()['idempotency-key']!)
      }
    })
    let interrupted = false
    await page.route(
      endpoint,
      async (route) => {
        const response = await route.fetch()
        expect(response.status()).toBe(200)
        interrupted = true
        await route.abort()
      },
      { times: 1 },
    )
    await aim('Moon')
    await expect.poll(() => interrupted, ready).toBe(true)
    await page.route(pilot.origin + '/api/saves', (route) => route.abort())
    await aim('Mars')
    await expect.poll(local, ready).toMatchObject({ target: 'mars', pending: expect.any(String) })
    expect((await pilot.saved('sol')).voyage.snapshot.targetId).toBe('moon')
    await page.unroute(pilot.origin + '/api/saves')
    await page.reload()
    await opened(page)
    await expect(button(page, 'Select target')).toHaveAccessibleDescription('Mars')
    await expect.poll(async () => (await local())?.pending, ready).toBeUndefined()
    expect((await pilot.saved('sol')).voyage.snapshot.targetId).toBe('mars')
    // The retry repeats the lost request. A reload that beats the page's own
    // save receipt keeps a slightly newer copy, which is one more upload.
    // Each new upload must follow a different cloud version.
    expect(uploads.slice(0, 2)).toEqual(['*', '*'])
    expect(requests[1]).toBe(requests[0])
    const later = uploads.slice(2)
    expect([1, 2]).toContain(later.length)
    for (const parent of later) expect(parent).toMatch(/^"[a-f0-9-]+"$/)
    expect(new Set(later).size).toBe(later.length)
    expect(new Set(requests.slice(1)).size).toBe(requests.length - 1)
  } finally {
    await pilot.close()
  }
})
