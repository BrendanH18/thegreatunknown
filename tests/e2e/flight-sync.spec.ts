import { expect, test } from '@playwright/test'
import type * as Storage from '../../src/game/archiveStorage'
import type * as Ledger from '../../src/game/archiveSync'
import type * as Archive from '../../src/game/archive'
import type * as Clerk from '../../src/cloud/clerk'
import type * as Player from '../../src/cloud/player'
import type * as Menu from '../../src/ui/flightCloud'
import type { Mode } from '../../src/core/contracts'
import type { Row } from '../../src/game/archiveStorage'

test.beforeEach(async ({ page }) => {
  await page.route('**/__sync', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<main></main>' }),
  )
  await page.goto('http://127.0.0.1:5173/__sync')
})

test('the local slot, counter and pending request commit together even across a reload', async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const source = (name: string) => import('/src/game/' + name + '.ts')
    const storage: typeof Storage = await source('archiveStorage')
    const { connections, access, observe, isRow, transact, ArchiveConflict } = storage
    const { syncLog, queueSave, baseKey }: typeof Ledger = await source('archiveSync')
    const { checksum, createPlayerArchive }: typeof Archive = await source('archive')
    const signal = new AbortController().signal
    const namespace = 'test-issuer/user_A'
    const open = connections(namespace)
    const log = syncLog(open)
    const mode: Mode = 'sol'
    async function write(revision: number, interrupt = false) {
      const { value, mark } = await observe(open, mode, signal)
      if (value !== storage.absent && !isRow(value)) throw new Error('Missing device record')
      const bytes = new TextEncoder().encode('verified fixture ' + revision)
      const next: Row = { bytes, digest: await checksum(bytes) }
      await access(
        open,
        mode,
        signal,
        { previous: value, mark, next, revision },
        {
          key: baseKey(mode),
          apply(store) {
            queueSave(store, next, { mode, revision, time: revision, seed: 1 })
            if (interrupt) throw new Error('Simulated quota failure')
          },
        },
      )
      return log.state(mode, signal)
    }
    const first = await write(1)
    const second = await write(2)
    const head = crypto.randomUUID()
    const after = await log.acknowledge(mode, first, head, signal)
    const rollback = await write(3, true).then(
      () => false,
      () => true,
    )
    const intact = await log.state(mode, signal)
    const current = await log.read(mode, intact.pending!, signal)
    const copy = await syncLog(connections(namespace)).state(mode, signal)
    const other = await syncLog(connections('test-issuer/user_B')).state(mode, signal)
    const guest = await syncLog(connections()).state(mode, signal)
    const sandbox = await log.state('sandbox', signal)
    const stale = await log.acknowledge(mode, first, crypto.randomUUID(), signal).then(
      () => false,
      (error) => error instanceof ArchiveConflict,
    )
    const archive = createPlayerArchive({ namespace, changed() {} })
    const confirmed = await archive.transfer.queued(mode, copy, signal)
    await transact(open, mode, signal, { write: true }, (value, store) => {
      if (!isRow(value)) throw new Error('Missing row')
      value.bytes[0] = 0
      store.put(value, mode)
    })
    const damaged = await archive.transfer.queued(mode, copy, signal).then(
      () => false,
      () => true,
    )
    archive.live.dispose()
    return {
      rollback,
      latestRequest: after.pending?.request === second.pending?.request && after.base === head,
      stillQueued: copy.pending?.request === second.pending?.request && copy.base === head,
      bytes: new TextDecoder().decode(confirmed.bytes),
      intact: current.digest === second.pending?.digest,
      other: other.revision,
      guest: guest.revision,
      sandbox: sandbox.revision,
      stale,
      damaged,
    }
  })
  expect(result).toEqual({
    rollback: true,
    latestRequest: true,
    stillQueued: true,
    bytes: 'verified fixture 2',
    intact: true,
    other: 0,
    guest: 0,
    sandbox: 0,
    stale: true,
    damaged: true,
  })
  await page.reload()
  const pending = await page.evaluate(async () => {
    const path = '/src/game/'
    const { connections }: typeof Storage = await import(path + 'archiveStorage.ts')
    const { syncLog }: typeof Ledger = await import(path + 'archiveSync.ts')
    const log = syncLog(connections('test-issuer/user_A'))
    return (await log.state('sol', new AbortController().signal)).pending?.revision
  })
  expect(pending).toBe(2)
  const duplicate = await page.evaluate(async () => {
    const path = '/src/game/'
    const { connections }: typeof Storage = await import(path + 'archiveStorage.ts')
    const { syncLog }: typeof Ledger = await import(path + 'archiveSync.ts')
    const log = syncLog(connections('test-issuer/user_A'))
    const signal = new AbortController().signal
    const before = await log.state('sol', signal)
    const id = crypto.randomUUID()
    await log.retryAgainst('sol', before, id, signal)
    const observed = await log.state('sol', signal)
    const first = await log.acknowledge('sol', observed, id, signal)
    const repeated = await log.acknowledge('sol', observed, id, signal)
    return !first.pending && !repeated.pending && repeated.base === id
  })
  expect(duplicate).toBe(true)
})

