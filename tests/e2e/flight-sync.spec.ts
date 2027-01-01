import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import type * as Recovery from '../../src/game/autosave'
import type * as Storage from '../../src/game/archiveStorage'
import type * as Originals from '../../src/game/archiveRecovery'
import type * as Ledger from '../../src/game/archiveSync'
import type * as Archive from '../../src/game/archive'
import type * as Clerk from '../../src/cloud/clerk'
import type * as Account from '../../src/cloud/account'
import type * as Player from '../../src/cloud/player'
import type * as Worlds from '../../src/flight/transferWorld'
import type * as Menu from '../../src/ui/flightCloud'
import type { FlightRecord, Mode } from '../../src/core/contracts'
import type { Row } from '../../src/game/archiveStorage'
import { flightStorage } from './flightStorage'

const cloudSave = () => ({
  id: 'aaaaaaab-1111-4111-8111-bbbbbbbbbbbb',
  digest: 'f'.repeat(64),
  size: 14,
  seed: 42,
  time: 100,
  savedAt: Date.now(),
})

// Runs in the page before it creates the player.
function signIn() {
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
}

test.beforeEach(async ({ page }) => {
  await page.route('**/__sync', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<main></main>' }),
  )
  await page.goto('http://127.0.0.1:5173/__sync')
})

test('only the inspected bytes can prove an interrupted commit, and exports stay portable', async ({
  page,
}) => {
  const data = readFileSync('tests/fixtures/archive/flight-v6.txt', 'utf8')
  const result = await page.evaluate(async (text) => {
    const source = (name: string) => import('/src/game/' + name + '.ts')
    const { connections, counter, stamp, transact }: typeof Storage = await source('archiveStorage')
    const { checksum, createPlayerArchive }: typeof Archive = await source('archive')
    const { live, transfer } = createPlayerArchive()
    const open = connections()
    const signal = new AbortController().signal
    const bytes = new TextEncoder().encode(text)
    const digest = await checksum(bytes)
    const id = crypto.randomUUID()
    const mode = 'sandbox'
    async function inspect(stamped: string) {
      await transact(open, mode, signal, { create: true, write: true }, (_, store) => {
        store.put({ bytes, digest }, mode)
        store.put(1, counter(mode))
        stamp(store, mode, stamped, Date.now(), id)
      })
      return live.inspect(mode, signal)
    }
    try {
      const exact = await inspect(digest)
      const portable = await (await live.exportCopy(mode, signal))?.text()
      const unrelated = await inspect('0'.repeat(64))
      return {
        matching: transfer.commitId(exact) === id,
        detached: transfer.commitId({ ...exact }),
        stale: transfer.commitId(unrelated),
        portable: portable === text,
      }
    } finally {
      live.dispose()
    }
  }, data)
  expect(result).toEqual({ matching: true, detached: undefined, stale: undefined, portable: true })
})

test('looking up a backup leaves all three flight slots readable on tab return', async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const path = '/src/game/archive.ts'
    const { createPlayerArchive }: typeof Archive = await import(path)
    const { live, transfer } = createPlayerArchive()
    const signal = new AbortController().signal
    try {
      // Returning to a visible menu can reinspect all modes in the same
      // turn as the previous menu's outstanding backup lookup.
      const [backup, ...slots] = await Promise.all([
        transfer.hasBackup('sol', signal),
        live.inspect('sol', signal),
        live.inspect('unknown', signal),
        live.inspect('sandbox', signal),
      ])
      return { backup, modes: slots.map((slot) => slot.mode) }
    } finally {
      live.dispose()
    }
  })
  expect(result).toEqual({ backup: false, modes: ['sol', 'unknown', 'sandbox'] })
})

test('a previous local save keeps its original date through preview, cancellation and restore', async ({
  page,
}) => {
  const date = await page.evaluate(() => new Date(2026, 11, 17, 8, 14).getTime())
  const later = date + 86_400_000
  const file = readFileSync('tests/fixtures/archive/flight-v3.txt', 'utf8')
  await page.clock.setFixedTime(date)
  const player = await page.evaluateHandle(async (text) => {
    const path = '/src/'
    const { createPlayer }: typeof Player = await import(path + 'cloud/player.ts')
    const { transferWorlds }: typeof Worlds = await import(path + 'flight/transferWorld.ts')
    const open = transferWorlds({
      async submit() {
        throw Error('Unexpected star request in Sol')
      },
      stats: () => ({}),
      dispose() {},
    })
    const player = createPlayer(open)
    const signal = new AbortController().signal
    const world = await open('sol', 1, signal)
    const { record }: { record: FlightRecord } = JSON.parse(text)
    const first = await player.archive.write(
      await player.archive.inspect('sol', signal),
      record,
      world.authority,
      signal,
    )
    return { player, signal, world, first, record }
  }, file)
  const before = (await flightStorage(page, 'sol'))!.slot
  expect(before.stamp?.savedAt).toBe(date)
  await page.clock.setFixedTime(later)
  await player.evaluate(async ({ player, world, record, first, signal }) => {
    const path = '/src/ui/flightCloud.ts'
    const { openFlightAccount }: typeof Menu = await import(path)
    Object.assign(record.voyage.snapshot, { targetId: 'moon' })
    await player.archive.write(first, record, world.authority, signal, { preservePrevious: true })
    world.dispose()
    openFlightAccount(document.body, player, 'sol', () => {}, signal)
  })
  const pending = (await flightStorage(page, 'sol'))!
  expect(pending.backup).toBe(before.digest)
  expect(pending.slot.stamp?.savedAt).toBe(later)
  const restore = page.getByRole('button', { name: 'Restore previous local save' })
  const review = page.locator('.transfer-review p')
  await restore.click()
  await expect(review).toHaveText(
    /Previous local save · .*Saved .*17.*2026 at 08:14\s+Replacing · .*Saved today at 08:14/,
  )
  if (process.env.TGU_CLOUD_EVIDENCE)
    await page.screenshot({
      path: process.env.TGU_CLOUD_EVIDENCE + '/' + test.info().project.name + '-local-backup.png',
    })
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  expect(await flightStorage(page, 'sol')).toEqual(pending)
  // Fail the metadata write after the outgoing flight has been put. Neither
  // half of the swap may commit, and a fresh offer must still work.
  const failure = await player.evaluate(async ({ player, signal }) => {
    const offer = await player.fromBackup('sol', signal)
    const put = IDBObjectStore.prototype.put
    try {
      IDBObjectStore.prototype.put = function (value, key) {
        if (Array.isArray(key) && key[0] === 'previous-approach')
          throw new DOMException('Storage full', 'QuotaExceededError')
        return put.call(this, value, key)
      }
      return await offer!.apply(signal).then(
        () => 'committed',
        (error: DOMException) => error.name,
      )
    } finally {
      IDBObjectStore.prototype.put = put
    }
  })
  expect(failure).toBe('QuotaExceededError')
  expect(await flightStorage(page, 'sol')).toEqual(pending)
  await restore.click()
  await expect(review).toHaveText(/Previous local save · .*Saved .*17.*2026 at 08:14/)
  await page.getByRole('button', { name: 'Replace local save' }).click()
  await expect(page.locator('.transfer-message')).toContainText('saved.')
  const restored = (await flightStorage(page, 'sol'))!
  expect(restored.backup).toBe(pending.slot.digest)
  expect(restored.slot).toMatchObject({
    stamp: { savedAt: date },
    surveys: before.surveys,
    target: before.target,
    revision: pending.slot.revision! + 1,
  })
  await restore.click()
  await expect(review).toHaveText(
    /Previous local save · .*Saved today at 08:14\s+Replacing · .*Saved .*17.*2026 at 08:14/,
  )
  await player.evaluate(({ player }) => player.dispose())
})

