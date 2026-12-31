import { chromium } from '@playwright/test'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
const src = readFileSync('tests/lunar/clock.ts', 'utf8')
const clock = ts.transpile(src.replace(/import type.*\n/, '').replace(/declare global[\s\S]*?\n}\n/, '').replace(/export async function advance[\s\S]*$/, '').replace('export ', '') + '\ninstallClock()', { target: 99 })
export async function start(url, view = { width: 1280, height: 800 }) {
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
  const page = await (await browser.newContext({ viewport: view })).newPage()
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message))
  await page.addInitScript(() => { if (!localStorage.getItem('thegreatunknown.settings.v1')) localStorage.setItem('thegreatunknown.settings.v1', JSON.stringify({ preset: 'low', scale: 0.5 })) })
  await page.addInitScript(clock)
  await page.goto('http://127.0.0.1:4173' + url)
  await page.waitForFunction(() => document.body.dataset.flight === 'active', null, { timeout: 90000 })
  const adv = async (n, sel = '', m = '') => {
    await page.evaluate(([n, s, m]) => window.lunarClock.schedule(n, s, m), [n, sel, m])
    await page.waitForFunction(() => !window.lunarClock.snapshot().remaining || document.body.dataset.flight !== 'active', null, { timeout: 280000 })
  }
  const text = (s) => page.evaluate((s) => document.querySelector(s)?.innerText?.replace(/\s*\n\s*/g, ' | ') ?? null, s)
  const hud = () => page.evaluate(() => { const t = (s) => document.querySelector(s)?.textContent?.trim(); return [t('.state'), t('.altLabel'), t('.alt'), t('.speed'), t('.mass'), t('.reserve'), t('.thrust'), t('.factor'), t('.name'), 'LOG ' + t('.objectiveText')].join(' ; ') })
  return { browser, page, adv, text, hud, key: (k) => page.keyboard.press(k) }
}
