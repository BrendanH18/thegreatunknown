// Fly out of a sphere of influence: read HUD, planner, chart and autopilot on a hyperbolic path, then in the next frame.
import { start } from './lib.mjs'
const [body, dv, url] = process.argv.slice(2)
const { browser, page, adv, text, hud, key } = await start(url ?? `/play?seed=1&body=${body}`, { width: 900, height: 600 })
const say = (k, v) => console.log(body, k, '::', String(v).slice(0, 620))
const vis = () => page.evaluate(() => [...document.querySelectorAll('.flight, .mission, .guidance')].filter((e) => e.offsetParent).map((e) => e.innerText.replace(/\s*\n\s*/g, ' | ')).join(' ## ') + ' ## x' + document.querySelector('.factor')?.textContent)
const chart = page.locator('dialog.tgu-orbit[open]')
const open = async (k) => { await page.locator('#space').focus(); await key(k); await page.waitForTimeout(400); await adv(150) }
const shut = async () => { await key('Escape'); await adv(5) }
await adv(60); say('HUD', await vis())
await open('m')
await chart.locator('[name=time]').fill('95'); await chart.locator('[name=prograde]').fill(dv); await chart.locator('.apply').click()
await adv(300, '.forecast', 'ready'); say('PLAN', (await chart.locator('.orbitNotes').innerText()).replace(/\n/g, ' | ') + ' // ' + (await chart.locator('.forecast').innerText()) + ' // ' + (await chart.locator('.budget').innerText()))
await chart.locator('.execute').click()
await adv(16000, '.objectiveText', 'complete'); say('BURNT', await vis())
await open('m'); say('PLAN after', (await text('dialog[open]')).slice(0, 560)); await shut()
await open('y'); say('AUTO after', (await text('dialog[open]')).slice(0, 560)); await shut()
await page.locator('#space').focus()
for (let i = 0; i < 7; i++) await key(']')
await adv(20); say('WARP', await vis())
const name = (await page.locator('.flight .state small').first().textContent())
for (let i = 0; i < 40; i++) { await adv(240, '.objectiveText', 'approach'); const n = await page.locator('.flight .state small').first().textContent(); if (n !== name) break; if ((await page.locator('.factor').textContent()) === '1×') { say('SLOW', await vis()); for (let j = 0; j < 7; j++) await key(']') } }
say('CROSSED', await vis())
await open('m'); say('PLAN crossed', (await text('dialog[open]')).slice(0, 560)); await shut()
await open('y'); say('AUTO crossed', (await text('dialog[open]')).slice(0, 560)); await shut()
await browser.close()