test('a new pilot finds a Sandbox save and reviews a missing cloud copy before creating it', async ({
  page,
}) => {
  const posted: string[] = []
  const save = {
    id: 'aaaaaaab-1111-4111-8111-bbbbbbbbbbbb',
    digest: 'f'.repeat(64),
    size: 14,
    seed: 42,
    time: 100,
    savedAt: Date.now(),
  }
  await page.route('**/api/saves', (route) =>
    route.fulfill({ json: { sol: [], unknown: [], sandbox: [save] } }),
  )
  await page.route('**/api/saves/sol', async (route) => {
    const request = route.request()
    posted.push(request.method() + ' ' + request.headers()['if-none-match'])
    await route.fulfill({
      json: {
        ...save,
        digest: request.headers()['x-save-digest'],
        size: request.postDataBuffer()?.length,
      },
    })
  })
  await page.evaluate(async () => {
    const path = '/src/'
    const { createPlayer }: typeof Player = await import(path + 'cloud/player.ts')
    const { attachTransfers }: typeof Menu = await import(path + 'ui/flightCloud.ts')
    const key = document.createElement('meta')
    key.name = 'flight-account'
    key.content = 'pk_test_' + btoa('clerk.example$')
    document.head.append(key)
    localStorage.setItem('tgu-player.https://clerk.example', 'user_A')
    Object.assign(window, {
      Clerk: {
        user: { id: 'user_A' },
        session: { id: 'sess_A', getToken: async () => 'local-test' },
        load: async () => {},
      },
    })
    const player = createPlayer(async () => {
      throw new Error('No world should open')
    })
    const lifetime = new AbortController()
    const menu = attachTransfers(
      document.body,
      document.querySelector('main')!,
      { player, refresh() {} },
      lifetime.signal,
    )
    menu.button.onclick = () => menu.open('sol')
    const receipt = document.createElement('output')
    document.body.append(receipt)
    menu.showReceipt(receipt, { mode: 'sol', revision: 1, seed: 42, time: 100 })
    window.addEventListener(
      'pagehide',
      () => {
        lifetime.abort()
        player.dispose()
      },
      { once: true },
    )
  })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const picker = page.getByLabel('Save mode')
  await expect(page.locator('.player-entry span')).toHaveText('Cloud save available')
  await button('Account & saves').click()
  await expect(picker).toHaveValue('sandbox')
  await expect(button('Restore from cloud')).toBeVisible()
  await picker.selectOption('sol')
  await button('Sync now').click()
  await expect(picker).toHaveValue('sol')
  await expect(page.getByText('No cloud save yet.')).toBeVisible()
  await page.evaluate(async () => {
    const path = '/src/game/'
    const storage: typeof Storage = await import(path + 'archiveStorage.ts')
    const { queueSave, baseKey }: typeof Ledger = await import(path + 'archiveSync.ts')
    const { checksum }: typeof Archive = await import(path + 'archive.ts')
    const open = storage.connections('https://clerk.example/user_A')
    const bytes = new TextEncoder().encode('queued device flight')
    const next = { bytes, digest: await checksum(bytes) }
    await storage.access(
      open,
      'sol',
      new AbortController().signal,
      { previous: storage.absent, mark: 0, next, revision: 1 },
      {
        key: baseKey('sol'),
        apply(store) {
          store.put(crypto.randomUUID(), baseKey('sol'))
          queueSave(store, next, { mode: 'sol', revision: 1, seed: 42, time: 100 })
        },
      },
    )
  })
  await button('Sync now').click()
  await button('Create cloud copy').click()
  await button('Cancel').click()
  expect(posted).toEqual([])
  await expect(page.locator('output')).toContainText('Cloud copy missing')
  await button('Create cloud copy').click()
  await button('Create cloud copy').click()
  await expect(page.locator('.flight-cloud header p')).toHaveText('Cloud save available')
  await expect(page.locator('output')).toContainText('Cloud copy confirmed')
  expect(posted).toEqual(['PUT *'])
})

test('a switched account cannot reuse a token arriving after sign-out', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const path = '/src/cloud/clerk.ts'
    const { playerSession, SessionChanged }: typeof Clerk = await import(path)
    const config = { origin: 'https://clerk.example', key: 'unused', selection: 'test-selection' }
    localStorage.setItem(config.selection, 'user_A')
    let release!: (token: string) => void
    let started!: () => void
    const waiting = new Promise<string>((resolve) => {
      release = resolve
    })
    const entered = new Promise<void>((resolve) => {
      started = resolve
    })
    Object.assign(window, {
      Clerk: {
        user: { id: 'user_A' },
        load: async () => {},
        session: {
          getToken() {
            started()
            return waiting
          },
        },
      },
    })
    const active = playerSession(config, 'user_A')
    const pending = active.token()
    await entered
    localStorage.setItem(config.selection, 'user_B')
    release('discard this token')
    const changed = await pending.then(
      () => false,
      (error) => error instanceof SessionChanged,
    )
    const rejected = await active.token().then(
      () => false,
      (error) => error instanceof SessionChanged,
    )
    return { changed, rejected }
  })
  expect(result).toEqual({ changed: true, rejected: true })
})
