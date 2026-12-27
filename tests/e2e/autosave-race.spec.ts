import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import type * as Recovery from '../../src/game/autosave'
import type { FlightRecord } from '../../src/core/contracts'

const data = readFileSync('tests/fixtures/archive/flight-v6.txt', 'utf8')

test.beforeEach(async ({ page }) => {
  await page.route('**/__autosave', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<main></main>' }),
  )
  await page.goto('http://127.0.0.1:5173/__autosave')
})

test('a checkpoint waiting for the first insert cannot replace a newer one from another tab', async ({
  page,
}) => {
  const result = await page.evaluate(async (text) => {
    const path = '/src/game/'
    const { recoverySlot }: typeof Recovery = await import(path + 'autosave.ts')
    const record: FlightRecord = JSON.parse(text).record
    const slot = recoverySlot()
    const other = recoverySlot()
    const signal = new AbortController().signal
    const now = Date.now
    const start = now()
    const write = (tab: typeof slot, time: number) => {
      Date.now = () => start + time
      return tab.write(record)
    }
    try {
      await Promise.all([slot.prepare(), other.prepare()])
      await slot.protectExisting(signal)
      const written = await Promise.all([write(slot, 100), write(slot, 200), write(other, 300)])
      await slot.clear('sandbox')
      const kept = (await other.read(signal))?.savedAt === start + 300
      await other.clear('sandbox')
      return { written, kept, clean: !(await other.read(signal)) }
    } finally {
      Date.now = now
      slot.dispose()
      other.dispose()
    }
  }, data)
  expect(result).toEqual({ written: [true, false, true], kept: true, clean: true })
})

test('a background refresh can only replace the interruption it follows', async ({ page }) => {
  const result = await page.evaluate(async (text) => {
    const path = '/src/game/'
    const { recoverySlot }: typeof Recovery = await import(path + 'autosave.ts')
    const record: FlightRecord = JSON.parse(text).record
    const first = recoverySlot()
    const other = recoverySlot()
    const signal = new AbortController().signal
    const now = Date.now
    try {
      await Promise.all([first.prepare(), other.prepare()])
      await first.protectExisting(signal)
      const a = crypto.randomUUID()
      const b = crypto.randomUUID()
      await first.write(record, 1, false, a)
      // A clock correction changes the date, but the commit still belongs to this tab.
      const earlier = now() - 60_000
      Date.now = () => earlier
      const own = await first.write(record, 2, false, b, a)
      const original = await other.read(signal)
      other.claim(original!.id, 'sandbox')
      await other.write(record, 3, false, crypto.randomUUID())
      const changed = await other.read(signal)
      const overwritten = await first.write(record, 4, false, crypto.randomUUID(), b)
      await first.clear('sandbox')
      return {
        own,
        refreshed: original?.pendingCommit === b,
        overwritten,
        kept: (await other.read(signal))?.id === changed?.id,
      }
    } finally {
      Date.now = now
      first.dispose()
      other.dispose()
    }
  }, data)
  expect(result).toEqual({ own: true, refreshed: true, overwritten: false, kept: true })
})

test('the next interruption respects a different tab after a successful autosave', async ({
  page,
}) => {
  const result = await page.evaluate(async (text) => {
    const path = '/src/game/'
    const { recoverySlot }: typeof Recovery = await import(path + 'autosave.ts')
    const record: FlightRecord = JSON.parse(text).record
    const slot = recoverySlot()
    const other = recoverySlot()
    const signal = new AbortController().signal
    try {
      await Promise.all([slot.prepare(), other.prepare()])
      await slot.protectExisting(signal)
      await slot.write(record, 0)
      await slot.clear('sandbox')
      await other.protectExisting(signal)
      await other.write(record, 1)
      const original = await other.read(signal)
      return {
        overwritten: await slot.write(record, 0),
        intact: !!original && (await other.read(signal))?.id === original.id,
        reserved: slot.reserved,
      }
    } finally {
      slot.dispose()
      other.dispose()
    }
  }, data)
  expect(result).toEqual({ overwritten: false, intact: true, reserved: 'existing' })
})

test('a new interruption while clearing a verified checkpoint keeps the newer flight and stays writable', async ({
  page,
}) => {
  const result = await page.evaluate(async (text) => {
    const path = '/src/game/'
    const { recoverySlot }: typeof Recovery = await import(path + 'autosave.ts')
    const record: FlightRecord = JSON.parse(text).record
    const slot = recoverySlot()
    const signal = new AbortController().signal
    try {
      await slot.prepare()
      await slot.protectExisting(signal)
      await slot.write(record, 1)
      const clearing = slot.clear('sandbox')
      const written = await slot.write(record, 2)
      await clearing
      const kept = (await slot.read(signal))?.baseRevision
      const next = await slot.write(record, 3)
      return { written, kept, next, mode: slot.reserved ?? null }
    } finally {
      slot.dispose()
    }
  }, data)
  expect(result).toEqual({ written: true, kept: 2, next: true, mode: null })
})

test('disposing with two edits queued keeps the last checkpoint even while the first insert finishes', async ({
  page,
}) => {
  const result = await page.evaluate(async (text) => {
    const path = '/src/game/'
    const { recoverySlot }: typeof Recovery = await import(path + 'autosave.ts')
    const record: FlightRecord = JSON.parse(text).record
    const slot = recoverySlot()
    const reader = recoverySlot()
    const signal = new AbortController().signal
    try {
      await slot.protectExisting(signal)
      await slot.prepare()
      const first = slot.write(record, 4)
      const last = slot.write(record, 5)
      slot.dispose()
      const written = await Promise.all([first, last])
      return { written, revision: (await reader.read(signal))?.baseRevision }
    } finally {
      reader.dispose()
    }
  }, data)
  expect(result).toEqual({ written: [true, true], revision: 5 })
})

test('a closing page can still write its first or next checkpoint', async ({ page }) => {
  for (const next of [false, true]) {
    const savedAt = await page.evaluate(
      async ({ text, next }) => {
        const path = '/src/game/'
        const { recoverySlot }: typeof Recovery = await import(path + 'autosave.ts')
        const record: FlightRecord = JSON.parse(text).record
        const slot = recoverySlot()
        const signal = new AbortController().signal
        await slot.prepare()
        const old = await slot.read(signal)
        if (old) {
          slot.claim(old.id, 'sandbox')
          await slot.clear('sandbox')
        }
        await slot.protectExisting(signal)
        if (next) await slot.write(record)
        const time = Date.now() + 1000
        // The game preserves unsaved progress in this event.
        window.addEventListener('beforeunload', () => {
          Date.now = () => time
          // A round trip to compare dates first might never finish.
          const { get } = IDBObjectStore.prototype
          IDBObjectStore.prototype.get = () => {
            throw Error('Read while closing')
          }
          void slot.write(record)
          IDBObjectStore.prototype.get = get
          slot.dispose()
        })
        return time
      },
      { text: data, next },
    )
    await page.reload()
    const saved = await page.evaluate(async () => {
      const path = '/src/game/'
      const { recoverySlot }: typeof Recovery = await import(path + 'autosave.ts')
      const slot = recoverySlot()
      try {
        return (await slot.read(new AbortController().signal))?.savedAt
      } finally {
        slot.dispose()
      }
    })
    expect(saved).toBe(savedAt)
  }
})
