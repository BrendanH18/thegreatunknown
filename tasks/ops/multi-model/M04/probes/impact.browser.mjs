// Moon Sandbox orbit: burn retrograde until periapsis is below ground, then hold the warp button down to its limit.
import { start } from './lib.mjs'
const [dv = '-560', body = 'moon', presses = '6'] = process.argv.slice(2)
const { browser, page, adv, text, key } = await start(`/play?seed=1&body=${body}`, { width: 900, height: 600 })
const say = (k, v) => console.log(k, '::', String(v).slice(0, 420))
const vis = () => page.evaluate(() => [...document.querySelectorAll('.flight, .mission')].filter((e) => e.offsetParent).map((e) => e.innerText.replace(/\s*\n\s*/g, ' | ')).join(' ## ') + ' ## ' + document.querySelector('.factor')?.textContent + (document.querySelector('dialog[open]') ? ' DIALOG ' + document.querySelector('dialog[open]').innerText.replace(/\s*\n\s*/g, ' | ') : ''))
await adv(30)
await page.locator('#space').focus(); await key('m'); const chart = page.locator('dialog.tgu-orbit[open]'); await chart.waitFor(); await adv(100, '.forecast', 'ready')
await chart.locator('[name=time]').fill('62'); await chart.locator('[name=prograde]').fill(dv); await chart.locator('.apply').click(); await adv(200, '.forecast', 'ready')
say('FORECAST', await chart.locator('.forecast').innerText() + ' | ' + await chart.locator('.route').innerText())
await chart.locator('.execute').click(); await adv(12000, '.objectiveText', 'complete'); await adv(300); say('AFTER BURN', await vis())
await page.locator('#space').focus()
for (let i = 0; i < Number(presses); i++) { await key(']'); await adv(8) }
let prev = ''
for (let i = 0; i < 400; i++) { await adv(2).catch(() => {}); const v = await vis(); if (v !== prev && (i % 12 === 0 || /ended|impact/i.test(v.split('DIALOG')[1] ?? ''))) say(i, v); prev = v; if (/Flight ended/.test(v)) break }
say('END', await vis())
await page.screenshot({ path: `/home/user/m04/impact-${body}.png` })
await browser.close()
