// Hover over the Moon in an assist with the panel closed, press Execute (Enter), then do what the log says (X).
import { start, wait, lunar, brief } from './lib.mjs'
const [mode = 'Rate', port = '4173', engine = 'chromium', phone = ''] = process.argv.slice(2)
const w = await start({ url: lunar, engine, phone: !!phone, clock: true, port: +port }); const { page } = w; const say = async (n) => console.log(mode, port, n, brief(await w.s()))
try {
  await w.active(); await w.go(30); if (mode !== 'Rate') { await w.js('.ld' + mode); await w.go(16) }
  await page.locator('.landingDeck:visible .ldClose').click(); await w.go(260); await page.evaluate(() => document.querySelector('#space').focus()); await say('closed')
  await page.keyboard.press('Enter'); await w.go(16); await say('Enter'); await w.shot(`execute-${mode}-${port}-${engine}${phone}`)
  if (!process.env.STAY) { await page.keyboard.press('x'); await w.go(60); await say('X'); for (let i = 0; i < 12; i++) { await w.go(60); const s = await w.s(); if (s.dlg) { console.log('end', s.dlg); break } } await say('later') }
} catch (e) { console.log('ERR', e.message.slice(0, 300)); await w.log('err') }
await w.end()
