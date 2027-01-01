import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import type { FlightRecord } from '../../src/core/contracts'
import { advance, installClock } from '../lunar/clock'
import { lowDetail, open } from './lowDetail'
import { resume } from './resumeGuest'

test.describe.configure({ timeout: 120_000 })

for (const body of ['mars', 'titan', 'venus']) {
  test(`${body} shows impact risk over drag when manual trim cannot brake`, async ({ page }) => {
    const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
    const deck = page.locator('.landingDeck:visible')
    const log = page.locator('.mission:visible')
    await page.addInitScript(installClock)
    await open(page, `/play?seed=1&body=${body}&lat=15&lon=112`)
    await advance(page, 16)
    await expect(deck.locator('.ldMotion b').first()).toHaveText('25.0', { timeout: 60_000 })

    // Manual inherits the hover throttle from Rate. Drag is routine here.
    await click('Manual')
    await click('Close surface flight')
    await advance(page, 48)
    await expect(log.locator('.objectiveText')).toContainText('Drag')
    await expect(log).not.toHaveClass(/warning|critical/)

    await click('Flights')
    await click('Landing controls')
    await deck.getByRole('slider').fill('0.03')
    await click('Close surface flight')
    await expect(deck).toHaveCount(0)
    // Check at 0.8 s and again at 2.4 s, still airborne even on Venus.
    for (const ticks of [48, 96]) {
      await advance(page, ticks)
      await expect(page.locator('.thrust')).toHaveText('3%')
      await expect(log.locator('.objectiveText')).toHaveText('Impact risk · Check thrust')
      await expect(log.locator('small')).toHaveText('Flight warning')
      await expect(log).toHaveClass(/critical/)
      await expect(log).toBeInViewport({ ratio: 1 })
    }
    await page.screenshot({ path: test.info().outputPath(body + '.png') })
  })
}

test('the slowdown on a nearly level pass says which way to burn at 320 × 480', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 480 })
  const record = JSON.parse(
    readFileSync('tests/fixtures/archive/lunar-approach.txt', 'utf8'),
  ) as FlightRecord
  // Low over the Moon and a little too slow to stay up.
  const { ship } = record.voyage.snapshot
  Object.assign(ship.position, { x: -1767400, y: 0, z: 0 })
  Object.assign(ship.velocity, { x: 0, y: 1640, z: 0 })
  await lowDetail(page)
  await page.addInitScript(installClock)
  await resume(page, record)
  for (let i = 0; i < 4; i++) await page.keyboard.press(']')
  await expect(page.locator('.factor')).toHaveText('100×')
  await advance(page, 60 * 60, '.factor', '1×')
  const log = page.locator('.mission:visible')
  await expect(log).toContainText('Ground ahead · Thrust away from the surface')
  await expect(log).toBeInViewport({ ratio: 1 })
  await page.screenshot({ path: test.info().outputPath('level-pass.png') })
})
