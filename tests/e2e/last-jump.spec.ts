import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import type { FlightRecord } from '../../src/core/contracts'
import { advance, installClock } from '../lunar/clock'
import { reachable, readableAction } from '../m6-onboarding/view'
import { flightStorage } from './flightStorage'
import { lowDetail } from './lowDetail'
import { resume } from './resumeGuest'

test.use({ hasTouch: true, viewport: { width: 1280, height: 800 } })

test('spending the last jump fare away from Sol needs an informed choice', async ({ page }) => {
  test.setTimeout(180_000)
  const ready = { timeout: 60_000 }
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const atlas = page.getByRole('dialog', { name: 'Galaxy atlas', exact: true })
  const warning = atlas.locator('#jump-warning')
  const review = button('Review jump')
  const risk = page.locator('#jump-risk')
  const proceed = button('Jump anyway')
  const cancel = button('Cancel')
  const summary = /You could be stranded.*138 kg left.*362 kg short.*No station/s
  const slot = async () => (await flightStorage(page, 'sol'))?.slot
  const capture = async (name: string) => {
    if (process.env.TGU_ATLAS_PROOF)
      await page.screenshot({
        path: 'artifacts/ops/atlas-route/' + test.info().project.name + '-' + name + '.png',
      })
  }
  const select = async (id: string) => {
    await expect(atlas).toBeVisible(ready)
    if (await atlas.locator('.browse').isVisible()) await button('Filter list').tap()
    await expect(atlas.getByRole('searchbox')).toBeEnabled(ready)
    await atlas.getByRole('searchbox').fill(id)
    await atlas.locator('.results button[data-id="' + id + '"]').tap()
  }

  // The Earth archive already has a basic drive. Start with the fuel budget
  // of the direct lunar return, then let the game charge both actual jumps.
  const { record } = JSON.parse(readFileSync('tests/fixtures/archive/flight-v3.txt', 'utf8')) as {
    record: FlightRecord
  }
  record.voyage.snapshot.ship.fuel = 1138
  await page.addInitScript(installClock)
  await lowDetail(page)
  await resume(page, record)
  await page.keyboard.press('g')
  await atlas.locator('.results button[data-id="hyg/53879"]').click(ready)
  await expect(review).toBeEnabled()
  await expect(warning).toBeEmpty()
  await review.click()
  await expect(risk).toBeEmpty()
  await button('Confirm jump').click()
  await expect(atlas).toBeHidden(ready)
  await expect.poll(slot, ready).toMatchObject({ system: 'hyg/53879', fuel: 638 })

  const onward = 'hyg/16496'
  await page.keyboard.press('g')
  await select(onward)
  await expect(atlas.locator('article [role=status]')).toContainText('Drive cooling')
  await expect(warning).toBeEmpty()
  await expect(review).toBeDisabled()
  await button('Return to flight').click()
  // Render the full 60-second cooldown at the smaller touch resolution.
  await page.setViewportSize({ width: 320, height: 480 })
  await advance(page, 61 * 60)
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.keyboard.press('Escape')
  await page.keyboard.press('g')
  await select(onward)
  await expect(review).toHaveAccessibleDescription(/Review resumes flight at 1×.*stranded/s)
  await expect(warning).toHaveText(summary)
  await capture('last-fare')
  await review.click()
  const dialog = page.getByRole('dialog', { name: /^Jump to / })
  await expect(dialog).toHaveAccessibleDescription(summary)
  await expect(dialog).toContainText('Cost 500 kg · Aboard 638 kg')
  await expect(proceed).toHaveAccessibleDescription(summary)
  await expect(cancel).toBeFocused()
  await capture('last-fare-review')
  await page.keyboard.press('Enter')
  await expect(dialog).toBeHidden()
  await button('Sol').click()
  await expect(review).toBeEnabled()
  await expect(warning).toBeEmpty()
  await review.click()
  await expect(risk).toBeEmpty()
  await expect(button('Confirm jump')).toBeEnabled()
  await cancel.click()

  await page.setViewportSize({ width: 320, height: 480 })
  await select(onward)
  await expect(review).toHaveAccessibleDescription(summary)
  await capture('last-fare-phone')
  await expect(warning).toBeInViewport({ ratio: 1 })
  await reachable(review)
  await review.tap()
  await expect(risk).toHaveText(summary)
  await readableAction(risk)
  await capture('last-fare-phone-review')
  await expect(risk).toBeInViewport({ ratio: 1 })
  await reachable(cancel)
  await reachable(proceed)
  await page.setViewportSize({ width: 568, height: 320 })
  await expect(risk).toBeInViewport({ ratio: 1 })
  await reachable(cancel)
  await reachable(proceed)
  await capture('last-fare-landscape')
  await proceed.tap()
  await expect(atlas).toBeHidden(ready)
  await expect.poll(slot, ready).toMatchObject({ system: onward, fuel: 138 })
  await page.setViewportSize({ width: 390, height: 844 })
  await advance(page, 6 * 60)
  const objective = page.locator('.objectiveText')
  await expect(objective).toHaveText('Low fuel · Check saved flights')
  await expect(objective).toBeInViewport({ ratio: 0.99 })
  await capture('shortfall')
  await button('Flights').tap()
  await button('New & saved flights').tap()
  await button('Survey guide').tap()
  const advice = page.locator('[data-guide="reason"]')
  await expect(advice).toContainText(/Not enough fuel.*500 kg.*New & saved flights/)
  await expect(advice).toBeInViewport({ ratio: 0.99 })
  await capture('shortfall-guide')
})
