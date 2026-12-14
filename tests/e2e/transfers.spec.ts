import { expect, test } from '@playwright/test'

test('edits a real projection on pause, arms explicitly and takes control back', async ({
  page,
}, info) => {
  test.setTimeout(120_000)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.setViewportSize(
    info.project.name === 'webkit' ? { width: 350, height: 680 } : { width: 740, height: 496 },
  )
  await page.goto('/')
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 30000 })
  const chart = page.getByRole('dialog', { name: 'Orbit planner' })
  await page.keyboard.press('m')
  const speed = chart.locator('input[name="prograde"]')
  const time = chart.locator('input[name="time"]')
  await expect(time).toBeEnabled({ timeout: 30000 })
  await time.fill('65')
  await speed.fill('24')
  await chart.getByRole('button', { name: 'Add burn' }).click()
  const execute = chart.getByRole('button', { name: 'Execute next burn' })
  await expect(execute).toBeEnabled({ timeout: 30000 })
  await expect(chart.locator('.live')).toContainText('Paused')
  await page.screenshot({ path: info.outputPath('orbit-chart.png') })
  await execute.click()
  await expect(chart).toBeHidden()
  await expect(page.locator('.objective')).toContainText('Burn armed', { timeout: 10000 })
  await page.screenshot({ path: info.outputPath('armed.png') })
  await page.keyboard.down('w')
  await expect(page.locator('.objective')).toContainText('aborted by pilot', { timeout: 10000 })
  await page.keyboard.up('w')
  await expect(page.locator('.thrust')).toHaveText('0%')
  await page.keyboard.press('m')
  await expect(time).toBeEnabled({ timeout: 30000 })
  await expect(speed).toHaveValue('24')
  await chart.getByRole('button', { name: 'Delete' }).click()
  await expect(execute).toBeDisabled()
  await chart.getByRole('button', { name: 'Return to flight' }).click()
  await expect(chart).toBeHidden()
  expect(errors).toEqual([])
})
