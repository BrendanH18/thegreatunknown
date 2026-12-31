import { expect, test, type Page } from '@playwright/test'
import type * as Player from '../../src/cloud/player'
import type * as Archive from '../../src/game/archive'
import type * as Storage from '../../src/game/archiveStorage'
import type * as Ledger from '../../src/game/archiveSync'
import type * as Menu from '../../src/ui/flightCloud'
import type * as Flights from '../../src/ui/flightMenu'
import type { CloudSave } from '../../src/core/cloudProtocol'

test.beforeEach(async ({ page }) => {
  await page.route('**/__saves', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<main></main>' }),
  )
  await page.goto('http://127.0.0.1:5173/__saves')
})

const save = (id: number): CloudSave => ({
  id: 'aaaaaaab-1111-4111-8111-00000000000' + id,
  digest: String(id).repeat(64),
  size: 14,
  seed: 42,
  time: 100 * id,
  savedAt: Date.UTC(2026, 11, 20 + id),
})

// A signed-in pilot whose session and account service belong to the test.
const pilot = (page: Page) =>
  page.evaluateHandle(async () => {
    const path = '/src/cloud/player.ts'
    const { createPlayer }: typeof Player = await import(path)
    const key = document.createElement('meta')
    key.name = 'flight-account'
    key.content = 'pk_test_' + btoa('clerk.example$')
    document.head.append(key)
    localStorage.setItem('tgu-player.https://clerk.example', 'user_A')
    Object.assign(window, {
      Clerk: {
        user: { id: 'user_A', primaryEmailAddress: { emailAddress: 'pilot@example.com' } },
        session: { id: 'sess_A', getToken: async () => 'local-test' },
        signOut: async () => sessionStorage.setItem('providerSignOut', 'called'),
        load: async () => {},
      },
    })
    return createPlayer(async () => {
      throw new Error('No world should open')
    })
  })

test('a failed upload still offers other cloud saves, and an expired session withdraws them', async ({
  page,
}) => {
  let expired = false
  let uploads = 0
  await page.route('**/api/saves', (route) =>
    expired
      ? route.fulfill({ status: 401 })
      : route.fulfill({ json: { sol: [], unknown: [], sandbox: [save(1)] } }),
  )
  await page.route('**/api/saves/sol', (route) => {
    uploads++
    return route.fulfill({ status: 503 })
  })
  await page.evaluate(async () => {
    const path = '/src/game/'
    const storage: typeof Storage = await import(path + 'archiveStorage.ts')
    const { queueSave, baseKey }: typeof Ledger = await import(path + 'archiveSync.ts')
    const { checksum }: typeof Archive = await import(path + 'archive.ts')
    const bytes = new TextEncoder().encode('queued device flight')
    const next = { bytes, digest: await checksum(bytes) }
    await storage.access(
      storage.connections('https://clerk.example/user_A'),
      'sol',
      new AbortController().signal,
      { previous: storage.absent, mark: 0, next, revision: 1 },
      {
        key: baseKey('sol'),
        apply: (store) => queueSave(store, next, { mode: 'sol', revision: 1, seed: 42, time: 100 }),
      },
    )
  })
  const player = await pilot(page)
  const view = () =>
    player.evaluate((p) => [p.status(), p.attention('sandbox'), p.history('sandbox').length])
  await expect.poll(view).toEqual(['offline', 'available', 1])
  expect(uploads).toBe(1)
  expired = true
  await player.evaluate((p) => p.refresh())
  expect(await view()).toEqual(['signIn', undefined, 0])
  await player.evaluate((p) => p.dispose())
})

