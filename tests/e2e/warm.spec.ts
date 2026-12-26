import { expect, test } from '@playwright/test'

test('the initial coast is clean and the paused planner reuses its background', async ({
  page,
}, info) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 740, height: 490 })
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/play?mode=sol')
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 30000 })
  await expect(page.locator('.thrust')).toHaveText('0%')
  await expect(page.locator('.fuel')).toContainText('18000')
  await page.keyboard.press('Backquote')
  const pane = page.locator('pre.telemetry')
  await expect(pane).toContainText('plume false')
  const count = async (name: 'draws' | 'skipped') => {
    const text = await pane.textContent()
    return Number(text?.match(new RegExp(name + ' ([0-9]+)'))?.[1])
  }
  await page.keyboard.press('m')
  const chart = page.getByRole('dialog', { name: 'Orbit planner' })
  const speed = chart.locator('input[name="prograde"]')
  await expect(speed).toBeEnabled({ timeout: 30000 })
  await expect.poll(() => count('skipped'), { timeout: 15000 }).toBeGreaterThan(2)
  const held = await count('draws')
  expect(held).toBeGreaterThan(0)
  const skipped = await count('skipped')
  await speed.fill('14')
  await chart.getByRole('button', { name: 'Add burn' }).click()
  await expect(chart.getByRole('button', { name: 'Execute next burn' })).toBeEnabled({
    timeout: 30000,
  })
  await expect.poll(() => count('skipped')).toBeGreaterThan(skipped + 3)
  expect(await count('draws')).toBe(held)
  await page.setViewportSize({ width: 470, height: 710 })
  await expect.poll(() => count('draws'), { timeout: 15000 }).toBeGreaterThan(held)
  await expect(page.locator('#space')).toHaveAttribute('width', '470')
  await page.screenshot({ path: info.outputPath('paused-planner.png') })
  await chart.getByRole('button', { name: 'Return to flight' }).click()
  await expect(pane).toContainText('held false')
  const resumed = await count('draws')
  await expect.poll(() => count('draws'), { timeout: 15000 }).toBeGreaterThan(resumed + 4)
  await page.keyboard.press('Backquote')
  await expect(page.locator('.thrust')).toHaveText('0%')
  await expect(page.locator('.fuel')).toContainText('18000')
  expect(errors).toEqual([])
})
