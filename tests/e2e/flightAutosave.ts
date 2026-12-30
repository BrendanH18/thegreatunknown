import { expect, type Page } from '@playwright/test'
import type { Mode } from '../../src/core/contracts'
import { flightStorage } from './flightStorage.ts'

const ready = { timeout: 60_000 }

// A journey can cross midnight. Check the date and minute of the actual
// device write in the browser’s time zone, even on a later visit.
export async function savedTime(page: Page, mode: Mode) {
  const slot = (await flightStorage(page, mode))?.slot
  expect(slot?.stamp?.digest).toBe(slot?.digest)
  expect(slot?.stamp?.savedAt).toBeGreaterThan(0)
  return page.evaluate((time) => {
    const date = new Date(time)
    const day =
      date.toDateString() === new Date().toDateString()
        ? 'today'
        : new Intl.DateTimeFormat('en-CA', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
          }).format(date)
    const clock = [date.getHours(), date.getMinutes()]
      .map((n) => String(n).padStart(2, '0'))
      .join(':')
    return `Saved ${day} at ${clock}`
  }, slot!.stamp!.savedAt)
}

// An imported cloud flight can have a different device revision. Always read
// the committed slot on the device where the pilot will continue playing.
export async function loadableSlot(page: Page, mode: Mode, signedIn = false) {
  const row = page.locator(`[data-slot="${mode}"]`)
  await expect(row.getByRole('button', { name: /^Load / })).toBeEnabled(ready)
  const storage = await flightStorage(page, mode, signedIn)
  expect(storage?.slot).toMatchObject({ version: 7, mode })
  const { slot } = storage!
  expect(slot.revision).toBeGreaterThan(0)
  expect(slot.digest).toMatch(/^[0-9a-f]{64}$/)
  expect(slot.stamp?.digest).toBe(slot.digest)
  expect(slot.stamp?.savedAt).toBeGreaterThan(0)
  expect(slot.pending).toBeUndefined()
  return slot
}

export async function autosaved(page: Page, mode: Mode, signedIn = false) {
  await expect(page.locator('.flight-menu .autosave')).toContainText(
    'Autosaved on this device',
    ready,
  )
  if (signedIn)
    await expect(page.locator('.player-entry span')).toHaveText('Cloud up to date', ready)
  return loadableSlot(page, mode, signedIn)
}
