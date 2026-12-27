import { readFileSync } from 'node:fs'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { digest } from '../../tools/cloud/storage'
import { autosaved } from './flightAutosave'
import { flightStorage } from './flightStorage'
import { lowDetail, open } from './lowDetail'
import { enter, testPilot } from './testPilot'
import { touchViewport } from './touch'

const ready = { timeout: 60_000 }

async function capture(page: Page, name: string) {
  const output = process.env.FLIGHT_MENU_CAPTURE
  if (!output) return
  const file = test.info().project.name + '-' + name + '.png'
  const backend = await page.locator('#space').getAttribute('data-backend')
  await page.screenshot({ path: output + '/' + file })
  console.log(file, backend, page.viewportSize())
}

test.describe('local recovery on a landscape phone', () => {
  test.use(touchViewport(844, 390))
  test('an empty slot can still have a previous save or a saved retry', async ({ page }) => {
    test.setTimeout(120_000)
    const file = (version: number) => {
      const data = readFileSync(`tests/fixtures/archive/flight-v${version}.txt`)
      return { text: data.toString(), digest: digest(data) }
    }
    await page.goto('/privacy.html')
    await page.evaluate(
      ({ earth, moon }) =>
        new Promise<void>((resolve, reject) => {
          const request = indexedDB.open('thegreatunknown-archive', 1)
          request.onupgradeneeded = () => request.result.createObjectStore('slots')
          request.onerror = () => reject(request.error)
          request.onsuccess = () => {
            const tx = request.result.transaction('slots', 'readwrite')
            const store = tx.objectStore('slots')
            const row = (file: typeof earth) => ({
              bytes: new TextEncoder().encode(file.text),
              digest: file.digest,
            })
            store.put(row(earth), ['before-transfer', 'sol'])
            store.put(row(moon), ['preserved', 'sandbox', moon.digest])
            store.put({ digest: moon.digest, savedAt: Date.now() }, ['saved-retry', 'sandbox'])
            tx.oncomplete = () => resolve()
            tx.onabort = () => reject(tx.error)
            request.result.close()
          }
        }),
      { earth: file(3), moon: file(5) },
    )
    await open(page, '/play?seed=1&body=earth')
    const tap = (name: string) => page.getByRole('button', { name, exact: true }).tap()
    await tap('Flights')
    await tap('New & saved flights')
    await expect(page.locator('[data-slot] .record')).toHaveText(
      Array(3).fill('No local save'),
      ready,
    )
    await expect(page.locator('[data-slot] .backup:visible')).toHaveCount(0)
    const review = page.locator('.transfer-review')
    await tap('Restore previous local save · Exploration · Earth')
    await expect(review).toContainText(/Previous local save · .*1 world surveyed/)
    await expect(review).not.toContainText('Replacing')
    await tap('Cancel')
    await tap('Restore saved retry · Sandbox')
    await expect(review).toContainText('Saved retry · Exploring Moon')
    await expect(review.getByRole('button', { name: 'Restore save' })).toBeEnabled()
    await expect(page.getByRole('button', { name: 'Cancel' })).toBeInViewport({ ratio: 1 })
    await capture(page, 'landscape-retry')
    await tap('Cancel')
    await expect(page.locator('[data-slot=sandbox] .restoreRetry')).toBeFocused()
    expect((await flightStorage(page, 'sol'))?.slot.digest).toBeUndefined()
    expect((await flightStorage(page, 'sandbox'))?.slot.digest).toBeUndefined()
  })
})

