/* global document, window */
import { URL } from 'node:url'
import { chromium, expect } from '@playwright/test'
import { preview } from 'vite'
import { mkdir, writeFile } from 'node:fs/promises'
import { env } from 'node:process'
import { join } from 'node:path'
import { previewHeaders } from '../../tools/server-policy.ts'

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
    for (const mobile of [false, true]) {
      const label = mobile ? 'touch' : 'desktop'
      const page = await browser.newPage({
        viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 720 },
        hasTouch: mobile,
        isMobile: mobile,
      })
      const errors = []
      const requests = []
      page.on('pageerror', (e) => errors.push(e.message))
      page.on('request', (r) => {
        const path = new URL(r.url()).pathname
        if (/approach.bin|contact-|forecast-/.test(path)) requests.push(path)
      })
      const button = (name) => page.getByRole('button', { name, exact: true })
      const press = (name) => (mobile ? button(name).tap() : button(name).click())
      const panel = page.locator('#return-transfer')
      const phase = (value) =>
        expect(panel).toHaveAttribute('data-phase', value, { timeout: 60000 })
      async function shot(name) {
        const path = join(out, label + '-' + name)
        await page.screenshot({ path: path + '.png' })
        const state = await page.evaluate(() => {
          const rect = (el) => el?.getBoundingClientRect().toJSON()
          const panel = document.querySelector('#return-transfer')
          return {
            text: document.body.innerText,
            panel: rect(panel),
            focus: document.activeElement?.textContent?.slice(0, 80),
            targets: Array.from(document.querySelectorAll('button,summary'))
              .filter((b) => b.offsetWidth)
              .map((b) => {
                const box = rect(b)
                const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
                return [b.ariaLabel || b.textContent, box, b.contains(hit)]
              }),
          }
        })
        await writeFile(path + '.json', JSON.stringify({ errors, requests, state }, null, 2))
      }
      try {
        await page.goto('http://127.0.0.1:4175/play?mode=sol' + (mobile ? '#flights' : ''))
        const canvas = page.locator('#space')
        await expect(canvas).toHaveAttribute('data-backend', 'webgl2', { timeout: 60000 })
        if (mobile) {
          await expect(button('New & saved flights')).toBeVisible()
          await shot('flights')
          await press('Earth Return')
          await phase('offer')
          await shot('offer')
          await press('Back')
          await expect(canvas).toBeFocused()
          await expect(page.locator('.factor')).toHaveText('Paused')
          await page.keyboard.press('Escape')
          await expect(page.locator('.factor')).toHaveText('1×')
          await page.keyboard.press('p')
          await expect(page.locator('.flight')).toContainText(/prograde/i)
          await press('Flights')
          await press('Earth Return')
          await phase('unavailable')
          await shot('unavailable')
          await press('Fresh orbit')
          await phase('restart')
          await press('Start Earth Exploration')
          await phase('offer')
          await expect(page.locator('.factor')).toHaveText('Paused')
          await expect(page).toHaveURL('http://127.0.0.1:4175/play')
          await shot('fresh')
        } else {
          await press('Flights')
          await press('Earth Return')
          await phase('offer')
          await shot('offer')
          await press('Back')
          await page.keyboard.press('Escape')
          await expect(page.locator('.factor')).toHaveText('1×')
          await page.keyboard.down('Space')
          await expect(page.locator('.thrust')).toHaveText('100%')
          await expect(page.locator('.mass')).not.toHaveText('18000 kg')
          await page.keyboard.up('Space')
          await expect(page.locator('.thrust')).toHaveText('0%')
          await page.keyboard.press('Escape')
          await expect(page.locator('.factor')).toHaveText('Paused')
          await expect(panel).toBeHidden()
          await press('Flights')
          await press('Earth Return')
          await phase('offer')
          const fuel = await page.locator('.fuel').innerText()
          await shot('paid')
          let release
          const hold = new Promise((resolve) => {
            release = resolve
          })
          let count = 0
          await page.route('**/approach.bin', async (route) => {
            count++
            if (count === 1) await hold
            if (count === 2) await route.fulfill({ status: 404, body: '' })
            else await route.continue().catch(() => {})
          })
          await press('Prepare return')
          await expect.poll(() => count).toBe(1)
          await press('Cancel')
          release()
          await expect(canvas).toBeFocused()
          await press('Flights')
          await press('Earth Return')
          await press('Prepare return')
          await phase('refused')
          await shot('retry')
          const day = '**/worlds/earth/day-8192.webp'
          let withheld = 0
          await page.route(day, (route) => {
            withheld++
            return route.fulfill({ status: 404, body: '' })
          })
          await press('Try again')
          // Do not mistake the earlier terrain refusal for this attempt.
          await expect.poll(() => withheld, { timeout: 60000 }).toBe(1)
          await phase('refused')
          await expect(canvas).toBeVisible()
          await expect(page.locator('.fuel')).toHaveText(fuel)
          await page.unroute(day)
          await press('Try again')
          await phase('prepared')
          await expect(page.locator('.fuel')).toHaveText(fuel)
          await shot('ready')
          expect(requests.filter((p) => p.includes('contact-'))).toHaveLength(1)
          const late = []
          await page.route('http://127.0.0.1:4175/**', (route) => {
            late.push(route.request().url())
            return route.abort()
          })
          await press('Transfer')
          await expect(page.locator('main')).toHaveAttribute('data-stage', 'ready', {
            timeout: 60000,
          })
          await expect(canvas).toHaveCount(0)
          const opening = await page.evaluate(() => window.readReturn().active.picture)
          expect(opening.fuel).toBeLessThan(18000)
          expect(fuel).toMatch(new RegExp('\\b' + Math.round(opening.fuel) + ' kg\\b'))
          expect(count).toBe(4)
          expect(late).toEqual([])
          await shot('entry')
          await page.locator('button[data-command="abort"]').click()
          await expect(page.locator('main')).toHaveAttribute('data-stage', 'closed')
          const ledger = await page.evaluate(() => window.readReturn().requests)
          expect(ledger).toEqual([{ action: 'abort', tick: opening.tick, time: opening.time }])
          await expect(button('Restart')).toBeEnabled()
        }
        expect(errors).toEqual([])
      } catch (error) {
        await shot('failure')
        throw error
      } finally {
        await page.close()
      }
    }
  } finally {
    await browser.close()
  }
} finally {
  await server.close()
}