for (const kind of ['file', 'cloud', 'previous'] as const)
  test(`a ${kind} restore keeps each of three surveyed flights recoverable`, async ({ page }) => {
    const text = readFileSync('tests/fixtures/archive/flight-v3.txt', 'utf8')
    const result = await page.evaluate(
      async ({ text, kind }) => {
        const path = '/src/'
        const { createPlayerArchive, checksum }: typeof Archive = await import(
          path + 'game/archive.ts'
        )
        const { transferWorlds }: typeof Worlds = await import(path + 'flight/transferWorld.ts')
        const open = transferWorlds({
          async submit() {
            throw Error('Unexpected star request in Sol')
          },
          stats: () => ({}),
          dispose() {},
        })
        const mode = 'sol'
        const signal = new AbortController().signal
        const world = await open(mode, 1, signal)
        const profile = kind === 'cloud' ? { namespace: 'test/survey', changed() {} } : undefined
        const { live, transfer } = createPlayerArchive(profile)
        try {
          const record: FlightRecord = JSON.parse(text).record
          let active = await live.inspect(mode, signal)
          const source = async (targetId: string) => {
            const flight = structuredClone(record)
            Object.assign(flight.voyage.snapshot, { targetId })
            active = await live.write(active, flight, world.authority, signal, {
              preservePrevious: true,
            })
            return (await transfer.source(mode, signal)).bytes
          }
          const a = await source('moon')
          const b = await source('mars')
          const c = await source('sun')
          const first = await checksum(a)
          const middle = await checksum(b)
          const last = await checksum(c)
          const state = await transfer.log.state(mode, signal)
          const head = crypto.randomUUID()
          const original = await transfer.backup(mode, signal)
          if (!original || (await checksum(original.bytes)) !== middle)
            throw Error('Wrong middle backup')
          await transfer.replace(
            mode,
            state,
            kind === 'previous' ? original.bytes : a,
            open,
            signal,
            kind === 'cloud'
              ? { remote: { head, latest: true, digest: first } }
              : kind === 'previous'
                ? {}
                : undefined,
          )
          const restored = await transfer.source(mode, signal)
          const previous = await transfer.backup(mode, signal)
          const kept = await live.listPreserved(mode, null, signal)
          const exported = await live.exportPreserved(mode, middle, signal)
          return {
            current: JSON.parse(new TextDecoder().decode(restored.bytes)).record.voyage.snapshot
              .targetId,
            previous: !!previous && (await checksum(previous.bytes)) === last,
            first: kept.fingerprints.includes(first),
            middle: kept.fingerprints.includes(middle),
            exact: !!exported && (await exported.text()) === new TextDecoder().decode(b),
            receipt:
              (await transfer.log.state(mode, signal)).base === (kind === 'cloud' ? head : null),
          }
        } finally {
          world.dispose()
          live.dispose()
        }
      },
      { text, kind },
    )
    expect(result).toEqual({
      current: kind === 'previous' ? 'mars' : 'moon',
      previous: true,
      first: true,
      middle: kind !== 'previous',
      exact: kind !== 'previous',
      receipt: true,
    })
  })

