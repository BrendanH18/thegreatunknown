import { expect, test } from '@playwright/test'
import { advance, installClock } from '../lunar/clock'
import { flightStorage } from './flightStorage'
import { open } from './lowDetail'

for (const delay of [60, 2700]) {
  const interrupted = delay === 2700
  test(`a ${delay} s countdown saves a survey and dust through ${interrupted ? 'immediate' : 'ordinary'} reload`, async ({
    page,
  }) => {
    test.setTimeout(180_000)
    const ready = { timeout: 60_000 }
    const button = (name: string | RegExp) =>
      page.getByRole('button', { name, exact: typeof name === 'string' })
    const guidance = page.getByRole('group', { name: 'Burn guidance' })
    const chart = page.getByRole('dialog', { name: 'Orbit planner' })
    const time = chart.locator('[name=time]')
    const speed = chart.locator('[name=prograde]')
    const storage = () => flightStorage(page, 'sol')
    await page.addInitScript(installClock)
    await open(page)
    await expect(page.locator('#space')).toBeFocused(ready)
    await page.keyboard.press('m')
    await time.fill(String(delay))
    await speed.fill('10')
    await button('Add burn').click()
    await button(/execute next burn/i).click()
    await expect(guidance).toBeVisible()
    // Scans require 1×. Cap even a distant burn's coast before time advances.
    if (interrupted) {
      for (let i = 0; i < 7; i++) await page.keyboard.press('[')
      await expect(page.locator('.factor')).toHaveText('1×')
    }
    await button(/^Scan/).click()
    const elapsed = interrupted ? 5 : 20
    await advance(page, elapsed * 60)
    await expect(guidance).toContainText(interrupted ? /aligning|waiting/ : 'waiting')
    await expect.poll(async () => (await storage())?.slot.surveys, ready).toBe(1)
    const collect = button(/^Collect/)
    await expect(collect).toBeEnabled()
    if (interrupted) {
      // No frame or opportunity to finish an ordinary write after collecting.
      await Promise.all([
        page.waitForEvent('framenavigated'),
        collect.evaluate((control: HTMLElement) => {
          control.click()
          location.reload()
        }),
      ])
    } else {
      await collect.click()
      await button('Flights').click()
      await button('New & saved flights').click()
      const menu = page.locator('dialog.flight-menu')
      await expect(menu).toContainText('Autosaved on this device', ready)
      await expect(menu).toContainText('Burn plan loads disarmed', ready)
      await page.reload()
    }
    await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', ready)
    await expect(guidance).toBeHidden()
    await expect(button('Select target')).toHaveAccessibleDescription('Earth')
    await expect(page.locator('.scan')).toHaveAccessibleName(/^Inspect/)
    await button('Flights').click()
    await button('Upgrades').click()
    await expect(page.locator('.funds')).toHaveText('4 data · 2 resources')
    await button('Return to flight').click()
    await expect(page.locator('#space')).toBeFocused(ready)
    await page.keyboard.press('m')
    await expect(time).toHaveValue(String(delay - elapsed))
    await expect(speed).toHaveValue('10')
    await expect(button(/execute next burn/i)).toBeEnabled(ready)
  })
}
