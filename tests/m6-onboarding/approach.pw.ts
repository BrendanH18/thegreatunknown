import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import type { FlightRecord } from '../../src/core/contracts'
import { circularStart } from '../../src/flight/arrival'
import { engineExhaust } from '../../src/ship/burn'
import { solarSystem } from '../../src/universe'
import { lowDetail } from '../e2e/lowDetail'
import { resume } from '../e2e/resumeGuest'
import { touchViewport } from '../e2e/touch'
import { advance, installClock } from '../lunar/clock'
import { reachable, snap } from './view'

test.use(touchViewport(375, 553))

async function descentMenu(page: Page, fuel: number) {
  // Same lunar epoch and upgrades for both loads. Enter through the real
  // guest recovery flow and use only the pilot's controls from there.
  const record = JSON.parse(
    readFileSync('tests/fixtures/archive/lunar-approach.txt', 'utf8'),
  ) as FlightRecord
  const state = record.voyage.snapshot
  const moon = solarSystem().bodies.find((body) => body.id === 'moon')!
  const orbit = circularStart(moon, state.time, 107_000, 0, 0, 90)
  Object.assign(state.ship, orbit, {
    fuel,
    deltaV: engineExhaust(0) * Math.log1p(fuel / orbit.dryMass),
  })
  await lowDetail(page)
  await page.addInitScript(installClock)
  await resume(page, record)
  await advance(page, 12)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('Flights').tap()
  await button('Landing controls').tap()
  const deck = page.locator('.landingDeck:visible')
  await deck.locator('.ldAuto').tap()
  await advance(page, 8)
  const approach = button('Approach')
  await reachable(approach)
  return { deck, approach, button, guidance: page.locator('.guidance') }
}

test('a second tap on Approach keeps guidance until an intentional takeover', async ({ page }) => {
  const { deck, approach, button, guidance } = await descentMenu(page, 18_000)
  const { x, y, width, height } = (await approach.boundingBox())!
  const tap = () => page.touchscreen.tap(x + width / 2, y + height / 2)
  await tap()
  await tap()
  await advance(page, 120)
  await expect(guidance).toBeVisible()
  await expect(deck.locator('.ldStatus')).toHaveText('Approach')
  await reachable(button('Manual'))
  await snap(page, 'second-tap')
  await button('Manual').tap()
  await advance(page, 12)
  await expect(guidance).toBeHidden()
  await expect(deck.locator('.ldStatus')).toHaveText('Manual')
  await expect(deck.locator('.ldPower')).toHaveText('0.0%')
})

test('the lunar fuel check refuses before spending the return reserve', async ({ page }) => {
  const { deck, approach, guidance } = await descentMenu(page, 7900)
  await approach.tap()
  await advance(page, 120)
  const reason = deck.locator('.ldPilot')
  await expect(reason).toContainText('hover and return')
  await expect(reason).toBeInViewport({ ratio: 0.99 })
  await expect(guidance).toBeHidden()
  await snap(page, 'reserve')
  await advance(page, 65 * 60)
  await expect(guidance).toBeHidden()
  await expect(deck.locator('.ldFuel')).toHaveText('7900 kg')
  await expect(deck.locator('.ldPower')).toHaveText('0.0%')
})