test('a pilot can restore a retried approach and its earlier flight without changing the cloud cursor', async ({
  page,
}) => {
  const orbit: FlightRecord = JSON.parse(
    readFileSync('tests/fixtures/archive/flight-v3.txt', 'utf8'),
  ).record
  const descent: FlightRecord = JSON.parse(
    readFileSync('tests/fixtures/archive/lunar-approach.txt', 'utf8'),
  )
  const result = await page.evaluate(
    async ({ orbit, descent }) => {
      const path = '/src/'
      const { createPlayerArchive }: typeof Archive = await import(path + 'game/archive.ts')
      const { syncLog }: typeof Ledger = await import(path + 'game/archiveSync.ts')
      const { connections, ArchiveConflict }: typeof Storage = await import(
        path + 'game/archiveStorage.ts'
      )
      const { transferWorlds }: typeof Worlds = await import(path + 'flight/transferWorld.ts')
      const open = transferWorlds({
        async submit() {
          throw Error('Unexpected star request in Sol')
        },
        stats: () => ({}),
        dispose() {},
      })
      const signal = new AbortController().signal
      const mode = 'sol'
      const world = await open(mode, 1, signal)
      const { authority } = world
      const profile = { namespace: 'test-issuer/pilot', changed() {} }
      const log = syncLog(connections(profile.namespace))
      const first = createPlayerArchive(profile)
      const other = createPlayerArchive(profile)
      const guest = createPlayerArchive()
      try {
        const initial = await first.live.inspect(mode, signal)
        // A new flight can become hazardous before its first durable write.
        const start = await first.live.write(initial, descent, authority, signal, {
          approach: true,
          launch: orbit,
        })
        const queued = await log.state(mode, signal)
        const stale = await other.live.inspect(mode, signal)
        const current = await first.live.write(start, descent, authority, signal, {
          approach: true,
        })
        const rejected = await other.live.read(stale, authority, signal, true).then(
          () => false,
          (error) => error instanceof ArchiveConflict,
        )
        const original = (await log.state(mode, signal)).pending!
        const retry = { preservePrevious: true, retry: true }
        const attempt = await first.live.write(current, orbit, authority, signal, retry)
        await first.live.write(attempt, descent, authority, signal, { approach: true })
        const earned = (await log.state(mode, signal)).pending!
        const afterReload = await other.live.inspect(mode, signal)
        await other.live.write(afterReload, orbit, authority, signal, retry)
        const choice = await other.transfer.savedRetry(mode, signal)
        const retryFile = await other.live.exportPreserved(mode, choice!.digest, signal)
        const data = new Uint8Array(await retryFile!.arrayBuffer())
        const fresh = await log.state(mode, signal)
        // A mismatched restore must leave both the device and the upload untouched.
        const mismatch = await other.transfer
          .replace(mode, fresh, data, open, signal, { retryDigest: original.digest })
          .then(
            () => false,
            () => true,
          )
        const unchanged = await log.state(mode, signal)
        const resumed = await other.transfer.replace(mode, fresh, data, open, signal, {
          retryDigest: choice!.digest,
          savedAt: choice!.savedAt!,
        })
        const resumedEarlier = await other.live.read(resumed, authority, signal, true)
        const copies = await other.live.listPreserved(mode, null, signal)
        const newer = await other.transfer.savedRetry(mode, signal)
        const backup = (await other.transfer.backup(mode, signal))!
        const state = await log.state(mode, signal)
        const restored = await other.transfer.replace(
          mode,
          state,
          backup.bytes,
          open,
          signal,
          backup,
        )
        const latest = await other.live.read(restored, authority, signal)
        const before = await log.state(mode, signal)
        const earlier = await other.live.read(restored, authority, signal, true)
        const after = await log.state(mode, signal)
        const safe = await other.live.write(restored, earlier!, authority, signal)
        const clear = await other.live.inspect(mode, signal)
        // An explicit new flight ends the retry chain and keeps the newly
        // chosen flight as the previous save.
        const standalone = await other.live.write(safe, descent, authority, signal, {
          preservePrevious: true,
          approach: true,
        })
        const advanced = await other.live.write(standalone, descent, authority, signal, {
          approach: true,
        })
        const replaced = await other.transfer.backup(mode, signal)
        return {
          preview: queued.pending?.preview?.location,
          retry: {
            same: choice?.digest === earned.digest && choice?.savedAt === earned.savedAt,
            preview: choice?.preview,
            earlier: resumedEarlier?.voyage.snapshot.ship.frameId,
            upload: state.pending?.preview?.location,
            date: state.pending?.savedAt === earned.savedAt,
            mismatch: mismatch && unchanged.pending?.request === fresh.pending?.request,
            previous: JSON.parse(new TextDecoder().decode(backup.bytes)).header.revision,
            originalDate:
              backup.savedAt === original.savedAt && before.pending?.savedAt === original.savedAt,
            both: [earned.digest, fresh.pending!.digest].every((d) =>
              copies.fingerprints.includes(d),
            ),
            next: newer?.digest === fresh.pending?.digest,
            guest: await guest.transfer.savedRetry(mode, signal),
          },
          staleRejected: rejected,
          guest: (await guest.live.inspect(mode, signal)).revision,
          restored: latest?.voyage.snapshot.ship.frameId,
          earlier: earlier?.voyage.snapshot.ship.frameId,
          upgrade: earlier?.voyage.snapshot.journal.upgrades.jump,
          receipt:
            before.pending?.request === after.pending?.request &&
            after.revision === restored.revision,
          checkpoint: other.transfer.hasCheckpoint(clear),
          offered: [standalone, advanced].map(other.transfer.hasCheckpoint),
          backup: JSON.parse(new TextDecoder().decode(replaced!.bytes)).record.voyage.snapshot.ship
            .frameId,
        }
      } finally {
        world.dispose()
        first.live.dispose()
        other.live.dispose()
        guest.live.dispose()
      }
    },
    { orbit, descent },
  )
  expect(result).toEqual({
    preview: 'Moon approach',
    retry: {
      same: true,
      preview: { location: 'Moon approach', surveyed: 1 },
      earlier: 'earth',
      upload: 'Moon approach',
      date: true,
      mismatch: true,
      previous: 2,
      originalDate: true,
      both: true,
      next: true,
      guest: null,
    },
    staleRejected: true,
    guest: 0,
    restored: 'moon',
    earlier: 'earth',
    upgrade: 1,
    receipt: true,
    checkpoint: false,
    offered: [false, true],
    backup: 'earth',
  })
})

