import { execFileSync } from 'node:child_process'
import { expect, test } from '@playwright/test'

test('real orbit, controlled burn, chart selection and recovery', async ({ page }, info) => {
  test.setTimeout(120_000)
  const errors: string[] = []
  const requests: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('request', (request) => requests.push(request.url()))
  await page.setViewportSize({ width: 500, height: 380 })
  await page.goto('/')
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 30000 })
  const sha = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
  await expect(page.locator('html')).toHaveAttribute('data-build', sha)
  const canvas = page.locator('#space')
  await expect(canvas).toHaveAttribute('data-backend', /^(webgpu|webgl2)$/)
  await expect(page.locator('.alt')).toHaveText('400.0')
  await expect(page.locator('.speed')).toHaveText('7.673')
  expect(requests.filter((url) => url.includes('/worlds/earth/'))).toHaveLength(3)
  expect(requests.some((url) => /diagnostics-|\/catalogue\//.test(url))).toBe(false)
  await page.keyboard.down('Space')
  await expect(page.locator('.thrust')).toHaveText('100%', { timeout: 10000 })
  await expect(page.locator('.fuel')).not.toHaveText(/18000/)
  await page.keyboard.up('Space')
  await expect(page.locator('.thrust')).toHaveText('0%', { timeout: 10000 })
  await page.keyboard.press('v')
  await expect(page.locator('.cycleView span')).toHaveText('cockpit')
  await page.keyboard.press('n')
  const chart = page.getByRole('dialog', { name: 'System chart' })
  await chart.getByRole('searchbox').fill('Moon')
  await chart.locator('.results button').filter({ hasText: 'Moon' }).click()
  await expect(chart.locator('.selection strong')).toHaveText('Moon')
  await chart.getByText('Return to flight').click()
  await expect(page.locator('.choose')).toHaveAttribute('value', 'moon')
  await page.keyboard.press('Escape')
  await expect(page.locator('.factor')).toHaveText('Paused')
  await page.locator('#credits summary').click()
  for (const path of [
    '/worlds/earth/CREDITS.md',
    '/catalogue/LICENSE.txt',
    '/licenses/three.txt',
    '/licenses/rapier.txt',
  ])
    await expect(page.locator('#credits a[href="' + path + '"]')).toBeVisible()
  await page.locator('#credits summary').click()
  await canvas.focus()
  await page.keyboard.press('Escape')
  await page.evaluate(() => {
    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }))
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))
  })
  await page.setViewportSize({ width: 390, height: 690 })
  await expect(canvas).toHaveAttribute('height', '690', { timeout: 10000 })
  await page.screenshot({ path: info.outputPath('flight-resumed.png') })
  await canvas.evaluate((node) => {
    const surface = node as HTMLCanvasElement
    const loss =
      surface.dataset.backend === 'webgl2' &&
      surface.getContext('webgl2')?.getExtension('WEBGL_lose_context')
    if (loss) loss.loseContext()
    else surface.dispatchEvent(new Event('webglcontextlost', { cancelable: true }))
  })
  await expect(page.locator('#retry')).toBeVisible({ timeout: 10000 })
  await expect(canvas).toBeHidden()
  await expect(page.locator('.tgu')).toHaveCount(0)
  await page.locator('#retry').click()
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 30000 })
  await expect(page.locator('.tgu')).toHaveCount(1)
  expect(errors).toEqual([])
})

test('missing map leaves a readable retry and no live flight', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 650 })
  await page.route('**/worlds/earth/**', (route) => route.abort())
  await page.goto('/')
  await expect(page.locator('#retry')).toBeVisible({ timeout: 25000 })
  await expect(page.locator('#space')).toBeHidden()
  await expect(page.locator('.tgu')).toHaveCount(0)
})

test('a late texture cannot revive a discarded document', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 580 })
  let unblock!: () => void
  const gate = new Promise<void>((resolve) => {
    unblock = resolve
  })
  await page.route('**/worlds/earth/cloud.webp', async (route) => {
    await gate
    await route.continue()
  })
  const requested = page.waitForRequest('**/worlds/earth/cloud.webp')
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  await requested
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')))
  const loaded = page.waitForResponse('**/worlds/earth/cloud.webp')
  unblock()
  await (await loaded).finished()
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  )
  await expect(page.locator('body')).not.toHaveAttribute('data-flight', /.+/)
  await expect(page.locator('.tgu')).toHaveCount(0)
  await expect(page.locator('#retry')).toBeHidden()
})
