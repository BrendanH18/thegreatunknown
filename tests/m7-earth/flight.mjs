/* global window, document, performance, console, WebGL2RenderingContext */
import { mkdir, writeFile } from 'node:fs/promises'
import { env } from 'node:process'
import { join } from 'node:path'
import { chromium, expect } from '@playwright/test'
import { preview } from 'vite'
import { previewHeaders } from '../../tools/server-policy.ts'
import { openReturn } from '../m4-flight/menu.ts'

const out = env.OUT
if (!out) throw Error('Set OUT to a new directory')
await mkdir(out)
const baseline = !!env.BASELINE
const corrupt = !!env.CORRUPT
const gpu = !!env.WEBGPU
const surface = env.SURFACE === '1'
const server = await preview({
  configFile: false,
  build: { outDir: env.BASELINE || env.DIST_PATH || 'dist' },
  preview: { host: '127.0.0.1', port: 4176, strictPort: true, headers: previewHeaders },
})
try {
  const browser = await chromium.launch({
    args: [
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      ...(gpu
        ? ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader']
        : ['--disable-webgpu']),
    ],
  })
  try {
    const viewport = env.PHONE ? { width: 390, height: 844 } : { width: 1280, height: 720 }
    const page = await browser.newPage({
      viewport,
      reducedMotion: 'reduce',
      hasTouch: !!env.PHONE,
      isMobile: !!env.PHONE,
    })
    // Allow headless software drivers to drain the final queued descent
    // draws before capturing the supported picture or clicking Sunset.
    page.setDefaultTimeout(120000)
    const errors = []
    const late = []
    const shots = []
    const packets = []
    page.on('request', (request) => {
      if (request.url().endsWith('/earth-detail.bin')) packets.push(request.url())
    })
    if (corrupt)
      await page.route('**/earth-detail.bin', (route) => route.fulfill({ path: env.CORRUPT }))
    // Same hardware ceiling probe as tests/m4-return/maps.mjs.
    if (env.COMPACT)
      await page.addInitScript(() => {
        const gl = WebGL2RenderingContext.prototype
        const get = gl.getParameter
        gl.getParameter = function (key) {
          const value = get.call(this, key)
          return key === this.MAX_TEXTURE_SIZE ? Math.min(value, 4096) : value
        }
      })
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (e) => {
      if (['error', 'info'].includes(e.type())) console.log(e.text())
      if (e.type() === 'error') errors.push(e.text())
    })
    const shot = async (label) => {
      await page.screenshot({ path: join(out, label + '.png'), timeout: 120000 })
      const state = await page.evaluate(() => ({
        build: document.documentElement.dataset.build,
        backend: document.querySelector('#space')?.dataset.backend,
        detail: performance.getEntriesByName('earth-detail').map((m) => m.detail),
        interactive: performance.getEntriesByName('flight-ready')[0]?.startTime,
        request: performance
          .getEntriesByType('resource')
          .find((m) => m.name.endsWith('/earth-detail.bin'))?.startTime,
        timer: document.querySelector('.sunset-watch [role=timer]')?.textContent,
        report: window.readReturn?.(),
      }))
      await writeFile(join(out, label + '.json'), JSON.stringify(state, null, 2))
      shots.push(label)
      console.log(label, state.timer || state.report?.status || state.detail)
      return state
    }
    try {
      await page.goto('http://127.0.0.1:4176/')
      await expect(page.locator('body')).toHaveAttribute('data-flight', 'active', {
        timeout: 30000,
      })
      if (!baseline)
        await page.waitForFunction(() => performance.getEntriesByName('earth-detail').length)
      const orbit = await shot('orbit')
      expect(orbit.backend).toBe(gpu ? 'webgpu' : 'webgl2')
      if (!baseline) {
        expect(orbit.detail).toEqual([corrupt ? 'fallback' : 'baked'])
        expect(packets).toHaveLength(1)
        expect(orbit.request).toBeGreaterThan(orbit.interactive)
      }
      const panel = await openReturn(page, !!env.PHONE)
      await panel.getByRole('button', { name: 'Prepare return' }).click()
      await expect(panel).toHaveAttribute('data-phase', 'prepared', { timeout: 60000 })
      await page.route('http://127.0.0.1:4176/**', (route) => {
        late.push(route.request().url())
        return route.abort()
      })
      await panel.getByRole('button', { name: 'Transfer' }).click()
      const stage = async (name) => {
        await expect(page.locator('main')).toHaveAttribute('data-stage', name, { timeout: 550000 })
        console.log(name, await page.evaluate(() => window.readReturn().frames))
      }
      const command = (name) => page.locator('main button[data-command="' + name + '"]').click()
      await stage('ready')
      const ready = (await shot('return')).report
      if (!baseline) {
        expect(ready.committed.detail).toBe(!corrupt)
        expect(ready.mapPeak).toBeLessThanOrEqual(1048576)
        expect(ready.committed.loan.denied).toBe(0)
        if (env.COMPACT) expect(ready.mapWidth).toBe(4096)
      }
      if (!corrupt && !env.READY_ONLY) {
        for (const [action, next] of [
          ['begin', 'brake'],
          ['brake', 'approach'],
          ['approach', 'offer'],
          ['descend', 'checkpoint'],
          ['lower', 'gate'],
          ['land', 'supported'],
        ]) {
          await command(action)
          await stage(next)
          if (surface && ['offer', 'checkpoint', 'gate'].includes(next)) await shot(next)
        }
        const landed = (await shot('landed')).report.active.picture
        expect(landed.permitted).toBe(true)
        await command('sunset')
        const slider = page.getByRole('slider', { name: 'Time in sunset preview' })
        await expect(slider).toBeEnabled({ timeout: 45000 })
        const pause = page.getByRole('button', { name: 'Pause 30×' })
        if (await pause.isVisible()) await pause.click()
        const end = Number(await slider.getAttribute('max'))
        for (const [name, dt] of [
          ['gold', -510],
          ['ridge', -90],
          ...(surface ? [['crossing', 60]] : []),
          ['after', 90],
          ...(surface ? [['hidden', 200]] : []),
          ['dusk', 620],
        ]) {
          await slider.fill(String(end - 1200 + dt))
          await page.evaluate(
            () =>
              new Promise((resolve) =>
                window.requestAnimationFrame(() => window.requestAnimationFrame(() => resolve())),
              ),
          )
          await shot(name)
        }
        await page.getByRole('button', { name: 'Back to ship' }).click()
        await stage('supported')
        expect(await page.evaluate(() => window.readReturn().active.picture)).toEqual(landed)
        if (surface) {
          expect(landed.streak).toBeGreaterThanOrEqual(120)
          expect((await shot('back')).report.active.picture).toEqual(landed)
          await command('depart')
          await stage('choice')
          const lifted = (await shot('departure')).report.active.picture
          expect(lifted.generation).toBe(landed.generation)
          expect(lifted.tick).toBeGreaterThan(landed.tick)
          expect(lifted.fuel).toBeLessThan(landed.fuel)
          expect(lifted.contact.stats.padClearance).toBeGreaterThanOrEqual(5)
        }
      }
      expect(errors).toEqual([])
      expect(late).toEqual([])
    } catch (error) {
      await shot('failure')
      throw error
    } finally {
      await writeFile(
        join(out, 'receipt.json'),
        JSON.stringify({ viewport, shots, errors, late, packets }),
      )
    }
  } finally {
    await browser.close()
  }
} finally {
  await server.close()
}