for (const pilot of [false, true]) {
  for (const order of ['original then saved retry', 'original only', 'swap twice']) {
    test(`${pilot ? 'pilot' : 'guest'} keeps both surveys through another crash and retry · ${order}`, async ({
      page,
    }) => {
      const original: FlightRecord = JSON.parse(
        readFileSync('tests/fixtures/archive/flight-v3.txt', 'utf8'),
      ).record
      const earned: FlightRecord = JSON.parse(
        readFileSync('tests/fixtures/archive/lunar-approach.txt', 'utf8'),
      )
      const result = await page.evaluate(
        async ({ pilot, order, original, earned }) => {
          const path = '/src/'
          const { createPlayerArchive }: typeof Archive = await import(path + 'game/archive.ts')
          const { transferWorlds }: typeof Worlds = await import(path + 'flight/transferWorld.ts')
          const open = transferWorlds({
            async submit() {
              throw Error('Unexpected star request in Sol')
            },
            stats: () => ({}),
            dispose() {},
          })
          const mode = 'sol'
          const signal = new AbortController().signal
          const world = await open(mode, 1, signal)
          const profile = pilot ? { namespace: 'restore/pilot', changed() {} } : undefined
          let archive = createPlayerArchive(profile)
          const fresh = structuredClone(original)
          Object.assign(fresh.voyage.snapshot.journal, {
            discoveries: [],
            sampled: [],
            data: 0,
            resources: 0,
            objective: 'Scan Earth',
            upgrades: { engine: 0, scanner: 0, shield: 0, jump: 0 },
          })
          Object.assign(fresh.voyage, { events: fresh.voyage.events.slice(0, 1) })
          const write = async (flight: FlightRecord, again = false) =>
            archive.live.write(
              await archive.live.inspect(mode, signal),
              flight,
              world.authority,
              signal,
              {
                ...(again && { preservePrevious: true, retry: true }),
                ...(flight === earned && { approach: true }),
              },
            )
          const restore = async (retry: boolean) => {
            const { live, transfer } = archive
            const state = await transfer.log.state(mode, signal)
            if (!retry) {
              const backup = await transfer.backup(mode, signal)
              if (!backup) throw Error('Missing backup')
              return transfer.replace(mode, state, backup.bytes, open, signal, backup)
            }
            const saved = await transfer.savedRetry(mode, signal)
            const file = saved && (await live.exportPreserved(mode, saved.digest, signal))
            if (!file) throw Error('Missing restore choice')
            return transfer.replace(
              mode,
              state,
              new Uint8Array(await file.arrayBuffer()),
              open,
              signal,
              { ...saved, retryDigest: saved.digest },
            )
          }
          try {
            await write(original)
            await write(fresh, true)
            await write(earned)
            if (order === 'original then saved retry') await write(fresh, true)
            await restore(false)
            if (order !== 'original only') await restore(order !== 'swap twice')
            archive.live.dispose()
            archive = createPlayerArchive(profile)
            await write(fresh, true)
            const { live, transfer } = archive
            const state = await transfer.log.state(mode, signal)
            const originalFile = await transfer.backup(mode, signal)
            const saved = await transfer.savedRetry(mode, signal)
            const resumed = await restore(true)
            const current = await live.read(resumed, world.authority, signal)
            const earlier = await live.read(resumed, world.authority, signal, true)
            const stillThere = await transfer.backup(mode, signal)
            const decode = new TextDecoder()
            const originalText = decode.decode(originalFile!.bytes)
            return {
              originalDrive: JSON.parse(originalText).record.voyage.snapshot.journal.upgrades.jump,
              sameOriginal: originalText === decode.decode(stillThere!.bytes),
              saved: saved?.preview,
              current: current?.voyage.snapshot.ship.frameId,
              earlier: earlier?.voyage.snapshot.ship.frameId,
              queuedSurveys: state.pending?.preview?.surveyed,
            }
          } finally {
            world.dispose()
            archive.live.dispose()
          }
        },
        { pilot, order, original, earned },
      )
      expect(result).toEqual({
        originalDrive: 1,
        sameOriginal: true,
        saved: { location: 'Moon approach', surveyed: 1 },
        current: 'moon',
        earlier: 'earth',
        queuedSurveys: pilot ? 0 : undefined,
      })
    })
  }
}

test('an oversized damaged backup blocks replacement without losing the last saved flight', async ({
  page,
}) => {
  const text = readFileSync('tests/fixtures/archive/flight-v3.txt', 'utf8')
  const session = await page.evaluateHandle(async (text) => {
    const path = '/src/'
    const { createPlayer }: typeof Player = await import(path + 'cloud/player.ts')
    const { openFlightAccount }: typeof Menu = await import(path + 'ui/flightCloud.ts')
    const { transferWorlds }: typeof Worlds = await import(path + 'flight/transferWorld.ts')
    const { connections, transact, isRow }: typeof Storage = await import(
      path + 'game/archiveStorage.ts'
    )
    const { reviewLimit }: typeof Originals = await import(path + 'game/archiveRecovery.ts')
    const { backupKey }: typeof Ledger = await import(path + 'game/archiveSync.ts')
    const { checksum }: typeof Archive = await import(path + 'game/archive.ts')
    const player = createPlayer(
      transferWorlds({
        async submit() {
          throw Error('Unexpected star request in Sol')
        },
        stats: () => ({}),
        dispose() {},
      }),
    )
    const signal = new AbortController().signal
    const offer = await player.fromFile(new Blob([text]), signal)
    await offer.apply(signal)
    const db = connections()
    const key = backupKey('sol')
    const bytes = new Uint8Array(reviewLimit + 1)
    bytes[reviewLimit] = 255
    const digest = '0'.repeat(64)
    const expected = await checksum(bytes)
    await transact(db, key, signal, { write: true }, (_, store) =>
      store.add({ bytes, digest }, key),
    )
    const saved = () => player.archive.exportCopy('sol', signal).then((file) => file!.text())
    const before = await saved()
    openFlightAccount(document.body, player, 'sol', () => {}, signal)
    return async () => {
      const backup = await transact(db, key, signal, {}, (value) => value)
      const result = {
        backup:
          isRow(backup) && backup.digest === digest && (await checksum(backup.bytes)) === expected,
        exported: (await saved()) === before,
      }
      player.dispose()
      return result
    }
  }, text)
  const before = await flightStorage(page, 'sol')
  const incoming = JSON.parse(text)
  incoming.record.voyage.snapshot.targetId = 'mars'
  await page.locator('input[type=file]').setInputFiles({
    name: 'different.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(incoming)),
  })
  await page.getByRole('button', { name: 'Replace local save' }).click()
  const message = page.locator('.transfer-message')
  await expect(message).not.toHaveText('Checking saves…')
  expect(await flightStorage(page, 'sol')).toEqual(before)
  expect(await session.evaluate((check) => check())).toEqual({ backup: true, exported: true })
  await expect(message).toContainText('previous local save')
  await expect(message).toContainText('Export')
  if (process.env.TGU_CLOUD_EVIDENCE)
    await page.screenshot({
      path: process.env.TGU_CLOUD_EVIDENCE + '/' + test.info().project.name + '-blocked-import.png',
    })
})

