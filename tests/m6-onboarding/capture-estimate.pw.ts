import { expect, test } from '@playwright/test'
import { highOrbit } from '../autopilot/stormwatch'
import { lowDetail } from '../e2e/lowDetail'
import { resume } from '../e2e/resumeGuest'
import { advance, installClock } from '../lunar/clock'
import { snap } from './view'

test.use({ hasTouch: true, viewport: { width: 390, height: 844 } })

for (const [days, summary, fuel] of [
  [0, /Orbit about 3,494 × [\d,]+–[\d,]+ km/, '1,100 kg'],
  [1600, /Capture at risk.*too little fuel to brake.*later departure.*may use all fuel/, '0 kg'],
  [7800, /High point uncertain.*may cost a jump/, '500 kg'],
] as const) {
  test(`review the Saturn capture on a phone after ${days} days`, async ({ page }) => {
    await lowDetail(page)
    await page.addInitScript(installClock)
    await resume(page, highOrbit(days))
    await page.getByRole('button', { name: 'Fly silent' }).tap()
    // Use the actual departure after the ship has spent fuel damping its spin.
    await advance(page, 60)
    await page.keyboard.press('y')
    const panel = page.getByRole('dialog', { name: 'Autopilot' })
    await panel.getByRole('radio', { name: 'Saturn', exact: true }).check()
    const verdict = panel.locator('.verdict')
    const engage = panel.locator('.engage')
    const risk = panel.getByRole('checkbox')
    await expect(verdict).toContainText(summary, { timeout: 60_000 })
    await expect(panel.locator('#route-fuel b')).toHaveText(fuel)
    await expect(panel.locator('.jumpReserve')).not.toContainText('Before leaving')
    for (const part of [verdict, panel.locator('#route-fuel'), engage])
      await expect(part).toBeInViewport({ ratio: 1 })
    await snap(page, 'capture-' + days)
    if (fuel === '0 kg') {
      await expect(risk).toHaveAccessibleName(/fly past and be stranded/)
      await expect(risk).toHaveAccessibleDescription(/miss orbit.*stranded/)
      await expect(engage).toBeDisabled()
      await expect(risk).not.toBeChecked()
      await risk.tap()
    } else {
      await expect(risk).toBeHidden()
      if (fuel === '500 kg')
        await expect(panel.locator('.jumpReserve')).toContainText('one jump only')
    }
    await expect(engage).toBeEnabled()
    await panel.getByRole('button', { name: 'Flight legs' }).tap()
    const table = panel.locator('.quote table')
    await expect(table).toBeInViewport({ ratio: 1 })
    await expect(table).toContainText('Corrections')
    await expect(table).toContainText('Steering reserve')
    await snap(page, 'legs-' + days)
  })
}
