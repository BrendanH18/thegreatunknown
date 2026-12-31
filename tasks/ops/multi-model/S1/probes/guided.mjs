// A burn armed low over the Moon: tap and hold on Thrust, by each source, and a switch click.
import { start, wait, resume, fixture, brief } from './lib.mjs'
const [srcs = 'key,pointer,pad', engine = 'chromium', phone = ''] = process.argv.slice(2)
for (const src of srcs.split(',')) {
  const w = await start({ url: '/about.html', engine, phone: !!phone, clock: true }); const { page } = w; const say = async (n) => { const s = await w.s(); console.log(src, n, brief(s), '|jet', s.jet, '|held', s.held) }
  try {
    const r = await fixture(); Object.assign(r.voyage.snapshot.ship.position, { x: -1767400, y: 0, z: 0 }); Object.assign(r.voyage.snapshot.ship.velocity, { x: 0, y: 1640, z: 0 }); await resume(w, r); await w.go(16); await page.evaluate(() => document.querySelector('#space').focus())
    for (let i = 0; i < 4; i++) { await page.keyboard.press(']'); await w.go(8) } for (let i = 0; i < 30; i++) { await w.go(60); if ((await w.s()).warp === '1×') break }
    await page.keyboard.press('m'); await wait(1000); const o = page.locator('dialog[open]'); await o.locator('[name=time]').fill('50'); await o.locator('[name=prograde]').fill('80'); await w.btn('Add burn').click(); await wait(2500); await page.locator('.execute').click(); await wait(300); await w.go(120)
    if (!(await page.locator('.axes').isVisible())) await page.locator('.controls').click(); await w.go(8); await say('armed')
    if (src === 'pad') { await page.evaluate(() => { window.padOn = true; document.querySelector('#space').focus() }); await w.go(16) }
    const b = await page.locator('.axes [value=thrust]').boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
    const down = { key: async () => { await page.evaluate(() => document.querySelector('#space').focus()); await page.keyboard.down('Space') }, pointer: () => page.mouse.down(), pad: () => w.press(7, 1) }[src]; const up = { key: () => page.keyboard.up('Space'), pointer: () => page.mouse.up(), pad: () => w.press(7, 0) }[src]
    await down(); await up(); await w.go(16); await say('tap')
    await w.js('.axes [value=thrust]'); await w.go(16); await say('switch click')
    await down(); await w.go(8); await wait(200); await w.go(24); await say('hold'); await page.keyboard.press('x'); await w.go(16); await say('cut, still held'); await up(); await w.go(16); await say('released')
  } catch (e) { console.log('ERR', e.message.slice(0, 300)); await w.log('err') }
  await w.end()
}
