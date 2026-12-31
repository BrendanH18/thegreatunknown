import { test, type Page } from '@playwright/test'
import { active, B, hud, log, lowDetail, silent } from './h'
async function slow(page: Page, kbit: number, latency = 400) {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Network.enable')
  return (k: number, offline = false) => cdp.send('Network.emulateNetworkConditions', { offline, latency, downloadThroughput: (k * 1000) / 8, uploadThroughput: (k * 1000) / 8 }).then(() => k)
}
test('slow start', async ({ page }) => {
  await lowDetail(page); const set = await slow(page, 0); await set(1500)
  const t0 = Date.now(); await page.goto('/play?mode=sol', { waitUntil: 'commit' })
  let last = ''
  while (Date.now() - t0 < 200_000) {
    const s = (await page.locator('body').getAttribute('data-flight').catch(() => '')) ?? ''
    const text = s === 'active' ? 'ACTIVE' : (await page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 260)
    if (text !== last) { log('start ' + Math.round((Date.now() - t0) / 1000) + 's', text); last = text }
    if (s === 'active') break
    await page.waitForTimeout(500)
  }
})
test('landing fails then recovers', async ({ page }) => {
  await lowDetail(page); await page.goto('/play?mode=sol'); await active(page); await silent(page)
  const set = await slow(page, 0); await set(1, true)
  await page.waitForTimeout(500)
  for (const item of ['Landing controls', 'Missions', 'Space stations', 'Upgrades']) {
    await B(page, 'Flights').click(); await B(page, item).click(); await page.waitForTimeout(2500)
    log('offline ' + item, await hud(page)); await page.screenshot({ path: `out/net-${item.replace(/\W/g, '')}.png` })
    await page.keyboard.press('Escape'); await page.waitForTimeout(500)
    log('factor', await page.locator('.factor').innerText()); if ((await page.locator('.factor').innerText()) === 'Paused') await page.keyboard.press('Escape')
  }
  await set(1500)
  for (const item of ['Landing controls', 'Missions']) {
    await B(page, 'Flights').click(); await B(page, item).click(); await page.waitForTimeout(6000)
    log('online ' + item, await hud(page) + ' office=' + (await page.locator('.mission-office').isVisible().catch(() => false)) + ' deck=' + (await page.locator('.landingDeck').isVisible().catch(() => false)))
    await page.screenshot({ path: `out/net-online-${item.replace(/\W/g, '')}.png` }); await page.keyboard.press('Escape'); await page.waitForTimeout(400)
  }
})
test('first landing offline link', async ({ page }) => {
  await lowDetail(page); const set = await slow(page, 0); await set(800)
  const t0 = Date.now(); await page.goto('/play?seed=1&body=moon&lat=15&lon=112', { waitUntil: 'commit' })
  let last = ''
  while (Date.now() - t0 < 210_000) {
    const s = (await page.locator('body').getAttribute('data-flight').catch(() => '')) ?? ''
    const text = s === 'active' ? 'ACTIVE ' + (await hud(page)) : (await page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 260)
    if (text !== last) { log('moon ' + Math.round((Date.now() - t0) / 1000) + 's', text); last = text }
    if (s === 'active') break
    await page.waitForTimeout(700)
  }
  await page.screenshot({ path: 'out/net-moon.png' })
})
test('earth return slow with rewards', async ({ page }) => {
  await lowDetail(page); await page.goto('/play'); await page.waitForTimeout(3000)
  const s = page.getByRole('button', { name: 'Start tutorial' }); if (await s.isVisible()) await s.click(); await active(page)
  await page.locator('.scan').click(); await page.waitForTimeout(7000)
  const set = await slow(page, 0); await set(700)
  await page.locator('.pause').click()
  await B(page, 'Flights').click(); log('menu', await page.locator('dialog.picker').innerText())
  await page.locator('dialog.picker button').filter({ hasText: 'Return' }).first().click(); await page.waitForTimeout(800)
  const panel = page.locator('dialog[open][data-phase]'); log('return', await panel.innerText())
  await B(page, 'Prepare return').click(); const t0 = Date.now(); let last = ''
  while (Date.now() - t0 < 150_000) { const x = (await panel.getAttribute('data-phase')) + ' ' + (await panel.innerText()).replace(/\s+/g, ' '); if (x !== last) { log('ret ' + Math.round((Date.now() - t0) / 1000), x); last = x } if (/^prepared|^refused/.test(x)) break; await page.waitForTimeout(500) }
  await page.screenshot({ path: 'out/net-return.png' })
})