for (const cloud of [false, true])
  test(`a damaged older backup stays recoverable through a ${cloud ? 'cloud restore' : 'retry'}`, async ({
    page,
  }) => {
    const original: FlightRecord = JSON.parse(
      readFileSync('tests/fixtures/archive/flight-v3.txt', 'utf8'),
    ).record
    const result = await page.evaluate(
      async ({ original, cloud }) => {
        const root = '/src/'
        const { createPlayerArchive, checksum }: typeof Archive = await import(
          root + 'game/archive.ts'
        )
        const { connections, transact, ArchiveConflict, isRow }: typeof Storage = await import(
          root + 'game/archiveStorage.ts'
        )
        const { encodeOriginal, preserved }: typeof Originals = await import(
          root + 'game/archiveRecovery.ts'
        )
        const { backupKey }: typeof Ledger = await import(root + 'game/archiveSync.ts')
        const { transferWorlds }: typeof Worlds = await import(root + 'flight/transferWorld.ts')
        const open = transferWorlds({
          async submit() {
            throw Error('Unexpected star request in Sol')
          },
          stats: () => ({}),
          dispose() {},
        })
        const mode = 'sol'
        const signal = new AbortController().signal
        const world = await open(mode, 1, signal)
        const profile = { namespace: 'test/damaged-backup', changed() {} }
        const db = connections(profile.namespace)
        const { live, transfer } = createPlayerArchive(profile)
        try {
          const start = await live.write(
            await live.inspect(mode, signal),
            original,
            world.authority,
            signal,
          )
          const before = await (await live.exportCopy(mode, signal))!.text()
          const receipt = (await transfer.log.state(mode, signal)).pending!.request
          const damage = { bytes: Uint8Array.of(1, 2, 255, 0), digest: '1'.repeat(64) }
          const fingerprint = await checksum(encodeOriginal(damage))
          const key = preserved(mode, fingerprint)
          await transact(db, mode, signal, { write: true }, (_, store) => {
            store.put(damage, backupKey(mode))
            store.add('unrelated file', key)
          })
          const dismissed = await transfer.backup(mode, signal).then(
            () => false,
            () => true,
          )
          const bytes = new TextEncoder().encode(before)
          const remote = { head: crypto.randomUUID(), latest: true, digest: await checksum(bytes) }
          const local = await transfer.log.state(mode, signal)
          // A duplicate file must leave the upload and damaged backup alone
          // even when a real replacement would conflict at its preservation key.
          const duplicate = await transfer.replace(mode, local, bytes, open, signal)
          const afterFile = await transfer.log.state(mode, signal)
          const retry = () =>
            cloud
              ? transfer.replace(mode, local, bytes, open, signal, { remote })
              : live.write(start, original, world.authority, signal, {
                  preservePrevious: true,
                  retry: true,
                })
          const conflict = await retry().then(
            () => false,
            (error) => error instanceof ArchiveConflict,
          )
          const untouched = await transact(
            db,
            key,
            signal,
            { write: true, copy: backupKey(mode) },
            (value, store, _, backup) => {
              store.delete(key)
              return value === 'unrelated file' && isRow(backup) && backup.digest === damage.digest
            },
          )
          const unchanged = (await transfer.log.state(mode, signal)).pending?.request === receipt
          const next = await retry()
          const file = await transfer.backup(mode, signal)
          const { fingerprints } = await live.listPreserved(mode, null, signal)
          const copy = await live.exportPreserved(mode, fingerprint, signal)
          const raw = new Uint8Array(await copy!.arrayBuffer())
          const state = await transfer.log.state(mode, signal)
          return {
            duplicate:
              duplicate.revision === start.revision && afterFile.pending?.request === receipt,
            dismissed,
            conflict,
            untouched,
            unchanged,
            intact: new TextDecoder().decode(file!.bytes) === before,
            revision: next.revision,
            pending: state.pending?.revision,
            receipt: state.base === (cloud ? remote.head : null),
            count: fingerprints.length,
            exact: (await checksum(raw)) === fingerprint,
            payload: Array.from(raw.slice(-damage.bytes.length)),
            retry: await transfer.savedRetry(mode, signal),
          }
        } finally {
          live.dispose()
          world.dispose()
        }
      },
      { original, cloud },
    )
    expect(result).toEqual({
      duplicate: true,
      dismissed: true,
      conflict: true,
      untouched: true,
      unchanged: true,
      intact: true,
      revision: 2,
      pending: cloud ? undefined : 2,
      receipt: true,
      count: 1,
      exact: true,
      payload: [1, 2, 255, 0],
      retry: null,
    })
  })

