import { writeFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { observeBurn } from '../arm-observation/observe'

test('edits a real projection on pause, arms explicitly and takes control back', async ({
  page,
}, info) => {
  test.setTimeout(120_000)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.setViewportSize(
    info.project.name === 'webkit' ? { width: 350, height: 680 } : { width: 740, height: 496 },
  )
  await page.goto('/play?mode=sol')
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 30000 })
  const proof = await page.evaluateHandle(observeBurn)
  if (await page.locator('.fuel').isHidden()) {
    const controls = page.getByRole('button', { name: 'Controls', exact: true })
    await controls.click()
    const detail = page.locator('.tgu .detail')
    await expect(detail).toBeVisible()
    await expect(detail).toHaveText(/^\w+ · 0% throttle · Fuel 18000 kg · Δv .+$/)
    await controls.click()
  }
  async function witnessed(stage: 'armed' | 'cancelled') {
    try {
      await page.waitForFunction(
        ({ proof, stage }) => proof.error || proof[stage],
        { proof, stage },
        { timeout: 10000 },
      )
      expect(await proof.evaluate((p) => p.error)).toBe('')
    } finally {
      writeFileSync(info.outputPath('burn.json'), JSON.stringify(await proof.jsonValue()))
    }
  }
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
  await expect(speed).toHaveValue('24')
  await expect(chart.locator('.live')).toHaveText('Earth · Paused · Manual thrust 0%')
  await page.screenshot({ path: info.outputPath('orbit-chart.png') })
  await execute.click()
  await expect(chart).toBeHidden()
  await witnessed('armed')
  await page.screenshot({ path: info.outputPath('armed.png') })
  await page.keyboard.down('w')
  await witnessed('cancelled')
  await page.keyboard.up('w')
  await expect(page.getByRole('group', { name: 'Burn guidance' })).toBeHidden()
  await page.screenshot({ path: info.outputPath('cancelled.png') })
  // Compact layouts hide the throttle dial. Read it on the full panel.
  const compact = page.viewportSize()!
  await page.setViewportSize({ width: 1120, height: 680 })
  await expect(page.locator('.thrust')).toBeVisible()
  await expect(page.locator('.thrust')).toHaveText('0%')
  await page.setViewportSize(compact)
  await page.keyboard.press('m')
  await expect(time).toBeEnabled({ timeout: 30000 })
  await expect(speed).toBeEditable()
  await expect(speed).toHaveValue('24')
  await expect(chart.locator('.live')).toHaveText('Earth · Paused · Manual thrust 0%')
  await expect(chart.getByRole('button', { name: 'Delete' })).toBeEnabled()
  await chart.getByRole('button', { name: 'Delete' }).click()
  await expect(execute).toBeDisabled()
  await chart.getByRole('button', { name: 'Return to flight' }).click()
  await expect(chart).toBeHidden()
  expect(errors).toEqual([])
})
