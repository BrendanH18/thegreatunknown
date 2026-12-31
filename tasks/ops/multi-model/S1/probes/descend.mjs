// From a 104 km lunar orbit: Approach to the hover, take over in Rate, tap Thrust during the descent.
import { start, wait, resume, fixture, brief } from './lib.mjs'
const [engine = 'chromium', phone = ''] = process.argv.slice(2)
const w = await start({ url: '/about.html', engine, phone: !!phone, clock: true }); const { page } = w; const tag = 'desc' + engine + phone; const say = async (n) => { const s = await w.s(); console.log(n, brief(s), '|jet', s.jet) }
try {
  const r = await fixture(); r.voyage.snapshot.ship.fuel = 18000 // as serviced at Far Lantern
  Object.assign(r.voyage.snapshot.ship.position, { x: 1787400, y: 0, z: 0 }); Object.assign(r.voyage.snapshot.ship.velocity, { x: 0, y: 1656, z: 0 }); await resume(w, r); await w.go(16)
  await w.btn('Flights').click(); await wait(300); await w.btn('Landing controls').click(); await w.go(16); await say('deck'); await page.locator('.landingDeck:visible .ldAuto').click(); await wait(200); await w.btn('Approach').click(); await w.go(30); await say('approach')
  let last = '', tapped = false
  for (let i = 0; i < 200; i++) {
    await w.go(480); const s = await w.s(); const k = (s.guide ?? '').slice(0, 30) + s.warp + (s.deck ?? '').slice(-60); if (k !== last) console.log(i, brief(s)); last = k
    if (!tapped && /steer/i.test(s.guide ?? '')) { tapped = true; await page.evaluate(() => document.querySelector('#space').focus()); await page.keyboard.down('Space'); await page.keyboard.up('Space'); await w.go(16); await say('tap while descending'); await page.keyboard.press(']'); await w.go(8); await say('warp press') }
    if (/Hover ·|LANDED|Hull|ended/i.test(s.deck + s.msg + s.dlg)) break
  }
  await w.shot(tag + '-hover'); await page.locator('.landingDeck:visible .ldRate').click(); await w.go(30); await page.locator('.landingDeck:visible .ldSettle').click(); for (let i = 0; i < 40; i++) { await w.go(120); if (/LANDED|ended/.test(JSON.stringify(await w.s()))) break } await say('down')
} catch (e) { console.log('ERR', e.message.slice(0, 400)); await w.log('err'); await w.shot(tag + '-err') }
await w.end()
