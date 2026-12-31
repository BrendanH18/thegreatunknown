// Ground truth from the offer to the landing with a low tank, following the guide.
import { start, wait, resume, fixture, brief } from './lib.mjs'
const [engine = 'chromium', phone = '', leg = '1'] = process.argv.slice(2); const fuel = 4000
const w = await start({ url: '/about.html', engine, phone: phone === '1', clock: true }); const { page } = w; const tag = 'mission' + engine + phone
const hud = () => page.evaluate(() => [...document.querySelectorAll('.objectiveText,.ldMission')].filter((n) => n.getClientRects().length).map((n) => n.innerText).join(' / ')); const say = async (n) => console.log(n, brief(await w.s()).slice(0, 420), '|GUIDE', await hud())
const dk = () => page.evaluate(() => [...document.querySelectorAll('[aria-label="Station controls"]')].map((n) => n.innerText.replace(/\s+/g, ' ')).join().slice(0, 420))
const menu = async (n) => { await w.btn('Flights').click(); await wait(300); await w.btn(n).click(); await wait(900) }
try {
  if (leg === '1') {
  const r = await fixture(); Object.assign(r.voyage.snapshot.ship, { fuel: +fuel, position: { x: 1841400, y: 0, z: 0 }, velocity: { x: 0, y: 1631, z: 0 } }); r.missions.active = null; await resume(w, r); await w.go(30); await say('start')
  await menu('Missions'); await page.getByText('Ground truth', { exact: true }).first().click(); await wait(300); console.log('OFFER', (await w.s()).dlg); console.log('WARN', (await page.locator('dialog[open]').innerText()).replace(/\s+/g, ' ').match(/[^.]*(refuel|Refuel|fuel)[^.]*\./g)); await w.shot(tag + '-offer')
  await w.btn('Accept mission').click(); await wait(400); await w.btn('Back to flight').click(); await w.go(30); await say('accepted')
  await menu('Space stations'); await w.go(30); console.log('STATION', await dk())
  if (await w.btn('Quote transfer').count()) { await w.btn('Quote transfer').click(); await wait(1500); await w.go(16); console.log('QUOTE', await dk(), (await page.locator('[aria-label="Station controls"] button:visible').allInnerTexts()).join(' ¦ ')); await page.locator('[aria-label="Station controls"] .dpPrimary:visible').first().click(); await wait(800); await w.go(60); console.log('STAGED', await dk()) }
  await w.btn('Guided approach').click(); await w.btn('Pace').click(); await w.btn('Pace').click()
  for (let i = 0; i < 90; i++) { await w.go(240); if (await w.btn('Capture').isEnabled()) break } await w.btn('Capture').click(); await wait(500); await w.go(30); await say('docked'); await w.btn('Service ship').click(); await wait(400); await w.go(16); await say('serviced')
  await w.btn('Depart').click(); await w.go(60); await say('departed'); await w.btn('Move clear').click(); for (let i = 0; i < 60; i++) { await w.go(240); if (/Clear of/.test(await dk())) break } await w.btn('Close station').click(); await w.go(30); await say('clear')
  } else {
  const r = await fixture(); Object.assign(r.voyage.snapshot.ship, { fuel: 17953, position: { x: 6115400, y: 0, z: 0 }, velocity: { x: 0, y: 895.4, z: 0 } }); r.missions.active = null; await resume(w, r); await w.go(30)
    await menu('Missions'); await page.getByText('Ground truth', { exact: true }).first().click(); await wait(300); await w.btn('Accept mission').click(); await wait(400); await w.btn('Back to flight').click(); await w.go(30); await say('accepted')
    await page.evaluate(() => document.querySelector('#space').focus()); await page.keyboard.press('y'); await wait(600); await page.getByText('Change altitude', { exact: true }).first().click(); await wait(400); console.log('ALT', (await w.s()).dlg?.slice(-300)); await page.locator('dialog[open] input:visible:not([type=radio]):not([type=checkbox])').first().fill('104'); await wait(300)
    await page.waitForFunction(() => { const b = document.querySelector('.engage'); return b && !b.disabled }, null, { timeout: 60000 }); await page.locator('.engage').click(); await w.go(30); await say('engaged'); let l = ''; for (let i = 0; i < 120; i++) { await w.go(960); const s = await w.s(); const k = (s.guide ?? '').slice(0, 40); if (k !== l) await say('alt ' + i); l = k; if (!s.guide) break }
  }
  await page.evaluate(() => document.querySelector('#space').focus()); await menu('Landing controls'); await w.go(16); await page.locator('.landingDeck:visible .ldAuto').click(); await wait(200); await w.btn('Approach').click(); await w.go(60); await say('approach')
  let last = ''; for (let i = 0; i < 160; i++) { await w.go(960); const s = await w.s(); const k = (s.deck ?? '').slice(-40) + s.warp; if (k !== last) await say(i); last = k; if (/Hover ·|LANDED|ended/i.test(s.deck + s.msg + s.dlg)) break }
  await page.locator('.landingDeck:visible .ldRate').click(); await w.go(30); await page.locator('.landingDeck:visible .ldSettle').click(); for (let i = 0; i < 40; i++) { await w.go(120); if (/LANDED|ended/.test(JSON.stringify(await w.s()))) break } await say('down')
} catch (e) { console.log('ERR', e.message.slice(0, 400)); await w.log('err'); await w.shot(tag + '-err') }
await w.end()
