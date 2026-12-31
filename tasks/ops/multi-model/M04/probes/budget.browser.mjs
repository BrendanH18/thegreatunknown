// Player path: open the Orbit planner, type the Δv the budget line shows, add the burn, Execute.
import { chromium } from '@playwright/test'
import { readFileSync } from 'node:fs'
const src = readFileSync('tests/lunar/clock.ts', 'utf8')
const [value, tplus = '600', url = '/play?mode=sol'] = process.argv.slice(2)
const b = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const page = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage()
page.on('pageerror', (e) => console.log('PAGEERROR', e.message))
await page.addInitScript(() => localStorage.setItem('thegreatunknown.settings.v1', JSON.stringify({ preset: 'low', scale: 0.5 })))
const ts = (await import('typescript')).default
await page.addInitScript(ts.transpile(src.replace(/import type.*\n/, '').replace(/export async function advance[\s\S]*$/, '').replace(/declare global[\s\S]*?\n}\n/, '').replace('export ', '') + '\ninstallClock()', { target: 99 }))
const adv = async (n, sel = '', m = '') => { await page.evaluate(([n, s, m]) => window.lunarClock.schedule(n, s, m), [n, sel, m]); await page.waitForFunction(() => !window.lunarClock.snapshot().remaining, null, { timeout: 200000 }) }
await page.goto('http://127.0.0.1:4173' + url)
await page.waitForFunction(() => document.body.dataset.flight === 'active', null, { timeout: 60000 })
const hud = () => page.evaluate(() => { const t = (s) => document.querySelector(s)?.textContent; return { log: t('.objectiveText'), warp: t('.factor'), fuel: t('.mass'), reserve: t('.reserve'), guidance: document.querySelector('.guidance')?.innerText?.replace(/\n/g, ' | ') } })
const skip = page.getByRole('button', { name: /Skip/ }); if (await skip.count()) await skip.first().click().catch(() => {})
await adv(30)
await page.locator('#space').focus()
await page.keyboard.press('m')
const chart = page.getByRole('dialog', { name: 'Orbit planner' })
await chart.waitFor()
await adv(120, '.forecast', 'ready')
console.log('budget line', await chart.locator('.budget').textContent())
await chart.locator('[name=time]').fill(tplus)
const pro = chart.locator('[name=prograde]')
if (value === 'slider') { const s = chart.locator('[aria-label="Adjust prograde"]'); await s.focus(); await page.keyboard.press('End') } else await pro.fill(value)
console.log('prograde', await pro.inputValue(), '|', await chart.locator('.budget').textContent(), '|', await chart.locator('.validation').textContent())
await chart.locator('.apply').click()
await adv(400, '.forecast', 'ready')
console.log('forecast', await chart.locator('.forecast').textContent(), '| execute', await chart.locator('.execute').textContent(), await chart.locator('.execute').isEnabled())
await chart.locator('.execute').click()
await adv(10)
let prev = ''
for (let i = 0; i < 90; i++) {
  const h = await hud(), s = JSON.stringify(h)
  if (s !== prev) console.log(i, s)
  prev = s
  if (/remaining/.test(h.log ?? '')) break
  await adv(60)
}
await page.screenshot({ path: `/home/user/m04/fail-${value}-${tplus}.png` })
await page.keyboard.press('m'); await chart.waitFor(); await adv(200, '.forecast', 'ready')
console.log('after', await chart.locator('.budget').textContent(), '|', await chart.locator('.forecast').textContent(), '| execute', await chart.locator('.execute').isEnabled(), await chart.locator('.validation').textContent())
console.log('EDITOR', (await chart.locator('aside').innerText()).replace(/\n+/g, ' | ').slice(0, 700))
await page.screenshot({ path: `/home/user/m04/after-${value}-${tplus}.png` })
await b.close()
