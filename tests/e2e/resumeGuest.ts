import { expect, type Page } from '@playwright/test'
import type { FlightRecord } from '../../src/core/contracts'
import { flightStorage } from './flightStorage'

/** Load an earned checkpoint via the same recovery path used after a tab closes. */
export async function resume(page: Page, record: FlightRecord) {
  await page.goto('/about.html')
  const { mode } = record.voyage.snapshot.journal
  const baseRevision = (await flightStorage(page, mode))?.slot.revision ?? 0
  await page.evaluate(
    ({ record, baseRevision }) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('thegreatunknown-archive', 1)
        open.onupgradeneeded = () => open.result.createObjectStore('slots')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const tx = open.result.transaction('slots', 'readwrite')
          tx.objectStore('slots').put(
            { id: crypto.randomUUID(), savedAt: Date.now(), record, baseRevision },
            ['autosave', 1],
          )
          tx.onabort = () => reject(tx.error)
          tx.oncomplete = () => resolve()
          open.result.close()
        }
      }),
    { record, baseRevision },
  )
  await page.goto('/play')
  const ready = { timeout: 60_000 }
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', ready)
  await expect
    .poll(async () => (await flightStorage(page, mode))?.slot.revision, ready)
    .toBeGreaterThan(baseRevision)
  await expect.poll(async () => (await flightStorage(page, mode))?.auto, ready).toBeNull()
}
