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
    await expect(page.locator('.saveWait')).toBeHidden()
    // Keep the exact same 1× collection window even on a distant armed coast.
    if (interrupted) {
      for (let i = 0; i < 7; i++) await page.keyboard.press('[')
      await expect(page.locator('.factor')).toHaveText('1×')
    }
    await button(/^Scan/).click()
    const elapsed = interrupted ? 5 : 20
    await advance(page, elapsed * 60)
    await expect(guidance).toContainText(interrupted ? /aligning|waiting/ : 'waiting')
    await expect(page.locator('.saveWait')).toBeHidden()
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

test('manual ignition warns before Scan and keeps the warning through collection', async ({
  page,
}) => {
  test.setTimeout(180_000)
  const ready = { timeout: 60_000 }
  const button = (name: string | RegExp) =>
    page.getByRole('button', { name, exact: typeof name === 'string' })
  const wait = page.locator('.saveWait')
  const scan = page.locator('.scan')
  const surveys = async () => (await flightStorage(page, 'sol'))?.slot.surveys
  await page.addInitScript(installClock)
  await open(page)
  await expect(page.locator('#space')).toBeFocused(ready)
  await page.keyboard.press('m')
  const chart = page.getByRole('dialog', { name: 'Orbit planner' })
  await chart.locator('[name=time]').fill('40')
  await chart.locator('[name=prograde]').fill('300')
  await button('Add burn').click()
  await button(/execute next burn/i).click()
  await page.setViewportSize({ width: 320, height: 480 })
  await expect.poll(surveys, ready).toBe(0)
  await expect(wait).toBeHidden()
  await advance(page, 40 * 60, '.guidance .ignition', 'Firing')
  await expect(wait).toBeInViewport({ ratio: 1 })
  await expect(scan).toHaveAccessibleDescription(/Autosave paused.*New rewards at risk/)
  await button(/^Scan/).click()
  await advance(page, 5 * 60)
  await expect(page.locator('.mission.feedback:visible')).toContainText(/Unsaved.*\+4 data/)
  await expect(wait).toBeVisible()
  await button(/^Collect/).click()
  await expect(page.locator('.mission.feedback:visible')).toContainText(/Unsaved.*\+2 resources/)
  await expect(scan).toHaveAccessibleDescription(/Reload loses rewards.*Autosave paused/)
  await expect(button('Abort burn')).toBeInViewport({ ratio: 1 })
  expect(await surveys()).toBe(0)
  // Hold the first real verification after ignition. A safe ship alone
  // cannot confirm that either reward is in the archive.
  const verification = await page.evaluateHandle(() => {
    const digest = crypto.subtle.digest.bind(crypto.subtle)
    let finish!: () => void
    const gate = new Promise<void>((resolve) => {
      finish = resolve
    })
    const held = { started: false, finish }
    crypto.subtle.digest = async (algorithm, input) => {
      held.started = true
      await gate
      return digest(algorithm, input)
    }
    return held
  })
  await advance(page, 60 * 60, '.guidance[hidden]')
  await expect.poll(() => verification.evaluate((held) => held.started), ready).toBe(true)
  await expect(wait).toContainText('Rewards unsaved')
  await expect(scan).toHaveAccessibleDescription(/Wait to reload/)
  expect(await surveys()).toBe(0)
  await page.screenshot({ path: test.info().outputPath('pending.png') })
  await verification.evaluate((held) => held.finish())
  await expect(wait).toBeHidden()
  expect(await surveys()).toBe(1)
  await page.reload()
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', ready)
  await expect(scan).toHaveAccessibleName(/^Inspect/)
})
