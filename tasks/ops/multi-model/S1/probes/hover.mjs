// Autopilot's own hover on a phone: Execute, Photograph, Add burn, then climb to orbit from the panel.
import { start, wait, brief } from './lib.mjs'
const [engine = 'webkit', size = '320x568'] = process.argv.slice(2); const [width, height] = size.split('x').map(Number); const tag = engine + size
const w = await start({ url: '/play?seed=1&body=moon&lat=15&lon=112', engine, phone: width < 700, size: { width, height }, clock: true }); const { page } = w
const RE = /(Autopilot is|Landing controls are|Cut landing|Disengage the)[^\n]*/
const see = async (name) => { const out = await page.evaluate((src) => [...document.querySelectorAll('body *')].flatMap((n) => { const m = [...n.childNodes].filter((c) => c.nodeType === 3).map((c) => c.data).join(' ').match(new RegExp(src)); if (!m || !n.getClientRects().length || getComputedStyle(n).visibility === 'hidden') return []; const g = document.createRange(); g.selectNodeContents(n); const b = g.getBoundingClientRect(); return [`"${m[0]}" .${n.className || n.tagName} ${[b.left, b.top, b.right, b.bottom].map(Math.round)} inView=${b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight}`] }), RE.source); console.log(tag, name, '->', out.join(' // ') || 'none: ' + brief(await w.s()).slice(0, 260)); await w.shot(`hover-${name}-${tag}`) }
const key = async (k) => { await page.evaluate(() => document.querySelector('#space').focus()); await page.keyboard.press(k); await wait(600) }
const engage = async (program, field) => { await key('y'); await page.locator(`[name=autopilot-program][value=${program}]`).click({ force: true }); await wait(200); if (field) await page.locator(`[data-program="${program}"] input[type=number]`).fill(field); await page.waitForFunction(() => { const b = document.querySelector('.engage'); return b && !b.disabled }, null, { timeout: 30000 }); await page.locator('.engage').click(); await wait(300); await w.go(16); console.log(tag, 'engage', program, '->', brief(await w.s()).slice(0, 260)); if (await page.locator('dialog[open]').count()) await page.keyboard.press('Escape') }
try {
  await w.active(); await w.go(30)
  await key('Enter'); await w.go(8); await see('execute-deck-open')
  await page.locator('.landingDeck:visible .ldCut').click(); await w.go(4); await page.locator('.landingDeck:visible .ldClose').click(); await engage('descend', '500')
  for (let i = 0; i < 40 && !/Hover \d/.test((await w.s()).guide ?? ''); i++) await w.go(240); console.log(tag, 'AT', brief(await w.s()).slice(0, 260)); await w.go(120)
  await key('Enter'); await w.go(8); await see('execute')
  await w.btn('Flights').click(); await wait(300); await w.btn('Photograph').click(); await wait(600); await w.go(8); await see('photo')
  await key('m'); const o = page.locator('dialog[open]'); await o.locator('[name=time]').fill('300'); await o.locator('[name=prograde]').fill('3'); await w.btn('Add burn').click(); await wait(600); await see('add'); console.log(tag, 'draft', await o.locator('[name=prograde]').inputValue()); await page.keyboard.press('Escape'); await wait(300)
  await engage('ascend'); await w.go(240); await key('Enter'); await w.go(8); await see('climb')
} catch (e) { console.log('ERR', e.message.slice(0, 400)); await w.log('err'); await w.shot('hover-err-' + tag) }
await w.end()
