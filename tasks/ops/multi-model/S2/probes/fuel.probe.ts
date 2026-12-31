import { test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { active, B, flightStorage, hud, log, silent, start } from './h'
const office = (p: Page) => p.locator('.mission-office')
type Snap = { ship: Record<string, unknown> & { fuel: number }; [k: string]: unknown }
type Rec = { record: { voyage: { snapshot: Snap }; missions: { active: unknown; reports: unknown[] }; [k: string]: unknown } }
const base = async (browser: import('@playwright/test').Browser, w: number, h: number, edit: (r: Rec) => void) => {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: w < 1000 }); const page = await ctx.newPage()
  await start(page); await silent(page); await page.locator('.scan').click(); await page.waitForTimeout(6000)
  await B(page, 'Flights').click(); await B(page, 'New & saved flights').click(); const dl = page.waitForEvent('download'); await page.getByRole('button', { name: /^Export/ }).first().click()
  const file = JSON.parse(readFileSync(await (await dl).path(), 'utf8')) as Rec
  log('snapshot', JSON.stringify(file.record.voyage.snapshot).slice(0, 900)); log('keys', Object.keys(file.record)); edit(file)
  await B(page, 'Import & restore').click(); await page.locator('.flight-cloud input[type=file]').setInputFiles({ name: 'f.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) })
  await B(page, 'Replace local save').click(); await page.waitForTimeout(2500); log('import', await page.locator('.transfer-message').innerText())
  await page.keyboard.press('Escape'); await B(page, 'Load Exploration · Earth').click(); await page.waitForTimeout(600)
  const go = page.getByRole('button', { name: 'Load flight' }); if (await go.isVisible().catch(() => false)) await go.click()
  await page.waitForTimeout(3000); await active(page); await page.waitForTimeout(2000)
  return page
}
const board = async (p: Page, k: string) => { await B(p, 'Flights').click(); await B(p, 'Missions').click(); await office(p).waitFor(); await p.waitForTimeout(500); log(k + ' office', (await office(p).innerText()).slice(0, 900)); await p.screenshot({ path: `out/fu-${k.replace(/ /g, '-')}.png` }) }
const back = async (p: Page) => { await B(p, /^(Return|Back) to flight$/).click(); await p.waitForTimeout(500) }
test('refuel then dock 390', async ({ browser }) => {
  const p = await base(browser, 390, 844, (r) => { r.record.voyage.snapshot.ship.fuel = 700 })
  log('low hud', await hud(p)); await board(p, 'low'); await office(p).locator('.choices button').filter({ hasText: 'Sea trials' }).first().click(); log('low brief', (await office(p).innerText()).slice(0, 900))
  await B(p, 'Accept mission').click(); await back(p); log('low accepted', await hud(p))
  await B(p, 'Flights').click(); await B(p, 'Space stations').click(); await p.waitForTimeout(800); log('port', await p.locator('body').innerText().then((s) => s.slice(0, 1500)))
  await B(p, 'Guided approach').click(); await B(p, 'Pace').click(); await B(p, 'Pace').click()
  const cap = B(p, 'Capture'); for (let i = 0; i < 100 && !(await cap.isEnabled()); i++) await p.waitForTimeout(1000)
  await cap.click(); await p.waitForTimeout(1500); await B(p, 'Service ship').click(); await p.waitForTimeout(2500); log('serviced', await flightStorage(p, 'sol')); await p.screenshot({ path: 'out/fu-serviced.png' })
  await B(p, 'Depart').click(); await p.waitForTimeout(3000); await p.screenshot({ path: 'out/fu-departed.png' })
  const c = p.getByRole('button', { name: /Close/ }).first(); if (await c.isVisible().catch(() => false)) await c.click(); await p.waitForTimeout(800); log('after hud', await hud(p)); await board(p, 'after')
  const f = B(p, 'File report'); if (await f.isVisible().catch(() => false)) { await f.click(); await p.waitForTimeout(500); log('filed', (await office(p).innerText()).slice(0, 300)) }
})
for (const fuel of [600, 2500, 3700])
  test(`moon field ${fuel}`, async ({ browser }) => {
    const p = await base(browser, 390, 844, (r) => {
      const s = r.record.voyage.snapshot; const rad = 1737400 + 120e3, v = Math.sqrt(4.9028e12 / rad)
      const ship = s.ship as Record<string, unknown>; ship.fuel = fuel; ship.position = { x: rad, y: 0, z: 0 }; ship.velocity = { x: 0, y: v, z: 0 }
      for (const k of ['frameId', 'parentId', 'frame', 'dominantId']) { if (k in ship) ship[k] = 'moon'; if (k in s && typeof s[k] === 'string') s[k] = 'moon' } s.targetId = 'moon'
    })
    log(fuel + ' hud', await hud(p)); await p.locator('.scan').click(); await p.waitForTimeout(1000); await board(p, 'moon ' + fuel)
    const it = office(p).locator('.choices button').filter({ hasText: 'Ground truth' }).first(); if (await it.isVisible()) { await it.click(); await p.waitForTimeout(300); log(fuel + ' brief', (await office(p).innerText()).slice(0, 1200)); const a = B(p, 'Accept mission'); if (await a.isEnabled()) { await a.click(); await p.waitForTimeout(400) } log(fuel + ' accepted', (await office(p).innerText()).slice(0, 900)); await p.screenshot({ path: `out/fu-moon-${fuel}-b.png` }) }
    await back(p); log(fuel + ' hud after', await hud(p))
    await B(p, 'Flights').click(); await B(p, 'Landing controls').click(); await p.locator('.landingDeck').waitFor({ timeout: 60000 }); await p.waitForTimeout(3000)
    log(fuel + ' deck', await p.locator('.landingDeck').innerText()); log(fuel + ' deck hud', await hud(p)); await p.screenshot({ path: `out/fu-moon-${fuel}-deck.png` })
    await p.locator('.landingDeck').getByRole('button', { name: /^Auto/ }).click(); await p.waitForTimeout(500); log(fuel + ' auto', await p.locator('.landingDeck').innerText())
    const d = p.locator('.landingDeck').getByRole('button', { name: 'Approach', exact: true }).first(); log(fuel + ' descend enabled', await d.isEnabled()); if (await d.isEnabled()) { await d.click(); await p.waitForTimeout(4000) } log(fuel + ' after descend', await p.locator('.landingDeck').innerText()); await p.screenshot({ path: `out/fu-moon-${fuel}-descend.png` })
  })