for (const next of ['edit', 'repeat restore']) {
  test(`one unreadable cloud file leaves Sandbox syncing after an Earth ${next}`, async ({
    page,
  }) => {
    const parent = save(1)
    const { moon, sandbox } = await page.evaluate(
      async ({ next, parent }) => {
        const path = '/src/game/'
        const storage: typeof Storage = await import(path + 'archiveStorage.ts')
        const { syncLog, baseKey, acceptRemote, queueSave }: typeof Ledger = await import(
          path + 'archiveSync.ts'
        )
        const { checksum }: typeof Archive = await import(path + 'archive.ts')
        const open = storage.connections('https://clerk.example/user_A')
        const signal = new AbortController().signal
        const log = syncLog(open)
        async function write(mode: 'sol' | 'sandbox', label: string, restore?: 'head' | 'earlier') {
          const { value, mark } = await storage.observe(open, mode, signal)
          if (value !== storage.absent && !storage.isRow(value)) throw Error('Invalid slot')
          const state = await log.state(mode, signal)
          const revision = mark + 1
          const bytes = new TextEncoder().encode(label)
          const row = { bytes, digest: await checksum(bytes) }
          await storage.access(
            open,
            mode,
            signal,
            { previous: value, mark, next: row, revision },
            {
              key: baseKey(mode),
              apply(store, _, base) {
                if (restore) acceptRemote(store, mode, base, state, parent)
                if (restore !== 'head')
                  queueSave(store, row, { mode, revision, seed: 42, time: 100 })
              },
            },
          )
          return { digest: row.digest, size: bytes.length }
        }
        await write('sol', 'Ceres', 'head')
        const moon = await write('sol', 'Moon')
        await log.sending('sol', await log.state('sol', signal), signal)
        if (next === 'edit') await write('sol', 'Mars')
        else {
          // Both replies are lost. The first upload lands after the pilot
          // chooses Ceres again, still on the very same cloud parent.
          await write('sol', 'Ceres', 'head')
          await write('sol', 'Mars', 'earlier')
          await log.sending('sol', await log.state('sol', signal), signal)
          await write('sol', 'Ceres', 'head')
        }
        return { moon, sandbox: await write('sandbox', 'Earth') }
      },
      { next, parent: parent.id },
    )
    const head = { ...save(2), ...moon }
    const uploaded = { ...save(3), ...sandbox }
    let reads = 0
    await page.route('**/api/saves', (route) =>
      route.fulfill({ json: { sol: [head, parent], unknown: [], sandbox: [] } }),
    )
    await page.route('**/api/saves/sol/*', (route) => {
      reads++
      return route.fulfill({ status: 503 })
    })
    await page.route('**/api/saves/sandbox', (route) => route.fulfill({ json: uploaded }))
    const player = await pilot(page)
    await player.evaluate((p) => p.initialSync())
    expect(reads).toBe(1)
    expect(await player.evaluate((p) => p.history('sol'))).toEqual([head, parent])
    expect(await player.evaluate((p) => p.history('sandbox'))).toEqual([uploaded])
    expect(await player.evaluate((p) => p.attention('sol'))).toBe(
      next === 'edit' ? 'conflict' : 'inspect',
    )
    expect(await player.evaluate((p) => p.status())).toBe('offline')
    await player.evaluate((p) => p.dispose())
  })
}

async function openAccount(page: Page) {
  const player = await pilot(page)
  await player.evaluate(async (player) => {
    const path = '/src/ui/flightCloud.ts'
    const { attachTransfers }: typeof Menu = await import(path)
    const menu = attachTransfers(
      document.body,
      document.querySelector('main')!,
      { player, refresh() {} },
      new AbortController().signal,
    )
    menu.open('sol')
  })
  return player
}

test('sign out clears an expired selection and refuses to sign out another active pilot', async ({
  page,
}) => {
  await page.route('**/api/saves', (route) => route.fulfill({ status: 401 }))
  await openAccount(page)
  const selection = 'tgu-player.https://clerk.example'
  const leave = page.getByRole('button', { name: 'Sign out', exact: true })
  await expect(page.locator('.flight-cloud header p')).toContainText('Sign in again')
  await page.evaluate(() => {
    Object.assign(Reflect.get(window, 'Clerk'), { user: { id: 'user_B' } })
  })
  await leave.click()
  await leave.click()
  await expect(page.locator('.transfer-message')).toContainText('Your session changed')
  expect(await page.evaluate((key) => localStorage.getItem(key), selection)).toBe('user_A')
  await page.evaluate(() => {
    Object.assign(Reflect.get(window, 'Clerk'), { user: null, session: null })
  })
  await leave.click()
  await leave.click()
  await expect(page).toHaveURL('http://127.0.0.1:5173/')
  expect(await page.evaluate((key) => localStorage.getItem(key), selection)).toBeNull()
  expect(await page.evaluate(() => sessionStorage.getItem('providerSignOut'))).toBeNull()
})

