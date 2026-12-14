import { expect, type Page } from '@playwright/test'

export const viewport = { width: 390, height: 650 }

export async function launch(page: Page, browser: string, version: string) {
  await page.goto('/?selftest')
  const lab = page.locator('.flight-test')
  await expect(lab).toBeVisible({ timeout: 30000 })
  await lab.locator('.device').selectOption('boat')
  await lab.locator('.os').selectOption('linux')
  await lab.locator('.browser').selectOption(browser)
  await lab.locator('.version').fill(version)
  await lab.locator('.mode').selectOption('native')
  await lab.locator('.attest').check()
  await lab.locator('form button').click()
  await lab.locator('.launch').click({ timeout: 15000 })
  await expect(lab.locator('.toggle')).toBeVisible({ timeout: 30000 })
  await page.locator('#space').focus()
  return lab
}

export async function fly(
  page: Page,
  start: (name: string) => Promise<void> = async () => {},
  settled: (name: string) => Promise<void> = async () => {},
) {
  const key = page.keyboard
  const fuel = await page.locator('.fuel').textContent()
  await start('burn')
  await key.down('w')
  await key.down('Space')
  await expect(page.locator('.thrust')).toHaveText('100%')
  await expect(page.locator('.fuel')).not.toHaveText(fuel!)
  await key.up('w')
  await settled('burn')
  await start('cut')
  await key.up('Space')
  await expect(page.locator('.thrust')).toHaveText('0%')
  await settled('cut')
  for (const view of ['cockpit', 'chase']) {
    await start(view)
    await key.press('v')
    await expect(page.locator('.cycleView span')).toHaveText(view)
    await settled(view)
  }
  await start('chart')
  await key.press('n')
  const chart = page.getByRole('dialog', { name: 'System chart' })
  await expect(chart.getByRole('searchbox')).toBeVisible()
  await settled('chart')
  await start('return')
  await chart.getByText('Return to flight').click()
  await expect(chart).toHaveCount(0)
  await settled('return')
  await start('pause')
  await key.press('Escape')
  await expect(page.locator('.factor')).toHaveText('Paused')
  await settled('pause')
  await start('resume')
  await key.press('Escape')
  await expect(page.locator('.factor')).toHaveText('1×')
  await settled('resume')
}