test('a damaged slot repaired during descent keeps the launch and an accurate flight label', async ({
  page,
}) => {
  const orbit: FlightRecord = JSON.parse(
    readFileSync('tests/fixtures/archive/flight-v3.txt', 'utf8'),
  ).record
  const descent: FlightRecord = JSON.parse(
    readFileSync('tests/fixtures/archive/lunar-approach.txt', 'utf8'),
  )
  const result = await page.evaluate(
    async ({ orbit, descent }) => {
      const path = '/src/'
      const { createPlayerArchive, transferDetails }: typeof Archive = await import(
        path + 'game/archive.ts'
      )
      const { connections, transact }: typeof Storage = await import(
        path + 'game/archiveStorage.ts'
      )
      const { transferWorlds }: typeof Worlds = await import(path + 'flight/transferWorld.ts')
      const open = transferWorlds({
        async submit() {
          throw Error('Unexpected star request in Sol')
        },
        stats: () => ({}),
        dispose() {},
      })
      const signal = new AbortController().signal
      const mode = 'sol'
      const world = await open(mode, 1, signal)
      const { live, transfer } = createPlayerArchive()
      try {
        await transact(connections(), mode, signal, { create: true, write: true }, (_, store) => {
          store.put({ broken: true }, mode)
        })
        const problem = await live.assessSlot(mode, open, signal)
        if (problem.kind !== 'damaged') throw new Error('Expected a damaged save')
        const review = await live.reviewSlot(problem, open, signal)
        if (review.kind !== 'ready') throw new Error('Expected a recovery review')
        const saved = await review.ticket.replace(descent, world.authority, signal, {
          approach: true,
          launch: orbit,
        })
        const file = await live.exportCopy(mode, signal)
        const incoming = transferDetails(new Uint8Array(await file!.arrayBuffer()))
        const inspected = await live.inspect(mode, signal)
        const earlier = transfer.hasCheckpoint(inspected)
          ? await live.read(inspected, world.authority, signal, true)
          : undefined
        return {
          saved: transfer.details(saved).preview?.location,
          after: transfer.details(inspected).preview?.location,
          earlier: earlier?.voyage.snapshot.ship.frameId,
          incoming: incoming.preview?.location,
          preserved: (await live.listPreserved(mode, null, signal)).fingerprints,
        }
      } finally {
        world.dispose()
        live.dispose()
      }
    },
    { orbit, descent },
  )
  expect(result).toEqual({
    saved: 'Moon approach',
    after: 'Moon approach',
    earlier: 'earth',
    incoming: 'In flight near Moon',
    preserved: [expect.any(String)],
  })
})

test('a stale tab cannot clear a newer checkpoint or share it with another pilot', async ({
  page,
}) => {
  const data = readFileSync('tests/fixtures/archive/flight-v6.txt', 'utf8')
  const result = await page.evaluate(async (text) => {
    const source = (name: string) => import('/src/game/' + name + '.ts')
    const { recoverySlot }: typeof Recovery = await source('autosave')
    const { connections }: typeof Storage = await source('archiveStorage')
    const { syncLog }: typeof Ledger = await source('archiveSync')
    const record: FlightRecord = JSON.parse(text).record
    const namespace = 'test-issuer/user_A'
    const first = recoverySlot(namespace)
    const second = recoverySlot(namespace)
    const other = recoverySlot('test-issuer/user_B')
    const guest = recoverySlot()
    const signal = new AbortController().signal
    try {
      await first.write(record)
      const a = await second.read(signal)
      if (!a) throw Error('No recovery copy')
      await second.protectExisting(signal)
      await second.write(record)
      const protectedCopy = second.reserved && (await first.read(signal))?.id === a.id
      await second.clear('sol')
      const released = !second.reserved && (await first.read(signal))?.id === a.id
      second.claim(a.id, 'sandbox')
      await first.write(record)
      const b = await first.read(signal)
      await second.clear('sandbox')
      await first.clear('sol')
      const after = await first.read(signal)
      const state = await syncLog(connections(namespace)).state('sandbox', signal)
      const isolated = !(await other.read(signal)) && !(await guest.read(signal))
      await first.clear('sandbox')
      return {
        protectedCopy,
        released,
        replaced: b?.id !== a.id,
        retained: after?.id === b?.id,
        clean: !(await first.read(signal)),
        isolated,
        state,
      }
    } finally {
      for (const slot of [first, second, other, guest]) slot.dispose()
    }
  }, data)
  expect(result).toEqual({
    protectedCopy: true,
    released: true,
    replaced: true,
    retained: true,
    clean: true,
    isolated: true,
    state: { revision: 0, base: null, pending: null },
  })
})

test('a retry cannot replace its own previous checkpoint without recovery', async ({ page }) => {
  const data = readFileSync('tests/fixtures/archive/flight-v6.txt', 'utf8')
  const result = await page.evaluate(async (text) => {
    const path = '/src/game/'
    const { recoverySlot }: typeof Recovery = await import(path + 'autosave.ts')
    const record: FlightRecord = JSON.parse(text).record
    const slot = recoverySlot()
    const signal = new AbortController().signal
    try {
      await slot.write(record)
      const original = (await slot.read(signal))!
      await slot.protectExisting(signal)
      const replaced = await slot.write(record)
      await slot.clear('sandbox')
      const kept = (await slot.read(signal))?.id === original.id
      await slot.protectExisting(signal)
      slot.claim(original.id, 'sandbox')
      return { replaced, kept, resumed: await slot.write(record) }
    } finally {
      slot.dispose()
    }
  }, data)
  expect(result).toEqual({ replaced: false, kept: true, resumed: true })
})

test('an immediate retry protects an opening write and rechecks a copy retired in another tab', async ({
  page,
}) => {
  const data = readFileSync('tests/fixtures/archive/flight-v6.txt', 'utf8')
  const result = await page.evaluate(async (text) => {
    const path = '/src/game/'
    const { recoverySlot }: typeof Recovery = await import(path + 'autosave.ts')
    const record: FlightRecord = JSON.parse(text).record
    const slot = recoverySlot()
    const other = recoverySlot()
    const signal = new AbortController().signal
    try {
      const pending = slot.write(record)
      await slot.protectExisting(signal)
      const protectedCopy = slot.reserved
      const original = (await other.read(signal))!
      other.claim(original.id, 'sandbox')
      await other.clear('sandbox')
      await slot.protectExisting(signal)
      const resumed = await Promise.all([slot.write(record), slot.write(record)])
      await slot.clear('sandbox')
      await slot.protectExisting(signal)
      await other.write(record)
      const latest = (await other.read(signal))!
      const replaced = await slot.write(record)
      return {
        committed: await pending,
        protectedCopy,
        resumed,
        replaced,
        kept: slot.reserved === 'existing' && (await slot.read(signal))?.id === latest.id,
      }
    } finally {
      slot.dispose()
      other.dispose()
    }
  }, data)
  expect(result).toEqual({
    committed: true,
    protectedCopy: 'existing',
    resumed: [true, true],
    replaced: false,
    kept: true,
  })
})

