import { test } from '@playwright/test'
import { active, B, hud, log, lowDetail, silent, start } from './h'
import { audit } from './phone.probe'
test('briefing big text', async ({ browser }) => {
  for (const [w, h] of [[390, 844], [844, 390], [320, 480]] as const) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true }); const page = await ctx.newPage()
    await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => (document.documentElement.style.fontSize = '200%')))
    await page.goto('/play'); await page.getByRole('button', { name: 'Start tutorial' }).waitFor(); await page.waitForTimeout(500)
    await audit(page, `brief ${w} big`, 'body'); await ctx.close()
  }
})
test('rotate inside panels', async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })).newPage(); await start(page); await silent(page)
  for (const [item, sel] of [['New & saved flights', '.flight-menu'], ['Missions', '.mission-office'], ['Landing controls', '.landingDeck']] as const) {
    await B(page, 'Flights').click(); await B(page, item).click(); await page.locator(sel).first().waitFor(); await page.waitForTimeout(1200)
    for (const [w, h] of [[844, 390], [320, 480], [390, 844]] as const) { await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(500); await audit(page, `rot ${item} ${w}`, sel) }
    if (sel === '.landingDeck') await B(page, 'Close surface flight').click(); else await B(page, /^(Return|Back) to flight$/).click(); await page.waitForTimeout(400)
  }
  log('after', await hud(page))
})
test('failing start', async ({ browser }) => {
  for (const mode of ['503', 'abort'] as const) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true }); const page = await ctx.newPage(); await lowDetail(page)
    let n = 0; const bad = /\/assets\/(boot|view|play|autosave|core|flight)-[\w-]*\.js/
    await page.route(bad, (r) => { n++; return mode === '503' ? r.fulfill({ status: 503, body: 'x' }) : r.abort() })
    await page.goto('/play?mode=sol').catch(() => {}); await page.waitForTimeout(9000)
    log('fail ' + mode, n + ' ' + (await page.locator('body').innerText())); log('fail btn', await page.getByRole('button').allInnerTexts()); await page.screenshot({ path: `out/fail-${mode}.png` })
    await page.unroute(bad); const again = page.getByRole('button', { name: /again|retry|reload/i }).first(); if (await again.isVisible().catch(() => false)) await again.click(); else await page.reload()
    await active(page); log('recovered ' + mode, await hud(page)); await ctx.close()
  }
})
