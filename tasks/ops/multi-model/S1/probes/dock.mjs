// Dock at Meridian, refit, depart and fly on.
import { start, wait, brief } from './lib.mjs'
const [engine = 'chromium', phone = ''] = process.argv.slice(2)
const w = await start({ engine, phone: !!phone, clock: true }); const { page } = w; const tag = 'dock' + engine + phone
const dk = () => page.evaluate(() => [...document.querySelectorAll('[aria-label="Station controls"]')].map((n) => n.innerText.replace(/\s+/g, ' ')).join().slice(0, 420))
const say = async (n) => console.log(n, brief(await w.s()), '|', await dk())
try {
  await w.active(); await w.go(16); await w.btn('Flights').click(); await w.btn('Space stations').click(); await wait(500); await w.go(30); await say('open')
  await page.evaluate(() => document.querySelector('#space').focus()); await page.keyboard.down('Space'); await w.go(16); await page.keyboard.up('Space'); await w.go(8); await say('thrust key at a station')
  await w.btn('Guided approach').click(); await w.btn('Pace').click(); await w.btn('Pace').click(); await say('guided')
  for (let i = 0; i < 90; i++) { await w.go(240); if (await w.btn('Capture').isEnabled()) break } await say('ready'); await w.btn('Capture').click(); await wait(500); await w.go(30); await say('docked')
  await w.btn('Service ship').click(); await wait(300); await w.btn('Cobalt').click(); await w.btn('Relay').click(); await wait(400); await w.go(16); await say('refit'); await w.shot(tag + '-refit')
  await w.btn('Depart').click(); await w.go(60); await say('departed'); await w.btn('Move clear').click(); await w.go(60)
  for (let i = 0; i < 60; i++) { await w.go(240); if (/Clear of/.test(await dk())) break } await say('clear'); await w.btn('Close station').click(); await w.go(30); await say('closed')
  await page.evaluate(() => document.querySelector('#space').focus()); for (let i = 0; i < 4; i++) { await page.keyboard.press(']'); await w.go(8) } await say('warp'); await w.go(120); await say('later')
  await page.keyboard.down('Space'); await w.go(8); await wait(150); await w.go(30); await say('thrust in warp'); await page.keyboard.up('Space'); await w.go(16); await say('released')
} catch (e) { console.log('ERR', e.message.slice(0, 400)); await w.log('err'); await w.shot(tag + '-err') }
await w.end()
