import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import type { FlightRecord } from '../../src/core/contracts'
import { advance, installClock } from '../lunar/clock'
import { lowDetail } from './lowDetail'
import { resume } from './resumeGuest'

test.use({ hasTouch: true, viewport: { width: 390, height: 844 } })

test('opening Landing controls preserves a lunar warning through the time to brake', async ({
  page,
}) => {
  test.setTimeout(180_000)
  await lowDetail(page)
  await page.addInitScript(installClock)
  const record = JSON.parse(
    readFileSync('tests/fixtures/archive/lunar-approach.txt', 'utf8'),
  ) as FlightRecord
  // Resume in a steep fall from 23 km. The ship is already upright.
  const ship = record.voyage.snapshot.ship
  ship.position.x = 1_737_400 + 23_000
  Object.assign(ship.velocity, { x: -550, y: 25 })
  await resume(page, record)
  await advance(page, 264)
  await expect(page.locator('.mission.critical .objectiveText')).toContainText('Impact risk')
  const tap = (name: string) => page.getByRole('button', { name, exact: true }).tap()
  await tap('Flights')
  await tap('Landing controls')
  const deck = page.locator('.landingDeck:visible')
  const warning = deck.locator('.ldWarn')
  await expect(warning).toContainText('Impact risk')
  await advance(page, 1800, '.ldWarn', 'Rate to brake')
  await expect(warning).toHaveText('Fast descent · Rate to brake')
  await expect(warning).toBeInViewport({ ratio: 1 })
  await expect(deck.locator('.ldRate')).toBeInViewport({ ratio: 0.99 })
  await advance(page, 180)
  await expect(warning).toHaveText('Fast descent · Rate to brake')
  const gap = deck.locator('.ldMotion div').first()
  await expect(gap.locator('span')).toHaveText('km')
  expect(Number(await gap.locator('b').innerText())).toBeGreaterThan(5)
  await expect(deck.locator('.ldPower')).toHaveText('0.0%')
  await tap('Rate')
  await advance(page, 120)
  await expect(deck.locator('.ldStatus')).toHaveText('Rate assist')
  await expect(deck.locator('.ldPower')).toHaveText('100.0%')
  await expect(warning).not.toContainText('Rate to brake')
})