for (const signedIn of [false, true]) {
  test.describe(signedIn ? 'pilot on touch' : 'guest on keyboard', () => {
    test.use(signedIn ? touchViewport(390, 844) : { viewport: { width: 1440, height: 900 } })

    test('review, cancel and restore the previous local save from its own slot', async ({
      page,
    }) => {
      test.setTimeout(180_000)
      const pilot = signedIn ? await testPilot() : undefined
      const button = (name: string | RegExp) =>
        page.getByRole('button', { name, exact: typeof name === 'string' })
      const use = (control: Locator) => (signedIn ? control.tap() : control.press('Enter'))
      const choose = (name: string | RegExp) => use(button(name))
      const read = () => flightStorage(page, 'sol', signedIn)
      const menu = page.getByRole('dialog', { name: 'Flight menu' })
      const earth = menu.locator('[data-slot=sol]')
      const restore = earth.locator('.restorePrevious')
      const shot = (view: string) => capture(page, (signedIn ? 'pilot-' : 'guest-') + view)
      async function aimAndPause(target: string) {
        await choose('Select target')
        await choose(target)
        await choose('Flights')
        await choose('New & saved flights')
        return autosaved(page, 'sol', signedIn)
      }
      async function startOver() {
        await choose('New flight')
        const card = menu.locator('[data-mode=sol]')
        await expect(card).toContainText('Start over · Earth orbit')
        await use(card)
        await expect(button('Cancel')).toBeFocused()
        return page.getByRole('alertdialog')
      }
      try {
        await lowDetail(page)
        await enter(page, false, pilot)
        await choose(/^Scan/)
        await expect(button(/^Collect/)).toBeEnabled(ready)
        const original = await aimAndPause('Moon')
        expect(original).toMatchObject({ surveys: 1, target: 'moon' })
        await expect(earth).toHaveAttribute('aria-current', 'true')
        await expect(restore).toBeHidden()
        await expect(menu.locator('[data-slot=unknown] .record')).toHaveText('No local save')
        await expect(menu.locator('[data-slot=sandbox] .record')).toHaveText('No local save')
        await shot('slots')
        const first = await startOver()
        await expect(first).toContainText('1 world surveyed')
        await expect(first.locator('.risk')).toBeHidden()
        await choose('Start flight')
        await expect(menu).toHaveCount(0, ready)
        await expect(button('Select target')).toHaveAccessibleDescription('Earth', ready)
        const replacement = await aimAndPause('Mars')
        expect(replacement).toMatchObject({ surveys: 0, target: 'mars' })
        const before = await read()
        expect(before?.backup).toBe(original.digest)
        await expect(restore).toHaveText('Restore previous local save', ready)
        await expect(menu.locator('.restorePrevious:visible')).toHaveCount(1)
        expect(await menu.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
        const sizes = await menu.locator('[data-slot] button:visible').evaluateAll((controls) =>
          controls.map((el) => {
            const { width, height } = el.getBoundingClientRect()
            return Math.min(width, height)
          }),
        )
        expect(Math.min(...sizes)).toBeGreaterThanOrEqual(44)
        await shot('backup')
        const second = await startOver()
        await expect(second.locator('.risk')).toContainText('replaces your previous local save')
        await shot('warning')
        await choose('Cancel')
        await expect(menu.locator('[data-mode=sol]')).toBeFocused()
        await shot('start')
        await choose('Saved flights')
        await use(earth.locator('.listPreserved'))
        await expect(page.locator('.preserved')).toContainText('No preserved copies', ready)
        await shot('preserved')
        await choose('Close')
        await expect(earth.locator('.listPreserved')).toBeFocused()
        await use(restore)
        const review = page.locator('.transfer-review')
        await expect(review).toContainText('Restore Exploration · Earth?', ready)
        await expect(review).toContainText(/Previous local save · .*1 world surveyed/)
        await expect(review).toContainText(/Replacing · .*0 worlds surveyed/)
        await expect(button('Cancel')).toBeFocused()
        if (signedIn) await expect(review).toContainText('sync to your account')
        await shot('review')
        if (signedIn) await choose('Cancel')
        else await page.keyboard.press('Escape')
        await expect(restore).toBeFocused()
        expect(await read()).toEqual(before)

        await use(restore)
        await choose('Replace local save')
        await expect(menu.locator('.autosave')).toContainText(
          'restored. Choose Load to play it',
          ready,
        )
        await expect(menu.locator('.autosave')).toContainText('Autosave is paused')
        await expect(button('Load Exploration · Earth')).toBeFocused()
        await expect(earth.locator('.record')).toContainText('1 world surveyed', ready)
        await shot('restored')
        expect(await read()).toMatchObject({
          slot: { target: 'moon', surveys: 1 },
          backup: replacement.digest,
        })
        await choose('Load Exploration · Earth')
        await choose('Load flight')
        await expect(button('Select target')).toHaveAccessibleDescription('Moon', ready)
      } finally {
        await pilot?.close()
      }
    })
  })
}
