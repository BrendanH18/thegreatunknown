import { writeFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'

test('the live ship and paused camera share a verified skiff atlas', async ({ page }, info) => {
  const errors: string[] = []
  const log: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') log.push(m.text())
    if (m.type() === 'error' || /GL_INVALID|shader error|validation error/i.test(m.text()))
      errors.push(m.text())
  })
  const fixture = process.env.CRAFT_FIXTURE
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  let requests = 0
  await page.route('**/craft.bin', async (route) => {
    requests++
    await gate
    if (fixture) await route.fulfill({ path: fixture, contentType: 'application/octet-stream' })
    else await route.continue()
  })
  const telemetry = page.locator('pre.telemetry')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  async function shot(name: string) {
    await page.screenshot({ path: info.outputPath(name + '.png') })
  }
  try {
    await page.goto('/play?mode=sol')
    await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 60000 })
    await expect(page.locator('#space')).toHaveAttribute(
      'data-backend',
      info.project.name === 'webgpu' ? 'webgpu' : 'webgl2',
    )
    await expect.poll(() => requests).toBe(1)
    await page.keyboard.press('Escape')
    await expect(page.locator('.factor')).toHaveText('Paused')
    await shot('primer')
    release()
    await page.keyboard.press('Backquote')
    await expect(telemetry).toContainText('craftFinish baked')
    await expect(telemetry).toContainText('craftTextureBytes 699040')
    await expect(telemetry).toContainText('uploadMisses 0')
    await writeFile(info.outputPath('telemetry.txt'), await telemetry.innerText())
    await page.keyboard.press('Backquote')
    await shot('paused')
    await page.keyboard.press('Escape')
    await expect(page.locator('.factor')).not.toHaveText('Paused')
    await shot('chase')
    await page.keyboard.down('Space')
    await expect(page.locator('.thrust')).toHaveText('100%')
    await expect(page.locator('.fuel')).not.toHaveText(/18000/)
    await shot('burn')
    await page.keyboard.up('Space')
    await expect(page.locator('.thrust')).toHaveText('0%')
    if (info.project.use.hasTouch) await page.locator('.cycleView').tap()
    else await page.keyboard.press('v')
    await expect(page.locator('.cycleView span')).toHaveText('cockpit')
    await shot('cockpit')
    await button('Flights').click()
    await button('Photograph').click()
    await button('Capture').click()
    await expect(page.locator('dialog img')).toBeVisible()
    await shot('photo')
    await button('Close').click()
    const timing = await page.evaluate(() => ({
      sha: document.documentElement.dataset.build,
      backend: document.querySelector('#space')?.getAttribute('data-backend'),
      viewport: [innerWidth, innerHeight, devicePixelRatio],
      ready: performance.getEntriesByName('flight-ready')[0]?.startTime,
      start: performance.getEntriesByName(location.origin + '/craft.bin')[0]?.startTime,
    }))
    await writeFile(info.outputPath('receipt.json'), JSON.stringify(timing, null, 2))
    expect(timing.start).toBeGreaterThanOrEqual(timing.ready!)
    expect(requests).toBe(1)
    expect(errors).toEqual([])
  } finally {
    release()
    await writeFile(info.outputPath('console.txt'), [...errors, ...log].join('\n'))
  }
})

test('Low shows the ship and cabin through a real orbital eclipse', async ({ page }, info) => {
  test.skip(info.project.name !== 'webgpu')
  const fixture = process.env.CRAFT_FIXTURE
  if (fixture) {
    await page.route('**/craft.bin', (route) =>
      route.fulfill({ path: fixture, contentType: 'application/octet-stream' }),
    )
  }
  await page.addInitScript(() => {
    localStorage.setItem('thegreatunknown.settings.v1', JSON.stringify({ preset: 'low' }))
  })
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/play?mode=sol')
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 60_000 })
  await page.keyboard.press('Backquote')
  const stats = page.locator('pre.telemetry')
  await expect(stats).toContainText('craftFinish baked')
  await expect(stats).toContainText('resourcePreset low')
  await expect(stats).toContainText('sunlight 1 ')
  for (let i = 0; i < 5; i++) await page.keyboard.press('BracketRight')
  await expect(page.locator('.factor')).toHaveText('1000×')
  await expect(stats).toContainText(/sunlight 0\s/, { timeout: 90_000 })
  await page.keyboard.press('Escape')
  await expect(page.locator('.factor')).toHaveText('Paused')
  await expect(stats).toContainText('held true')
  await expect(stats).toContainText(/sunlight 0\s/)
  await expect(stats).toContainText('uploadMisses 0')
  await writeFile(info.outputPath('umbra.txt'), await stats.innerText())
  await page.keyboard.press('Backquote')
  await page.screenshot({ path: info.outputPath('eclipse.png') })
  await page.keyboard.press('v')
  await expect(page.locator('.cycleView span')).toHaveText('cockpit')
  await page.screenshot({ path: info.outputPath('eclipse-seat.png') })
  expect(errors).toEqual([])
})

test('a bad atlas leaves the real cockpit and thrust responsive', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop')
  let requests = 0
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route('**/craft.bin', (route) => {
    requests++
    return route.fulfill({ body: Buffer.alloc(524320), contentType: 'application/octet-stream' })
  })
  await page.goto('/play?mode=sol')
  await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 60_000 })
  await page.keyboard.press('Backquote')
  await expect(page.locator('pre.telemetry')).toContainText('craftFinish fallback')
  await page.keyboard.press('Backquote')
  await page.keyboard.press('v')
  await expect(page.locator('.cycleView span')).toHaveText('cockpit')
  await page.keyboard.down('Space')
  await expect(page.locator('.fuel')).not.toHaveText(/18000/)
  await page.screenshot({ path: info.outputPath('fallback.png') })
  await page.keyboard.up('Space')
  await expect(page.locator('.thrust')).toHaveText('0%')
  expect(requests).toBe(1)
  expect(errors).toEqual([])
})
