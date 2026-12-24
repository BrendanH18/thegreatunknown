// Run with Node 24 after a production build. Pass an output directory for captures.
import assert from 'node:assert/strict'
import console from 'node:console'
import process from 'node:process'
import { chromium, expect } from '@playwright/test'
import { preview } from 'vite'

const out = process.argv[2]
const server = await preview({ preview: { host: '127.0.0.1', port: 4174 } })
const browser = await chromium.launch()
try {
  const host = await browser.newBrowserCDPSession()
  for (const mobile of [false, true]) {
    const viewport = mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 }
    const page = await browser.newPage({
      viewport,
      deviceScaleFactor: mobile ? 2 : 1,
      hasTouch: mobile,
      isMobile: mobile,
    })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Performance.enable', { timeDomain: 'threadTicks' })
    async function metrics() {
      const { processInfo } = await host.send('SystemInfo.getProcessInfo')
      const { metrics } = await cdp.send('Performance.getMetrics')
      return { processInfo, ...Object.fromEntries(metrics.map(({ name, value }) => [name, value])) }
    }
    async function sample(chart) {
      const canvas = page.locator('dialog.tgu-system canvas')
      await expect(canvas).toBeVisible()
      // Let desktop Earth texture uploads finish before timing the paused map.
      await page.waitForTimeout(!mobile && chart === 'system' ? 60000 : 2000)
      const count = await canvas.evaluateHandle((el) => {
        const ctx = el.getContext('2d')
        const clear = ctx.clearRect.bind(ctx)
        const stats = { paints: 0 }
        ctx.clearRect = (...args) => {
          stats.paints++
          clear(...args)
        }
        return stats
      })
      for (let trial = 1; trial <= 3; trial++) {
        await count.evaluate((stats) => {
          stats.paints = 0
        })
        const before = await metrics()
        await page.waitForTimeout(8000)
        const after = await metrics()
        assert.deepEqual(
          before.processInfo.map((p) => p.id).sort(),
          after.processInfo.map((p) => p.id).sort(),
        )
        const cpu = ({ processInfo }) => processInfo.reduce((s, p) => s + p.cpuTime, 0)
        const ms = (key) => Math.round((after[key] - before[key]) * 10000) / 10
        console.log(
          JSON.stringify({
            trial,
            chart,
            viewport,
            backend: await page.locator('#space').getAttribute('data-backend'),
            ...(await count.jsonValue()),
            elapsedMs: ms('Timestamp'),
            browserCpuMs: Math.round((cpu(after) - cpu(before)) * 1000),
            mainThreadMs: ms('TaskDuration'),
            scriptMs: ms('ScriptDuration'),
          }),
        )
      }
      await count.dispose()
      if (out) await page.screenshot({ path: `${out}/${chart}-${viewport.width}.png` })
    }
    await page.goto('http://127.0.0.1:4174/play?mode=sol')
    await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', { timeout: 30000 })
    await page.keyboard.press('n')
    await expect(page.locator('.tgu-system time')).toContainText('Paused')
    await sample('system')
    await page.locator('.tgu-system .results button[title="Moon"]').click()
    await expect(page.locator('.tgu-system .selection strong')).toHaveText('Moon')
    await page.getByRole('button', { name: 'Return to flight' }).click()
    await expect(page.locator('.tgu-system')).toHaveCount(0)
    await page.keyboard.press('m')
    // Wait for the first HUD sample to populate the editor before typing.
    await expect(page.locator('.tgu-orbit [name=time]')).toHaveValue('60')
    await page.locator('.tgu-orbit [name=prograde]').fill('10')
    await page.getByRole('button', { name: 'Add burn' }).click()
    await expect(page.locator('.tgu-orbit .execute')).toBeEnabled({ timeout: 30000 })
    await sample('orbit')
    assert.deepEqual(errors, [])
    await page.close()
  }
} finally {
  await browser.close()
  await server.close()
}
