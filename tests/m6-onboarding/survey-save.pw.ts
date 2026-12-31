import { expect, test } from '@playwright/test'
import { layout } from '../../tools/compact-flight/layout'
import { flightStorage } from '../e2e/flightStorage'
import { lowDetail } from '../e2e/lowDetail'
import { touchViewport } from '../e2e/touch'
import { advance, installClock } from '../lunar/clock'
import { reachable, snap } from './view'

test.use(touchViewport(390, 720))

for (const interrupted of [false, true]) {
  test(`Moon departure · reload ${interrupted ? 'while firing' : 'after verified save'}`, async ({
    page,
  }) => {
    test.setTimeout(900_000)
    const ready = { timeout: 60_000 }
    const button = (name: string | RegExp) =>
      page.getByRole('button', { name, exact: typeof name === 'string' })
    const scan = page.locator('.scan')
    const warning = page.locator('.saveWait')
    const read = () => flightStorage(page, 'sol')
    const active = () =>
      expect(page.locator('body')).toHaveAttribute('data-flight', 'active', ready)
    await page.addInitScript(installClock)
    await lowDetail(page)
    await page.goto('/play')
    await button('Fly on my own').tap()
    await active()
    await button('Fly silent').tap()
    await page.keyboard.press('y')
    await page.getByRole('radio', { name: 'Moon', exact: true }).tap()
    const engage = page.getByRole('dialog', { name: 'Autopilot' }).locator('.engage')
    await expect(engage).toBeEnabled(ready)
    await engage.tap()
    await advance(page, 400 * 60, '.guidance[data-auto=burning]')
    await expect(warning).toHaveText('Saves after this burn')
    await button('Flights').tap()
    await button('New & saved flights').tap()
    await expect(page.locator('.flight-menu .autosave')).toContainText(
      /Saves after this burn.*Autopilot.*Reloading/,
    )
    await expect(page.locator('.flight-menu .notice')).toBeEmpty()
    await button('Return to flight').tap()
    await advance(page, 400 * 60, '.guidance .ignition', 'Firing')
    await expect(page.locator('.guidance .ignition')).toHaveText('Firing')
    await button('Select target').tap()
    await button('Earth').tap()
    const original = await read()
    expect(original).toMatchObject({ slot: { surveys: 0, fuel: 18_000 }, auto: null })
    await page.setViewportSize({ width: 320, height: 480 })
    await expect(scan).toHaveAccessibleDescription(/Saves after this burn.*Reloading.*reload/)
    await reachable(scan)
    await snap(page, 'before')
    await button(/^Scan/).tap()
    await advance(page, 5 * 60)
    await expect(page.locator('.mission')).toContainText(/Unsaved.*\+4 data/)
    await expect(warning).toHaveText('Reload loses rewards')
    await expect(scan).toHaveAccessibleDescription(/Reload loses rewards/)
    await snap(page, 'survey')
    await button(/^Collect/).tap()
    await expect(page.locator('.mission')).toContainText(/Unsaved.*\+2 resources/)
    await expect(warning).toBeInViewport({ ratio: 1 })
    await button('Controls').tap()
    await reachable(button('Disengage'))
    expect((await page.evaluate(layout)).issues).toEqual([])
    await snap(page, 'tray')
    await button('Controls').tap()
    await page.setViewportSize({ width: 390, height: 720 })
    await snap(page, 'collected')
    await button('Flights').tap()
    await button('New & saved flights').tap()
    await expect(page.locator('.flight-menu')).toContainText('Keep Autopilot on')
    await expect(page.locator('.flight-menu .autosave')).toContainText('Rewards unsaved')
    await snap(page, 'menu')
    await button('Return to flight').tap()
    await advance(page, 10 * 60)
    await expect(warning).toContainText('Reload loses rewards')
    expect(await read()).toEqual(original)
    if (!interrupted) {
      await page.setViewportSize({ width: 1050, height: 760 })
      await snap(page, 'desktop')
      await advance(page, 400 * 60, '.guidance[data-auto=coasting]')
      await expect(warning).toBeHidden(ready)
      const saved = await read()
      expect(saved?.slot.surveys).toBe(1)
      expect(saved?.slot.fuel).toBeLessThan(18_000)
      await snap(page, 'saved')
    }
    await page.reload()
    await active()
    await expect(warning).toBeHidden()
    await expect(scan).toHaveAccessibleName(interrupted ? /^Scan/ : /^Inspect/)
    await snap(page, 'resumed')
    await button('Flights').tap()
    await button('Upgrades').tap()
    await expect(page.locator('.funds')).toHaveText(
      interrupted ? '0 data · 0 resources' : '4 data · 2 resources',
    )
  })
}
