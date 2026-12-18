import { expect, test } from '@playwright/test'
import { download } from '../fixtures/device'

test('opt-in startup evidence stays on this device and matches the live build', async ({
  page,
  browser,
}, info) => {
  test.setTimeout(120_000)
  const unexpected: string[] = []
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('request', (r) => {
    if (r.method() !== 'GET' || !['127.0.0.1', ''].includes(new URL(r.url()).hostname))
      unexpected.push(r.url())
  })
  await page.addInitScript(() => {
    for (const key of ['localStorage', 'indexedDB', 'sessionStorage'])
      Object.defineProperty(window, key, {
        get() {
          document.documentElement.dataset.storage = key
          throw new Error('Device test opened storage')
        },
      })
  })
  await page.setViewportSize({ width: 390, height: 650 })
  await page.goto('/?selftest')
  const lab = page.locator('.flight-test')
  await expect(lab).toBeVisible({ timeout: 30000 })
  await lab.locator('.device').selectOption('boat')
  await lab.locator('.os').selectOption('linux')
  await lab.locator('.browser').selectOption(info.project.name)
  await lab.locator('.version').fill(browser.version())
  await lab.locator('.mode').selectOption('startup')
  await lab.locator('.attest').check()
  await lab.locator('form button').click()
  const buffer = await download(page)
  const report = JSON.parse(buffer.toString())
  expect(report.data).toMatchObject({
    scenario: 'startup',
    sha: await page.locator('html').getAttribute('data-build'),
  })
  expect(report.data.result.startupMs).toBeGreaterThan(0)
  await lab.locator('summary').click()
  await lab
    .locator('[type=file]')
    .setInputFiles({ name: 'flight.json', mimeType: 'application/json', buffer })
  await expect(lab.locator('.checked')).toContainText('Valid format')
  await expect(page.locator('html')).not.toHaveAttribute('data-storage', /.+/)
  expect(errors).toEqual([])
  expect(unexpected).toEqual([])
})
