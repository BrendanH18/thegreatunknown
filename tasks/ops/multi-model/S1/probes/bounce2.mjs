// The fast Deimos arrival: hold Thrust just before contact and keep it, by key, pointer or pad.
import { start, wait, resume, brief } from './lib.mjs'
import { readFileSync } from 'node:fs'
const [src = 'key', engine = 'chromium', phone = ''] = process.argv.slice(2)
const w = await start({ url: '/about.html', engine, phone: !!phone, clock: true }); const { page } = w; const say = async (n) => { const s = await w.s(); console.log(src, n, brief(s), '|jet', s.jet, '|held', s.held) }
const deck = page.locator('.landingDeck:visible'); const gap = async () => parseFloat((await deck.locator('.ldMotion').textContent()).match(/[\d.]+/)[0])
try {
  await resume(w, JSON.parse(readFileSync('/home/user/tgu/tests/fixtures/archive/deimos-approach.txt', 'utf8'))); await w.go(16)
  if (!(await deck.count())) { await w.btn('Flights').click(); await w.btn('Landing controls').click(); await w.go(8) }
  await deck.locator('.ldManual').click(); if (!(await page.locator('.axes').isVisible())) await page.locator('.controls').click(); await w.go(1200)
  if (src === 'pad') { await page.evaluate(() => { window.padOn = true }); await w.go(16) }
  while ((await gap()) > 0.6) await w.go(8); const low = +(process.argv[5] ?? 0.14); while ((await gap()) > low) await w.go(1)
  await say('just above'); const b = await page.locator('.axes [value=thrust]').boundingBox(); await page.evaluate(() => document.querySelector('#space').focus())
  if (src === 'key') await page.keyboard.down('Space'); if (src === 'pad') await w.press(7, 1); if (src === 'pointer') { await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down() }
  await wait(150); await w.go(40); await say('held at contact')
  let last = ''; for (let i = 0; i < 90; i++) { await w.go(240); const s = await w.s(); const k = (s.deck ?? '').split('|')[1] + s.thr; if (k !== last) await say('t+' + i); last = k; if (s.dlg) { console.log(src, 'DIALOG', s.dlg.slice(0, 500)); await w.shot('bounce-dialog-' + src + engine); break } if ((await gap()) > 25) break }
  await say('away'); if (src === 'key') await page.keyboard.up('Space'); if (src === 'pad') await w.press(7, 0); if (src === 'pointer') await page.mouse.up(); await w.go(16); await say('released')
} catch (e) { console.log('ERR', e.message.slice(0, 400)); await w.log('err') }
await w.end()
