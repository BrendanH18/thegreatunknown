import { expect, test } from '@playwright/test'

test('production page is isolated and supports shared memory', async ({ page, browser }, info) => {
  const errors: Error[] = []
  page.on('pageerror', (error) => errors.push(error))
  await page.goto('/?graphics')
  await expect(page).toHaveTitle('The Great Unknown')
  await expect(page.locator('canvas#space')).toHaveAccessibleName('Spaceflight view')
  await expect(page.locator('#hud')).toBeAttached()
  await expect(page.locator('#status')).toHaveText(/^Empty scene · Web(GPU|GL2)$/)
  await expect(page.locator('#status')).toBeVisible()
  await expect(page.locator('canvas#space')).toBeVisible()
  const metrics = await page.evaluate(() => {
    const shared = new Int32Array(new SharedArrayBuffer(4))
    Atomics.store(shared, 0, 42)
    return {
      isolated: crossOriginIsolated,
      value: Atomics.load(shared, 0),
      loadMs: performance.getEntriesByType('navigation')[0]?.duration,
    }
  })
  console.log(info.project.name, browser.version(), metrics)
  expect(metrics).toMatchObject({ isolated: true, value: 42 })
  expect(errors).toEqual([])
  await page.screenshot({ path: info.outputPath('bootstrap.png') })
})

test('mobile fallback explains how to start with scripts disabled', async ({ browser }, info) => {
  const page = await browser.newPage({
    javaScriptEnabled: false,
    viewport: { width: 360, height: 740 },
  })
  try {
    await page.goto('/?graphics')
    await expect(page.getByText('Enable JavaScript', { exact: false })).toBeVisible()
    await expect(page.locator('#status')).toBeHidden()
    await page.screenshot({ path: info.outputPath('fallback.png') })
  } finally {
    await page.close()
  }
})
