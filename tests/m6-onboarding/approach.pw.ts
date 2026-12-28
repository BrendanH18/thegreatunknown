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

async function descentMenu(page: Page, fuel: number, fromWarp = false) {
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
  if (fromWarp) {
    const controls = page.locator('.controls')
    await controls.tap()
    const tray = page.getByRole('region', { name: 'Flight controls' })
    await tray.getByRole('button', { name: /Pitch ↑/ }).tap()
    const stop = tray.getByRole('button', { name: /Stop rotation/ })
    await stop.tap()
    await advance(page, 5 * 60)
    await expect(stop).toHaveAttribute('aria-pressed', 'true')
    await controls.tap()
    for (let i = 0; i < 4; i++) {
      await button('Increase time warp').tap()
      await advance(page, 8)
    }
    await expect(page.locator('.warp .factor')).toHaveText('100×')
  }
  await button('Flights').tap()
  await button('Landing controls').tap()
  const deck = page.locator('.landingDeck:visible')
  await deck.locator('.ldAuto').tap()
  await advance(page, 8)
  const approach = button('Approach')
  await reachable(approach)
  return { deck, approach, button, guidance: page.locator('.guidance') }
}

test('Approach from Damp at 100× shows how to land from the lunar hover', async ({ page }) => {
  const { deck, approach, guidance } = await descentMenu(page, 14_000, true)
  await expect(page.locator('.warp .factor')).toHaveText('100×')
  await snap(page, 'before-warp-check')
  await approach.tap()
  await advance(page, 120)
  await expect(guidance).toBeVisible()
  await expect(deck.locator('.ldStatus')).toHaveText('Approach')
  await snap(page, 'after-warp-check')
  await advance(page, 150_000, '.guidance[hidden]')
  await expect(guidance).toBeHidden()
  await advance(page, 120 * 60, '.ldNote', 'Hover ·')
  await expect(deck.locator('.ldNote')).toContainText('Hover ·')
  await expect(deck.locator('.ldMotion > div').first()).toHaveText(/Pad gap[78]\.\d+\s*m/)
  const hint = deck.locator('.ldPilot')
  const warning = deck.locator('.ldWarn')
  // A change of only a few metres along the orbit can put the pads over
  // a rough patch. Follow the displayed instructions in either case.
  const rough = (await deck.locator('.ldSite').textContent()) === 'Check site'
  if (rough) {
    await expect(warning).toContainText('Rate to move')
    await expect(warning).toBeInViewport({ ratio: 0.99 })
    await expect(hint).toBeEmpty()
  } else {
    await expect(hint).toContainText('Rate → Settle −0.5')
    await expect(hint).toBeInViewport({ ratio: 0.99 })
  }
  await reachable(deck.locator('.ldRate'))
  await snap(page, 'warp-hover')
  await deck.locator('.ldRate').tap()
  await advance(page, 60)
  if (rough) {
    await expect(warning).toContainText('Adjust East or North')
    await snap(page, 'warp-move')
    const east = deck.locator('.ldAxes button').filter({ hasText: 'East' })
    const more = deck.locator('.ldMore')
    const zero = deck.locator('.ldZero')
    for (let attempts = 0; attempts < 3 && (await warning.textContent()); attempts++) {
      await east.tap()
      for (let i = 0; i < 3; i++) await more.tap()
      await advance(page, 60)
      await expect(deck.locator('.ldReadings')).toContainText('Zero rates to stop')
      await advance(page, 45 * 60, '.ldSite', 'Clear site')
      await zero.tap()
      await advance(page, 10 * 60)
    }
  }
  await expect(deck.locator('.ldSite')).toContainText('Clear site')
  await expect(hint).toContainText('Settle −0.5 below')
  await expect(hint).toBeInViewport({ ratio: 0.99 })
  await snap(page, 'warp-rate')
  const settle = deck.locator('.ldSettle')
  await settle.scrollIntoViewIfNeeded()
  await reachable(settle)
  await settle.tap()
  await advance(page, 90 * 60, '.ldStatus', 'Landed')
  await advance(page, 6 * 60)
  await expect(deck.locator('.ldStatus')).toHaveText('Landed')
  await expect(deck.locator('.ldPower')).toHaveText('0.0%')
  await snap(page, 'warp-landed')
})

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
  await page.setViewportSize({ width: 390, height: 700 })
  await advance(page, 8)
  await expect(reason).toBeInViewport({ ratio: 0.99 })
  await reachable(deck.locator('.ldAuto'))
  await snap(page, 'reserve-taller')
  await advance(page, 65 * 60)
  await expect(guidance).toBeHidden()
  await expect(deck.locator('.ldFuel')).toHaveText('7900 kg')
  await expect(deck.locator('.ldPower')).toHaveText('0.0%')
})