test('verified autosaves retire the last committed checkpoint after a failed or unfinished replacement', async ({
  page,
}) => {
  const data = readFileSync('tests/fixtures/archive/flight-v6.txt', 'utf8')
  const result = await page.evaluate(async (text) => {
    const path = '/src/game/'
    const { recoverySlot }: typeof Recovery = await import(path + 'autosave.ts')
    const record: FlightRecord = JSON.parse(text).record
    const slot = recoverySlot()
    const read = () => slot.read(new AbortController().signal)
    try {
      await slot.write(record)
      const original = await read()
      const commit = IDBTransaction.prototype.commit
      let aborted = false
      try {
        IDBTransaction.prototype.commit = IDBTransaction.prototype.abort
        await slot.write(record)
      } catch {
        aborted = true
      } finally {
        IDBTransaction.prototype.commit = commit
      }
      const intact = !!original && (await read())?.id === original.id
      await slot.clear('sandbox')
      const retired = !(await read())
      await Promise.all([slot.write(record), slot.clear('sandbox')])
      return { aborted, intact, retired, clean: !(await read()) }
    } finally {
      slot.dispose()
    }
  }, data)
  expect(result).toEqual({ aborted: true, intact: true, retired: true, clean: true })
})

test('a cold recovery write cannot replace a newer checkpoint from another tab', async ({
  page,
}) => {
  const data = readFileSync('tests/fixtures/archive/flight-v6.txt', 'utf8')
  const result = await page.evaluate(async (text) => {
    const path = '/src/game/'
    const { recoverySlot }: typeof Recovery = await import(path + 'autosave.ts')
    const record: FlightRecord = JSON.parse(text).record
    const cold = recoverySlot()
    const warm = recoverySlot()
    const read = () => warm.read(new AbortController().signal)
    const now = Date.now
    const later = now()
    try {
      await warm.prepare()
      Date.now = () => later - 1000
      const pending = cold.write(record)
      Date.now = () => later
      await Promise.all([pending, warm.write(record)])
      await cold.clear('sandbox')
      const retained = (await read())?.savedAt === later
      await warm.clear('sandbox')
      const clean = !(await read())
      // Graphics loss captures and tears down in the same event.
      const interrupted = recoverySlot()
      const last = interrupted.write(record)
      interrupted.dispose()
      await last
      return { retained, clean, recovered: !!(await read()) }
    } finally {
      Date.now = now
      cold.dispose()
      warm.dispose()
    }
  }, data)
  expect(result).toEqual({ retained: true, clean: true, recovered: true })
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
    await log.sending(mode, first, signal)
    const second = await write(2)
    // Neither PUT has a receipt yet. Retrying the second must not erase
    // the first request ID if the first upload wins at the server.
    await log.sending(mode, second, signal)
    await log.sending(mode, second, signal)
    const earlier = await syncLog(connections(namespace)).sent(
      mode,
      second,
      first.pending!.digest,
      signal,
    )
    const remembered = earlier?.pending?.request === first.pending!.request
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
      remembered,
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
    remembered: true,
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
  const acknowledged = await page.evaluate(async () => {
    const path = '/src/game/'
    const { connections }: typeof Storage = await import(path + 'archiveStorage.ts')
    const { syncLog }: typeof Ledger = await import(path + 'archiveSync.ts')
    const log = syncLog(connections('test-issuer/user_A'))
    const signal = new AbortController().signal
    const before = await log.state('sol', signal)
    const id = crypto.randomUUID()
    await log.retryAgainst('sol', before, id, signal)
    const observed = await log.state('sol', signal)
    const { request, ...upload } = before.pending!
    const next = crypto.randomUUID()
    const first = await log.acknowledge('sol', observed, next, signal)
    const repeated = await log.acknowledge('sol', observed, next, signal)
    return {
      pending: before.pending!.revision,
      parent: observed.base === id,
      rotated: observed.pending!.request !== request,
      retained: Object.entries(upload).every(
        ([key, value]) => Reflect.get(observed.pending!, key) === value,
      ),
      duplicate: !first.pending && !repeated.pending && repeated.base === next,
    }
  })
  expect(acknowledged).toEqual({
    pending: 2,
    parent: true,
    rotated: true,
    retained: true,
    duplicate: true,
  })
})