test('an expired restore withdraws the email and cloud history immediately', async ({ page }) => {
  await page.route('**/api/saves', (route) =>
    route.fulfill({ json: { sol: [save(2), save(1)], unknown: [], sandbox: [] } }),
  )
  await page.route('**/api/saves/sol/*', (route) => route.fulfill({ status: 401 }))
  const player = await openAccount(page)
  const panel = page.locator('.flight-cloud')
  await expect(panel).toContainText('pilot@example.com')
  await panel.locator('summary').click()
  await page.getByRole('button', { name: 'Restore this version' }).click()
  await page.getByRole('button', { name: 'Import save' }).click()
  await expect(panel).toContainText('Your session changed')
  await expect(panel.locator('header p')).toHaveText('Sync paused · Sign in again')
  await expect(panel).not.toContainText('pilot@example.com')
  await expect(panel.locator('summary')).toHaveCount(0)
  await expect(panel).not.toContainText('automatically when connected')
  expect(await player.evaluate((p) => p.attention('sol'))).toBeUndefined()
  await player.evaluate((p) => p.dispose())
})

test('the Retry sync result follows automatic recovery and a later outage', async ({ page }) => {
  let full = true
  await page.route('**/api/saves', (route) =>
    full
      ? route.fulfill({ status: 503 })
      : route.fulfill({ json: { sol: [], unknown: [], sandbox: [] } }),
  )
  const player = await openAccount(page)
  const message = page.locator('.transfer-message')
  const announcements = page.locator('.flight-cloud').getByRole('status')
  await expect(page.locator('.flight-cloud header p')).toHaveText('Sync paused · Will retry online')
  const spoken = await page.locator('.flight-cloud').evaluateHandle((panel) => {
    const changes: string[] = []
    new MutationObserver((records) => {
      for (const { target } of records) {
        if (target instanceof HTMLElement && target.role === 'status')
          changes.push(target.textContent!)
      }
    }).observe(panel, { childList: true, subtree: true })
    return changes
  })
  await page.getByRole('button', { name: 'Retry sync' }).click()
  await expect(message).toHaveText('Sync paused · Will retry online')
  expect(await spoken.jsonValue()).toEqual(['Checking saves…', 'Sync paused · Will retry online'])
  full = false
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await expect(page.locator('.flight-cloud header p')).toHaveText('Cloud up to date')
  await expect(message).toHaveText('Cloud up to date')
  await expect(announcements).toHaveText(['Cloud up to date'])
  await page.evaluate(() => window.dispatchEvent(new Event('offline')))
  await expect(message).toHaveText('Sync paused · Will retry online')
  await expect(announcements).toHaveText(['Sync paused · Will retry online'])
  await page.locator('.flight-cloud input[type=file]').setInputFiles({
    name: 'invalid.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{}'),
  })
  await expect(announcements).toHaveText(['Sync paused · Will retry online', /Could not verify/])
  await player.evaluate((p) => p.dispose())
})

