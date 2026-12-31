import { test, type Page } from '@playwright/test'
import { testPilot } from '../tests/e2e/testPilot'
import { active, B, flightStorage, hud, log, lowDetail, silent } from './h'
const scan = async (p: Page, n: number) => { for (let i = 0; i < n; i++) { await p.locator('.scan').click(); await p.waitForTimeout(i ? 800 : 7000) } }
const aim = async (p: Page, name: string) => { await B(p, 'Select target').click(); await B(p, name).click(); await p.waitForTimeout(300) }
const panel = (p: Page) => p.getByRole('dialog', { name: 'Account & saves' })
async function flights(p: Page) { await B(p, 'Flights').click(); await B(p, 'New & saved flights').click(); await p.waitForTimeout(3000) }
test.setTimeout(220_000)
test('two devices, newer cloud, offline', async ({ browser }) => {
  const pilot = await testPilot()
  try {
    const opts = { baseURL: pilot.origin, viewport: { width: 390, height: 844 }, hasTouch: true }
    const A = await browser.newContext(opts), Bx = await browser.newContext({ ...opts, viewport: { width: 1366, height: 768 }, hasTouch: false })
    await lowDetail(A); await lowDetail(Bx)
    const a = await A.newPage(); await pilot.signIn(a); await a.waitForTimeout(4000)
    log('A entry', (await a.locator('body').innerText()).slice(0, 700)); 
    const own = a.getByRole('button', { name: /Fly on my own/ }); if (await own.isVisible().catch(() => false)) await own.click()
    await active(a); await silent(a); await scan(a, 1); await flights(a); await B(a, 'Return to flight').click(); await B(a, 'Pause').click(); await a.waitForTimeout(4000); log('A paused', await a.locator('.factor').innerText())
    const b = await Bx.newPage(); await pilot.signIn(b); await b.waitForTimeout(3000); const own2 = b.getByRole('button', { name: /Fly on my own/ }); if (await own2.isVisible().catch(() => false)) await own2.click()
    await active(b); await b.waitForTimeout(1500); log('B resumed', await hud(b)); log('B store', await flightStorage(b, 'sol', true))
    await silent(b); await b.locator('.scan').click(); await b.waitForTimeout(800); await aim(b, 'Mars'); await flights(b); log('B menu', await b.locator('.flight-menu').innerText()); await B(b, 'Return to flight').click()
    // A goes offline, earns and edits, then reconnects behind B's version.
    await b.close(); await A.setOffline(true); await aim(a, 'Moon'); await B(a, 'Resume').click(); await a.waitForTimeout(3000); await flights(a)
    log('A offline menu', await a.locator('.flight-menu').innerText()); await a.screenshot({ path: 'out/cl-a-offline.png' })
    await A.setOffline(false); await a.waitForTimeout(5000); log('A online menu', await a.locator('.flight-menu').innerText())
    await B(a, 'Account & saves').click(); await a.waitForTimeout(2500); log('A conflict', await panel(a).innerText()); await a.screenshot({ path: 'out/cl-a-conflict.png' })
    await a.setViewportSize({ width: 320, height: 480 }); await a.screenshot({ path: 'out/cl-a-conflict-320.png' }); await a.setViewportSize({ width: 390, height: 844 })
    const pick = panel(a).getByRole('button', { name: /Restore from cloud|Use cloud|Keep cloud|cloud/i }); log('A choices', await panel(a).getByRole('button').allInnerTexts())
    await pick.first().click(); await a.waitForTimeout(1500); log('A review', await panel(a).innerText()); await a.screenshot({ path: 'out/cl-a-review.png' })
    const ok = panel(a).getByRole('button', { name: /Import save|Replace/ }); if (await ok.count()) { await ok.first().click(); await a.waitForTimeout(5000) }
    log('A after', await panel(a).innerText()); log('A store', await flightStorage(a, 'sol', true))
    log('A back buttons', await a.getByRole('button').allInnerTexts())
    const back = a.getByRole('button', { name: 'Back to flights', exact: true }); await back.click(); await a.waitForTimeout(1500); log('A menu2', await a.locator('.flight-menu').innerText()); await a.screenshot({ path: 'out/cl-a-menu2.png' })
    const load = a.getByRole('button', { name: /^Load/ }).first(); await load.click(); await a.waitForTimeout(500); const d = a.getByRole('alertdialog'); if (await d.isVisible()) { log('A load review', await d.innerText()); await d.getByRole('button').last().click() }
    await a.waitForTimeout(4000); await active(a); await a.waitForTimeout(2000); log('A loaded', await hud(a) + ' target=' + await a.locator('.choose .name').innerText())
  } finally { await pilot.close() }
})
