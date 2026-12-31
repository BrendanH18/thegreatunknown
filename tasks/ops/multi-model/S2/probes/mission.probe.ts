import { test, type Page } from '@playwright/test'
const advance = (p: Page, n: number) => p.waitForTimeout(Math.min(4000, n * 16))
import { active, B, flightStorage, hud, log, silent, start } from './h'
const office = (p: Page) => p.locator('.mission-office')
async function board(p: Page) { await B(p, 'Flights').click(); await B(p, 'Missions').click(); await office(p).waitFor(); await p.waitForTimeout(400) }
const btns = async (p: Page) => (await p.getByRole('button').allInnerTexts()).map((s) => s.replace(/\s+/g, ' ')).filter(Boolean)
for (const [w, h] of [[1366, 768], [390, 844]] as const)
  test(`refit mission ${w}`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: w < 1000 })
    let page = await ctx.newPage(); await start(page); await silent(page); await advance(page, 60)
    await board(page); await office(page).locator('.choices button').filter({ hasText: 'Sea trials' }).first().click(); await B(page, 'Accept mission').click(); await B(page, 'Back to flight').click(); await advance(page, 30)
    log(w + ' hud', await hud(page))
    await B(page, 'Flights').click(); await B(page, 'Space stations').click(); await B(page, 'Guided approach').click()
    const cap = page.getByRole('button', { name: /^Capture/ }); await B(page, 'Pace').click(); await B(page, 'Pace').click()
    for (let i = 0; i < 230 && !(await cap.isEnabled()); i++) await page.waitForTimeout(1000)
    await page.screenshot({ path: `out/ms-${w}-approach.png` }); await cap.click(); await advance(page, 400); await page.screenshot({ path: `out/ms-${w}-docked.png` }); log(w + ' docked', await btns(page))
    const s = await flightStorage(page, 'sol'); log(w + ' store', { berth: s?.slot.berth, fuel: s?.slot.fuel })
    await page.close(); page = await ctx.newPage(); await page.goto('/play'); await active(page); await page.waitForTimeout(2000); await advance(page, 60)
    log(w + ' reopened docked', await btns(page)); log(w + ' reopened hud', await hud(page)); await page.screenshot({ path: `out/ms-${w}-redock.png` })
    const fit = page.getByRole('button', { name: /Relay|Fit/ }); log(w + ' fits', await fit.allInnerTexts()); await fit.last().click(); await advance(page, 60); log(w + ' fitted', await btns(page))
    await page.getByRole('button', { name: /^Depart|^Release/ }).first().click(); await advance(page, 300); log(w + ' departed', await btns(page)); await page.screenshot({ path: `out/ms-${w}-depart.png` })
    const close = page.getByRole('button', { name: /^Close station/ }); if (await close.isVisible().catch(() => false)) await close.click(); await advance(page, 60); log(w + ' free', await hud(page))
    await board(page); log(w + ' active', (await office(page).innerText()).slice(0, 500)); await B(page, 'File report').click(); await page.waitForTimeout(300); log(w + ' filed', (await office(page).innerText()).slice(0, 260))
  })