test('a quiet sync keeps the pilot’s place, and a newer save retires the restore button', async ({
  page,
}) => {
  let list = [save(2), save(1)]
  await page.clock.setFixedTime(list[0]!.savedAt)
  await page.route('**/api/saves', (route) =>
    route.fulfill({ json: { sol: list, unknown: [], sandbox: [] } }),
  )
  const player = await openAccount(page)
  const history = page.locator('.flight-cloud details')
  const restore = page.getByRole('button', { name: 'Restore from cloud', exact: true })
  await expect(restore).toBeVisible()
  await history.locator('summary').click()
  await expect(history).toHaveAttribute('open')
  await player.evaluate((p) => p.refresh())
  // Outlast the storage reads that follow a finished sync.
  await page.waitForTimeout(500)
  await expect(history).toHaveAttribute('open')
  await expect(history.locator('summary')).toBeFocused()
  // Midnight passes with the panel open.
  const today = page.getByText('Saved today')
  await expect(today).toHaveCount(1)
  await page.clock.setFixedTime(list[0]!.savedAt + 864e5)
  await player.evaluate((p) => p.refresh())
  await expect(today).toHaveCount(0)
  // Press the old button in the gap between a sync and its redraw.
  list = [save(3), ...list]
  await player.evaluate(async (player) => {
    const old = [...document.querySelectorAll('button')].find(
      (b) => b.textContent === 'Restore from cloud',
    )!
    const watching = new AbortController()
    player.watch(() => {
      if (player.history('sol').length < 3) return
      watching.abort()
      old.click()
    }, watching.signal)
    await player.refresh()
  })
  await expect(page.getByText('A save changed. Review the latest copies')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Import save' })).toHaveCount(0)
  await player.evaluate((p) => p.dispose())
})

test('the crash menu remembers the chosen save while its list is empty', async ({ page }) => {
  const shown = await page.evaluate(async () => {
    const path = '/src/ui/flightMenu.ts'
    const { createFlightEnd }: typeof Flights = await import(path)
    const end = createFlightEnd(document.body, 'Hard landing', 'Mars', 0, 'sol', {
      retry() {},
      load() {},
      start() {},
    })
    const slots = (['sol', 'sandbox'] as const).map((mode) => ({
      mode,
      revision: 1,
      seed: 1,
      time: 0,
    }))
    const select = document.querySelector<HTMLSelectElement>('.flight-ended select')!
    end.update(slots, false, '')
    const values = [select.value]
    select.value = 'sandbox'
    select.dispatchEvent(new Event('change'))
    // Hiding the tab empties the list. Returning fills it again.
    end.update([], false, '')
    end.update(slots, false, '')
    values.push(select.value)
    end.dispose()
    return values
  })
  expect(shown).toEqual(['sol', 'sandbox'])
})

test('the crash warning and rewind action follow the selected save', async ({ page }) => {
  const card = await page.evaluateHandle(async () => {
    const path = '/src/ui/flightMenu.ts'
    const { createFlightEnd }: typeof Flights = await import(path)
    const loads: { mode: string; checkpoint: boolean }[] = []
    const end = createFlightEnd(
      document.body,
      'Hard landing',
      'Mars',
      0,
      'sol',
      {
        retry() {},
        start() {},
        load(mode, checkpoint) {
          loads.push({ mode, checkpoint: !!checkpoint })
        },
      },
      undefined,
      (slot) => slot.mode !== 'unknown',
    )
    const slots = (['sol', 'unknown', 'sandbox'] as const).map((mode) => ({
      mode,
      revision: 1,
      seed: 1,
      time: 0,
    }))
    end.update(slots, false, '')
    return { end, loads }
  })
  const choose = page.getByRole('combobox', { name: 'Saved flight' })
  const rewind = page.getByRole('button', { name: 'Load earlier checkpoint' })
  const note = page.locator('#rewind-note')
  await expect(rewind).toHaveAccessibleDescription(/replaces your Exploration · Earth save/)
  await choose.selectOption('sandbox')
  await expect(note).toBeVisible()
  await expect(rewind).toHaveAccessibleDescription(/replaces your Sandbox save/)
  await choose.selectOption('unknown')
  await expect(rewind).toBeHidden()
  await expect(note).toBeHidden()
  await expect(note).toBeEmpty()
  await choose.selectOption('sandbox')
  await expect(rewind).toHaveAccessibleDescription(/replaces your Sandbox save/)
  await rewind.click()
  expect(await card.evaluate(({ loads }) => loads)).toEqual([{ mode: 'sandbox', checkpoint: true }])
  await card.evaluate(({ end }) => end.dispose())
})
