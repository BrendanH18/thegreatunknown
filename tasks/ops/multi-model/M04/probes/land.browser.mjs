import { start } from './lib.mjs'
const [body, lat, lon] = process.argv.slice(2)
const { browser, page, adv, text, hud, key } = await start(`/play?seed=1&body=${body}&lat=${lat}&lon=${lon}`, { width: 900, height: 600 })
const say = (k, v) => console.log(body, k, '::', String(v).slice(0, 700))
const deck = () => text('.landingDeck:not([hidden])')
const click = async (n) => { const ok = await page.evaluate((n) => { const b = [...document.querySelectorAll('button')].find((b) => b.offsetParent && !b.disabled && ((b.ariaLabel || '') === n || b.innerText.trim().replace(/\s+/g, ' ') === n || b.innerText.trim().startsWith(n))); b?.click(); return !!b }, n); if (!ok) say('NOBUTTON', n); await page.waitForTimeout(250); await adv(16); return ok }
await adv(120); say('HOVER deck', await deck())

const vis = async () => await page.evaluate(() => [...document.querySelectorAll('.flight, .mission, .guidance')].filter((e) => e.offsetParent).map((e) => e.innerText.replace(/\s*\n\s*/g, ' | ')).join(' ## '))
await click('Settle −0.5'); await adv(6000, '.landingDeck .ldStatus', 'Landed'); await adv(400); say('LANDED deck', await deck())
await click('Close surface flight'); await adv(30); say('LANDED hud', await vis()); await page.screenshot({ path: `/home/user/m04/landed-${body}.png` })
await page.locator('#space').focus()
for (const k of ['m', 'n', 'y']) { await key(k); await page.waitForTimeout(400); await adv(100); say('LANDED ' + k, (await text('dialog[open]')).slice(0, 640)); await key('Escape'); await adv(10) }
for (let i = 0; i < 4; i++) await key(']')
await adv(60); say('LANDED warp', await vis())
await browser.close()
