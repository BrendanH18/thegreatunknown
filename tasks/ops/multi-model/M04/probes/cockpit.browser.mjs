import { start } from './lib.mjs'
const { browser, page, adv, text, key } = await start('/play?seed=1&body=moon&lat=15&lon=112')
await adv(120)
await page.locator('#space').focus(); for (let i = 0; i < 4 && !/Cockpit/i.test(await page.evaluate(() => document.querySelector('.cycleView')?.innerText)); i++) { await key('v'); await adv(20) }
await page.waitForTimeout(800)
console.log('HUD', await page.evaluate(() => document.querySelector('.thrust')?.textContent)); console.log(await page.evaluate(() => document.querySelector('.cycleView')?.innerText), (await text('.landingDeck:not([hidden])')).slice(0, 260))
await page.screenshot({ path: '/home/user/m04/cockpit.png' })
await browser.close()
