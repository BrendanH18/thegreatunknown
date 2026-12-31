import { test } from '@playwright/test'
import { active, B, hud, log, silent, start } from './h'
for (const [w, h] of [[390, 844], [844, 390]] as const) test(`objective after load ${w}`, async ({ browser }) => {
  const p = await (await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true })).newPage(); await start(p); await silent(p); await p.locator('.scan').click(); await p.waitForTimeout(6000)
  await p.goto('/play'); await active(p); const t = Date.now()
  for (let i = 0; i < 9; i++) { log(`${w} t${((Date.now() - t) / 1000).toFixed(1)}`, (await hud(p)).slice(0, 120) + ' cls=' + await p.evaluate(() => document.body.className + ' | dlg=' + [...document.querySelectorAll('[role=dialog],[role=alertdialog]')].filter((e) => e.getClientRects().length).map((e) => e.getAttribute('aria-label')).join())); if (i === 0) await p.screenshot({ path: `out/blank-${w}.png` }); await p.waitForTimeout(900) }
  await B(p, 'Flights').click(); await B(p, 'New & saved flights').click(); await B(p, 'Load Exploration · Earth').click().catch(() => {}); await p.waitForTimeout(500); const g = B(p, 'Load flight'); if (await g.isVisible().catch(() => false)) await g.click()
  for (let i = 0; i < 9; i++) { log(`${w} load${i}`, (await hud(p)).slice(0, 120) + ' flight=' + await p.locator('body').getAttribute('data-flight').catch(() => 'nav')); await p.waitForTimeout(900) }
  await p.screenshot({ path: `out/blank-${w}-load.png` })
})
