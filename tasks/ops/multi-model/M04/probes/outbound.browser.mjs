// Outbound on an escape whose periapsis lies below ground: what does the Autopilot heading say?
import { start } from './lib.mjs'
const { browser, page, adv, text, key } = await start('/play?seed=1&body=moon', { width: 900, height: 600 })
await adv(30)
await page.locator('#space').focus(); await key('m'); const chart = page.locator('dialog.tgu-orbit[open]'); await chart.waitFor(); await adv(100, '.forecast', 'ready')
await chart.locator('[name=time]').fill('130'); await chart.locator('[name=prograde]').fill('-850'); await chart.locator('[name=radial]').fill('1500'); await chart.locator('.apply').click(); await adv(300, '.forecast', 'ready')
console.log('FORECAST', await chart.locator('.forecast').innerText(), '|', await chart.locator('.route').innerText())
await chart.locator('.execute').click(); await adv(16000, '.objectiveText', 'complete')
console.log('HUD', (await text('.flight')), await text('.mission'))
await page.locator('#space').focus(); await key('y'); await page.waitForTimeout(300); await adv(60)
console.log('AUTO', (await text('dialog[open]')).slice(0, 700))
await page.screenshot({ path: '/home/user/m04/outbound.png' })
await browser.close()
