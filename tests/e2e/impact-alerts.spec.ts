import { expect, test } from '@playwright/test'
import { advance, installClock } from '../lunar/clock'
import { open } from './lowDetail'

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
