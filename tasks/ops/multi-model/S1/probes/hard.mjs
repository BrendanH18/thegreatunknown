// Hard moments. Usage: hard.mjs <case> [engine] [phone]
import { start, wait, resume, fixture, brief, lunar } from './lib.mjs'
const [kind, engine = 'chromium', phone = ''] = process.argv.slice(2)
const moon = ['pause', 'touch', 'bounce', 'turn', 'refuse', 'dryRate'].includes(kind)
const w = await start({ url: moon ? lunar : '/about.html', engine, phone: !!phone, clock: true }); const { page } = w; const tag = ['hard', kind, engine, phone].join('-')
const say = async (n) => console.log(n, brief(await w.s()), '|jet', (await w.s()).jet, '|held', (await w.s()).held)
const d = (c) => page.locator('.landingDeck:visible .ld' + c); const fly = () => page.evaluate(() => document.querySelector('#space').focus())
try {
  if (moon) { await w.active(); await w.go(30); await fly() }
  if (kind === 'pause') {
    await page.keyboard.down('Space'); await w.go(8); await wait(150); await w.go(16); await say('held'); await page.keyboard.press('Escape'); await wait(200); await say('paused')
    await page.keyboard.press('Escape'); await w.go(30); await say('resumed, key still down'); await page.keyboard.up('Space'); await w.go(16); await say('up')
    await d('Rate').click(); await w.go(60); await fly(); await page.keyboard.down('Space'); await w.go(8); await page.keyboard.press('Escape'); await wait(200); await page.keyboard.press('Escape'); await wait(200); await w.go(40); await say('waiting press paused over'); await page.keyboard.up('Space')
  }
  if (kind === 'touch') {
    await d('Settle').click(); for (let i = 0; i < 90; i++) { await w.go(120); const g = parseFloat((await d('Motion').locator('b').first().innerText())); if (g < 1.2) break } await say('low')
    await page.keyboard.down('Space'); await w.go(8); await page.keyboard.up('Space'); await w.go(16); await say('tap low')
    for (let i = 0; i < 40 && !/LANDED/.test((await w.s()).deck); i++) await w.go(60); await say('down')
    await page.keyboard.down('Space'); await w.go(8); await wait(150); await w.go(30); await say('key held on the ground')
    await d('Launch').click(); await w.go(120); await say('launched with key down'); await page.keyboard.up('Space'); await w.go(120); await say('released')
    await d('Settle').click(); for (let i = 0; i < 90; i++) { await w.go(60); if (/LANDED|SETTLING|CONTACT/i.test((await w.s()).deck)) break } await say('second touch')
  }
  if (kind === 'bounce') {
    // Fall from the hover in Manual, thrust held only from first contact on.
    await d('Cut').click(); await page.locator('.landingDeck:visible input[type=range]').first().fill('0.13'); await fly()
    for (let i = 0; i < 200; i++) { await w.go(8); const g = parseFloat(await d('Motion').locator('b').first().innerText()); if (g < 0.4) break } await say('near')
    await page.keyboard.down('Space'); await wait(150); for (let i = 0; i < 10; i++) { await w.go(16); await say('held ' + i) } await page.keyboard.up('Space'); await w.go(60); await say('end')
  }
  if (kind === 'turn') {
    await page.keyboard.down('Space'); await w.go(8); await wait(150); await w.go(8); await say('held'); await page.setViewportSize({ width: 844, height: 390 }); await w.go(16); await say('landscape'); await w.shot(tag + '-land')
    await page.keyboard.press('x'); await w.go(16); await say('cut'); await page.keyboard.up('Space'); await d('Rate').click(); await w.go(60); await say('rate'); await page.setViewportSize({ width: 390, height: 844 }); await w.go(16); await say('portrait'); await w.shot(tag + '-port'); await page.setViewportSize({ width: 1280, height: 480 }); await w.go(16); await w.shot(tag + '-short'); await say('short')
  }
  if (kind === 'refuse') {
    await page.keyboard.press(']'); await w.go(8); await say('warp in Rate'); await w.shot(tag); await d('Cut').click(); await w.go(8); await page.keyboard.press(']'); await w.go(8); await say('warp after Cut'); await d('Rate').click(); await w.go(120); await say('rate again')
    await w.btn('Close surface flight').click(); await w.go(16); await say('closed'); await page.keyboard.press(']'); await w.go(8); await say('warp closed')
  }
  if (kind === 'dryRate' || kind === 'dry') {
    if (kind === 'dry') { const r = await fixture(); Object.assign(r.voyage.snapshot.ship, { fuel: 60 }); await resume(w, r); await w.go(16); await fly(); await say('start') }
    await page.keyboard.down('Space'); await wait(50); await w.go(8); await wait(150)
    for (let i = 0; i < 14; i++) { await w.go(kind === 'dry' ? 60 : 900); await say('burn ' + i); if (/ended|empty/i.test((await w.s()).msg + (await w.s()).deck)) break } await w.shot(tag); await page.keyboard.up('Space'); await w.go(60); await say('released')
    for (let i = 0; i < 4; i++) { await page.keyboard.press(']'); await w.go(8); await say('warp ' + i) }
  }
  if (kind === 'abort') {
    const r = await fixture(); Object.assign(r.voyage.snapshot.ship.position, { x: 1927400, y: 0, z: 0 }); Object.assign(r.voyage.snapshot.ship.velocity, { x: 0, y: 1595, z: 0 }); await resume(w, r); await w.go(16); await fly()
    await page.keyboard.press('m'); await wait(1200); const o = page.locator('dialog[open]'); await o.locator('[name=time]').fill('90'); await o.locator('[name=prograde]').fill('300'); await w.btn('Add burn').click(); await wait(2500); await page.locator('.execute').click(); await wait(300)
    for (let i = 0; i < 60; i++) { await w.go(120); if (/Burning/.test((await w.s()).guide)) break } await w.go(120); await say('burning'); const mode = phone ? 'tap' : 'click'
    await page.keyboard.down('Space'); await w.go(8); await page.keyboard.up('Space'); await w.go(8); await say('thrust tap in a burn away from the ground'); if ((await w.s()).guide) { await page.locator('.abort')[mode](); await w.go(16) } await say('aborted'); await w.shot(tag); await w.go(300); await say('later')
    await page.keyboard.press('Enter'); await w.go(8); await say('Execute key'); await page.keyboard.press('m'); await wait(1200); console.log((await w.s()).dlg)
  }
} catch (e) { console.log('ERR', e.message.slice(0, 400)); await w.log('err'); await w.shot(tag + '-err') }
await w.end()
