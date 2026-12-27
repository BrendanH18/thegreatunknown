import { writeFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'

for (const mode of ['unheld', 'paced', 'corrupt']) {
  test('Low phone opens within budget · ' + mode, async ({ page }, info) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => {
      if (message.type() === 'error' || /GL_INVALID|shader error/i.test(message.text()))
        errors.push(message.text())
    })
    let requests = 0
    page.on('request', (request) => {
      if (request.url().endsWith('/craft.bin')) requests++
    })
    // Count real array writes, independent of the UI's adoption report.
    await page.addInitScript(() => {
      const gl = WebGL2RenderingContext.prototype
      const uploads: number[] = []
      Object.assign(window, { uploads })
      gl.texSubImage3D = new Proxy(gl.texSubImage3D, {
        apply(target, context, args) {
          const result = Reflect.apply(target, context, args)
          if (args[0] === context.TEXTURE_2D_ARRAY && args[1] === 0 && args[7] === 8)
            uploads.push(args[10].byteLength)
          return result
        },
      })
    })
    if (mode === 'paced') {
      // Make the star field arrive late in preparation. No changes to
      // rAF, renderer, scene settings or the game's clock.
      await page.route('**/catalogue/hyg-4.4.bin', async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 3500))
        await route.continue()
      })
    }
    if (mode === 'corrupt')
      await page.route('**/craft.bin', (route) =>
        route.fulfill({ body: Buffer.alloc(524320), contentType: 'application/octet-stream' }),
      )
    const stats = page.locator('pre.telemetry')
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    const check = async (name: string, flights: number) => {
      await page.keyboard.press('Backquote')
      const baked = mode !== 'corrupt'
      await expect(stats).toContainText('craftFinish ' + (baked ? 'baked' : 'fallback'))
      await expect(stats).toContainText(/skyStars [1-9]/)
      await expect(stats).toContainText('resourcePreset low')
      await expect(stats).toContainText('craftTextureBytes ' + (baked ? 699040 : 10912))
      const text = await stats.innerText()
      const uploads = await page.evaluate(() => Reflect.get(window, 'uploads'))
      await writeFile(info.outputPath(name + '.txt'), text + '\n' + JSON.stringify(uploads))
      expect(text).toContain('uploadMisses 0')
      expect(text).toContain('uploadLimitBytes 1048576')
      expect(text).toContain('storageOverBudget false')
      const peak = Number(/peakUploadBytes (\d+)/.exec(text)?.[1])
      expect(peak).toBeGreaterThan(0)
      expect(peak).toBeLessThanOrEqual(1048576)
      expect(uploads).toEqual(
        Array(flights)
          .fill(baked ? [8192, 524288] : [8192])
          .flat(),
      )
      expect(requests).toBe(flights)
      await page.keyboard.press('Backquote')
    }
    await page.goto('/play?mode=sol')
    await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 60000 })
    await expect(page.locator('#space')).toHaveAttribute('data-backend', 'webgl2')
    if (mode === 'paced') {
      const sky = await page.evaluate(() => {
        const field = performance.getEntriesByName('sky-submitted', 'mark')[0] as PerformanceMark
        const ready = performance.getEntriesByName('flight-ready', 'mark')[0]!
        return {
          count: field.detail.count,
          prepared: !field.detail.ready && field.startTime <= ready.startTime,
        }
      })
      expect(sky.count).toBeGreaterThan(0)
      expect(sky.prepared).toBe(true)
    }
    await check('chase', 1)
    await page.locator('.cycleView').tap()
    await expect(page.locator('.cycleView span')).toHaveText('cockpit')
    await check('cockpit', 1)
    if (mode === 'unheld') {
      await button('Flights').tap()
      await button('New & saved flights').tap()
      await button('New flight').tap()
      await page.getByRole('textbox', { name: 'Seed', exact: true }).fill('42')
      await page.getByRole('radio', { name: 'Sandbox', exact: true }).check()
      await page.locator('.launch[data-mode="sandbox"]').tap()
      await button('Start flight').tap()
      await expect(page.getByRole('dialog', { name: 'Flight menu' })).toHaveCount(0, {
        timeout: 60000,
      })
      await expect(page.locator('#space')).toBeFocused()
      await check('replacement', 2)
    }
    await page.screenshot({ path: info.outputPath('flight.png') })
    expect(errors).toEqual([])
  })
}
