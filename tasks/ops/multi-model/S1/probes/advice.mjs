// In a hover: what Galaxy says about a jump. In an Autopilot descent: what Photograph and Observatory say, and what obeying costs.
import { start, wait, resume, fixture, brief, lunar } from './lib.mjs'
const [kind = 'jump', engine = 'chromium', gapKm = '1'] = process.argv.slice(2)
const w = await start({ url: kind === 'jump' ? lunar : '/about.html', engine, clock: true }); const { page } = w; const say = async (n) => console.log(kind, n, brief(await w.s()))
try {
  if (kind === 'jump') {
    await w.active(); await w.go(30); await page.locator('.landingDeck:visible .ldClose').click(); await w.go(16); await page.evaluate(() => document.querySelector('#space').focus()); await page.keyboard.press('g'); await wait(2500); console.log('GALAXY', (await w.s()).dlg)
    const o = page.locator('dialog[open]'); console.log('BUTTONS', (await o.getByRole('button').allInnerTexts()).map((x) => x.replace(/\s+/g, ' ')).join(' ¦ ').slice(0, 900)); await w.shot('advice-galaxy')
    await o.getByRole('button', { name: /^Jump/ }).first().click({ timeout: 5000 }).catch(async () => { await o.getByText('Lalande 21185').first().click() }); await wait(1500); const t = (await page.locator('dialog[open]').allInnerTexts()).join(' // ').replace(/\s+/g, ' '); console.log('BLOCKED', t.match(/[^.¦]{0,80}(Cut thrust|Climb clear|before jumping)[^.]{0,80}/g)); await w.shot('advice-galaxy2')
  } else {
    const r = await fixture(); r.voyage.snapshot.ship.fuel = 18000; Object.assign(r.voyage.snapshot.ship.position, { x: 1787400, y: 0, z: 0 }); Object.assign(r.voyage.snapshot.ship.velocity, { x: 0, y: 1656, z: 0 }); await resume(w, r); await w.go(16)
    await w.btn('Flights').click(); await wait(300); await w.btn('Landing controls').click(); await w.go(16); await page.locator('.landingDeck:visible .ldAuto').click(); await wait(200); await w.btn('Approach').click()
    for (let i = 0; i < 300; i++) { await w.go(240); const g = ((await w.s()).deck ?? '').match(/PAD GAP ([\d.]+) (k?m)/); if (g && +g[1] * (g[2] === 'km' ? 1 : 0.001) < +gapKm) break } await say('descending')
    for (const n of ['Photograph', 'Observatory']) { await w.btn('Flights').click(); await wait(300); await w.btn(n).click(); await wait(800); await w.go(8); await say(n) } await w.shot('advice-photo')
    await page.locator('.abort').first().click(); await w.go(16); await say('Disengage'); await w.btn('Flights').click(); await wait(300); await w.btn('Photograph').click(); await wait(2500); await say('Photograph again'); await page.keyboard.press('Escape'); await wait(500)
    if (+gapKm < 50) for (let i = 0; i < 30; i++) { await w.go(240); if ((await w.s()).dlg) break } await say('end'); console.log((await w.s()).dlg?.slice(0, 120))
  }
} catch (e) { console.log('ERR', e.message.slice(0, 400)); await w.log('err'); await w.shot('advice-err') }
await w.end()