test('a new pilot finds a Sandbox save and reviews a missing cloud copy before creating it', async ({
  page,
}) => {
  const posted: string[] = []
  const save = cloudSave()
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
  await page.evaluate(signIn)
  await page.evaluate(async () => {
    const path = '/src/'
    const { createPlayer }: typeof Player = await import(path + 'cloud/player.ts')
    const { attachTransfers }: typeof Menu = await import(path + 'ui/flightCloud.ts')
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
  const picker = page.getByLabel('Save slot')
  await expect(page.locator('.player-entry span')).toHaveText('Cloud save available')
  await button('Account & saves').click()
  await expect(picker).toHaveValue('sandbox')
  await expect(button('Restore from cloud')).toBeVisible()
  await picker.selectOption('sol')
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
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
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await button('Create cloud copy').click()
  await button('Cancel').click()
  expect(posted).toEqual([])
  await expect(page.locator('.flight-cloud header p')).toContainText('Cloud copy missing')
  await button('Create cloud copy').click()
  await button('Create cloud copy').click()
  await expect(page.locator('.flight-cloud header p')).toHaveText('Cloud save available')
  await expect(page.locator('.flight-cloud')).not.toContainText('Upload pending')
  expect(posted).toEqual(['PUT *'])
})

test('an issuer outage retries and an unchanged restore survives a history refresh', async ({
  page,
}) => {
  const save = cloudSave()
  let requests = 0
  await page.route('**/api/saves', (route) =>
    ++requests === 1
      ? route.fulfill({ status: 503 })
      : route.fulfill({ json: { sol: [save], unknown: [], sandbox: [] } }),
  )
  await page.clock.install({ time: new Date('2026-12-20T12:00:00Z') })
  await page.clock.pauseAt(new Date('2026-12-20T12:01:00Z'))
  await page.evaluate(signIn)
  const player = await page.evaluateHandle(async () => {
    const path = '/src/cloud/player.ts'
    const { createPlayer }: typeof Player = await import(path)
    return createPlayer(async () => {
      throw new Error('No world should open')
    })
  })
  try {
    const status = () => player.evaluate((pilot) => pilot.status())
    await expect.poll(status).toBe('offline')
    expect(requests).toBe(1)
    await page.clock.fastForward(5000)
    await expect.poll(status).toBe('available')
    expect(requests).toBe(2)
    const result = await player.evaluate(async (pilot) => {
      const path = '/src/game/archiveStorage.ts'
      const { ArchiveConflict }: typeof Storage = await import(path)
      const state = await pilot.state('sol', new AbortController().signal)
      const choice = pilot.history('sol')[0]!
      await pilot.refresh()
      const latest = pilot.history('sol')[0]!
      const offer = pilot.fromCloud('sol', state, choice)
      const refused = (other: typeof choice) => {
        try {
          pilot.fromCloud('sol', state, other)
          return false
        } catch (error) {
          return error instanceof ArchiveConflict
        }
      }
      return {
        refreshed: latest !== choice,
        current: offer.source === latest,
        changed: refused({ ...choice, digest: '0'.repeat(64) }),
        removed: refused({ ...choice, id: crypto.randomUUID() }),
      }
    })
    expect(result).toEqual({ refreshed: true, current: true, changed: true, removed: true })
  } finally {
    await player.evaluate((pilot) => pilot.dispose())
    await player.dispose()
  }
})

test('profile sign-out checks the active user and clears an older device selection', async ({
  page,
}) => {
  const selection = 'tgu-player.https://clerk.example'
  const session = await page.evaluateHandle(async (selection) => {
    const path = '/src/cloud/account.ts'
    const { showAccount }: typeof Account = await import(path)
    const key = document.createElement('meta')
    key.name = 'flight-account'
    key.content = 'pk_test_' + btoa('clerk.example$')
    document.head.append(key)
    localStorage.setItem(selection, 'user_A')
    const clerk = {
      user: { id: 'user_A' },
      load: async () => {},
      session: { id: 'sess_A' },
      fail: true,
      async signOut() {
        sessionStorage.setItem('signedOut', clerk.user.id)
        if (clerk.fail) throw new Error('Unavailable')
      },
    }
    Object.assign(window, { Clerk: clerk, __internal_ClerkUICtor: class {} })
    await showAccount()
    return clerk
  }, selection)
  const leave = page.getByRole('button', { name: 'Sign out', exact: true })
  const status = page.getByRole('status')
  await leave.click()
  await expect(status).toContainText('Could not finish')
  expect(await page.evaluate((key) => localStorage.getItem(key), selection)).toBe('user_A')
  await session.evaluate((clerk) => {
    clerk.fail = false
    clerk.user = { id: 'user_B' }
    sessionStorage.removeItem('signedOut')
  })
  await leave.click()
  await expect(status).toContainText('Your sign-in changed')
  expect(await page.evaluate(() => sessionStorage.getItem('signedOut'))).toBeNull()
  // Reopen the profile with B signed in while the game still remembers A.
  await page.evaluate(async () => {
    const path = '/src/cloud/account.ts'
    const { showAccount }: typeof Account = await import(path)
    await showAccount()
  })
  await leave.click()
  await expect(page).toHaveURL('http://127.0.0.1:5173/')
  expect(
    await page.evaluate(
      (key) => [sessionStorage.getItem('signedOut'), localStorage.getItem(key)],
      selection,
    ),
  ).toEqual(['user_B', null])
})

test('a switched account cannot reuse a token arriving after sign-out', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const path = '/src/cloud/clerk.ts'
    const { playerSession, SessionChanged }: typeof Clerk = await import(path)
    const config = { origin: 'https://clerk.example', key: 'unused', selection: 'test-selection' }
    localStorage.setItem(config.selection, 'user_A')
    const clerk = { load: async () => {}, user: {}, session: {} as object | null }
    Object.assign(window, { Clerk: clerk })
    const active = playerSession(config, 'user_A')
    const outcome = (token: Promise<string>) =>
      token.catch((error) => (error instanceof SessionChanged ? 'changed' : 'failed'))
    // Make the change while Clerk still holds the token request.
    async function late(change: () => void) {
      let release!: (token: string) => void
      let started!: () => void
      const waiting = new Promise<string>((resolve) => {
        release = resolve
      })
      const entered = new Promise<void>((resolve) => {
        started = resolve
      })
      clerk.user = { id: 'user_A' }
      clerk.session = {
        id: 'sess_A',
        getToken() {
          started()
          return waiting
        },
      }
      const pending = outcome(active.token())
      await entered
      change()
      release('token')
      return pending
    }
    return {
      unchanged: await late(() => {}),
      signedOut: await late(() => (clerk.session = null)),
      session: await late(() => (clerk.session = { ...clerk.session, id: 'sess_B' })),
      user: await late(() => (clerk.user = { id: 'user_B' })),
      pilot: await late(() => localStorage.setItem(config.selection, 'user_B')),
      next: await outcome(active.token()),
    }
  })
  expect(result).toEqual({
    unchanged: 'token',
    signedOut: 'changed',
    session: 'changed',
    user: 'changed',
    pilot: 'changed',
    next: 'changed',
  })
})
