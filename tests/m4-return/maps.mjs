/* global WebGL2RenderingContext, window, console, performance */
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { env } from 'node:process'
import { chromium, expect } from '@playwright/test'
import { preview } from 'vite'
import { previewHeaders } from '../../tools/server-policy.ts'
import { openReturn } from '../m4-flight/menu.ts'

const out = env.OUT
if (!out) throw Error('Set OUT to a fresh evidence folder')
await mkdir(out)
const server = await preview({
  configFile: false,
  preview: { host: '127.0.0.1', port: 4175, strictPort: true, headers: previewHeaders },
})
try {
  const browser = await chromium.launch({
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-webgpu'],
  })
  try {
    for (const width of [4096, 8192]) {
      const page = await browser.newPage({ viewport: { width: 960, height: 600 } })
      const errors = []
      page.setDefaultTimeout(30000)
      const late = []
      page.on('pageerror', (e) => errors.push(e.message))
      page.on('console', (message) => {
        if (message.type() === 'error' || message.type() === 'info') console.log(message.text())
      })
      try {
        // The real orbital and return contexts see the same ceiling.
        // Leave the full control and every allocation and shader untouched.
        if (width === 4096)
          await page.addInitScript(() => {
            const gl = WebGL2RenderingContext.prototype
            const get = gl.getParameter
            gl.getParameter = function (key) {
              const value = get.call(this, key)
              return key === this.MAX_TEXTURE_SIZE ? Math.min(value, 4096) : value
            }
          })
        await page.goto('http://127.0.0.1:4175/')
        const panel = await openReturn(page, false)
        const canvas = page.locator('#space')
        await expect(canvas).toHaveAttribute('data-backend', 'webgl2')
        const limit = await canvas.evaluate((el) => {
          const gl = el.getContext('webgl2')
          return gl.getParameter(gl.MAX_TEXTURE_SIZE)
        })
        expect(Math.min(limit, 8192)).toBe(width)
        // Only Prepare uses the window to fetch maps. A paused orbit's
        // decoder worker can still finish its own independent layer.
        await page.evaluate(() => performance.clearResourceTimings())
        await panel.getByRole('button', { name: 'Prepare return' }).click()
        await expect(panel).toHaveAttribute('data-phase', 'prepared', { timeout: 60000 })
        const maps = await page.evaluate(() =>
          performance
            .getEntriesByType('resource')
            .filter((entry) => entry.name.includes('/worlds/earth/'))
            .map((entry) => entry.name.split('/').pop()),
        )
        expect(maps.sort()).toEqual(['cloud.webp', `day-${width}.webp`, `lights-${width}.bin`])
        await page.route('http://127.0.0.1:4175/**', (route) => {
          late.push(route.request().url())
          return route.abort()
        })
        await panel.getByRole('button', { name: 'Transfer' }).click()
        await expect(canvas).toHaveCount(0)
        await expect(page.locator('main')).toHaveAttribute('data-stage', /ready|error|closed/, {
          timeout: 60000,
        })
        const report = await page.evaluate(() => window.readReturn())
        if (report.status !== 'ready') console.log({ errors, late, report })
        expect(report.status).toBe('ready')
        const { loan, bytes } = report.committed
        const { tick, fuel } = report.active.picture
        console.log({
          limit,
          width,
          maps,
          late,
          tick,
          fuel,
          cost: bytes.cost,
          frames: report.frames,
        })
        expect(report.mapWidth).toBe(width)
        expect(report.backend).toBe('gl')
        expect(report.frames).toBeGreaterThan(0)
        expect(fuel).toBeGreaterThan(0)
        expect(bytes.cost.encoded).toBe(width === 4096 ? 1122323 : 3073391)
        expect(loan.mapResidentBytes).toBe(bytes.cost.packed)
        expect(loan.denied).toBe(0)
        expect(late).toEqual([])
        expect(errors).toEqual([])
      } finally {
        await page.screenshot({ path: join(out, width + '.png') })
        await page.close()
      }
    }
  } finally {
    await browser.close()
  }
} finally {
  await server.close()
}
