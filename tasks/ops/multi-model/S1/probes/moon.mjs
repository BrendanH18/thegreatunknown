// Earth to the Moon with Autopilot, then down to the hover.
import { start, wait, brief } from './lib.mjs'
const [engine = 'chromium', phone = ''] = process.argv.slice(2)
const w = await start({ engine, phone: !!phone, clock: true }); const { page } = w; const tag = 'moon' + engine + phone
const say = async (n) => console.log(n, brief(await w.s()))
try {
  await w.active(); await w.go(16); await page.evaluate(() => document.querySelector('#space').focus())
  await page.keyboard.press('y'); await wait(500); await page.getByRole('radio', { name: 'Moon', exact: true }).click()
  await page.waitForFunction(() => { const b = document.querySelector('.engage'); return b && !b.disabled }, null, { timeout: 60000 })
  console.log((await w.s()).dlg); await page.locator('.engage').click(); await w.go(16); await say('engaged')
  let last = ''
  for (let i = 0; i < 200; i++) { await w.go(960); const s = await w.s(); const k = (s.guide ?? '').slice(0, 40) + s.warp + s.msg; if (k !== last) console.log(i, brief(s)); last = k; if (!s.guide) break }
  await w.shot(tag + '-captured')
  await w.btn('Flights').click(); await wait(300); await w.btn('Landing controls').click(); await w.go(16); await say('deck')
  await page.locator('.landingDeck:visible .ldAuto').click(); await wait(200); await w.btn('Approach').click(); await w.go(30); await say('approach')
  last = ''
  for (let i = 0; i < 200; i++) { await w.go(960); const s = await w.s(); const k = (s.guide ?? '').slice(0, 30) + s.warp + (s.deck ?? '').slice(-60); if (k !== last) console.log(i, brief(s)); last = k; if (/Hover ·|LANDED|Hull|ended/i.test(s.deck + s.msg)) break }
  await w.shot(tag + '-hover'); await say('end')
} catch (e) { console.log('ERR', e.message.slice(0, 400)); await w.log('err'); await w.shot(tag + '-err') }
await w.end()
