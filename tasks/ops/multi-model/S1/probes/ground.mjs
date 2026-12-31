// Warp towards the Moon until the warning stops it, then act on it.
import { start, wait, resume, fixture, brief } from './lib.mjs'
const [kind = 'steep', then = 'warp', engine = 'chromium', phone = ''] = process.argv.slice(2)
const w = await start({ url: '/about.html', engine, phone: !!phone, clock: true }); const { page } = w; const tag = ['ground', kind, then, engine, phone].join('-')
const r = await fixture(); const { ship } = r.voyage.snapshot
if (kind === 'level') { Object.assign(ship.position, { x: -1767400, y: 0, z: 0 }); Object.assign(ship.velocity, { x: 0, y: 1640, z: 0 }) }
if (kind === 'steep') { Object.assign(ship.position, { x: 2400000, y: 0, z: 0 }); Object.assign(ship.velocity, { x: -500, y: 60, z: 0 }) }
const say = async (n) => console.log(n, brief(await w.s()))
try {
  await resume(w, r); await w.go(16); await page.evaluate(() => document.querySelector('#space').focus()); await say('start')
  for (let i = 0; i < 4; i++) { await page.keyboard.press(']'); await w.go(8); await say('] ' + i) }
  for (let i = 0; i < 60; i++) { await w.go(120); const s = await w.s(); if (s.warp === '1×') { console.log('stopped', i, brief(s)); break } }
  await w.shot(tag + '-stop')
  if (then === 'warp') { for (let i = 0; i < 5; i++) { await page.keyboard.press(']'); await w.go(8); await say('again ' + i) } for (let i = 0; i < 12; i++) { await w.go(60); await say('on ' + i); if (/ended|destroyed/i.test((await w.s()).msg)) break } }
  else {
    // Follow the advice: point away from the surface or retrograde, and thrust.
    // Face up (Level) and burn, as the message says. A steep fall turns upright in Rate instead.
    await w.btn('Flights').click(); await wait(200); await w.btn('Landing controls').click(); await w.go(16); const c = kind === 'level' ? 'Level' : 'Rate'
    await page.locator('.landingDeck:visible .ld' + c).click(); await w.go(kind === 'level' ? 480 : 1200); await say(c)
    if (kind === 'level') { await page.evaluate(() => document.querySelector('#space').focus()); await page.keyboard.down('Space'); await w.go(8); await wait(150); await w.go(900); await say('burnt 15 s'); await page.keyboard.up('Space'); await w.go(16) }
    else { for (let i = 0; i < 12; i++) { await w.go(1200); await say('braking ' + i) } }
    await page.locator('.landingDeck:visible .ldClose').click(); await w.go(260); await say('closed')
    for (let i = 0; i < 4; i++) { await page.keyboard.press(']'); await w.go(8); await say('warp ' + i) } await w.go(240); await say('later')
  }
  await w.shot(tag + '-end')
} catch (e) { console.log('ERR', e.message.slice(0, 400)); await w.log('err'); await w.shot(tag + '-err') }
await w.end()
