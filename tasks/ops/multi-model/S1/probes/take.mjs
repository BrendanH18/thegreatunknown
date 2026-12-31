// Tap and hold on Thrust by key, pointer and pad in each mode over the Moon, real time.
import { start, wait, lunar } from './lib.mjs'
const [modes, engine = 'chromium', phone = ''] = process.argv.slice(2)
for (const mode of modes.split(',')) {
  const w = await start({ url: lunar, engine, phone: !!phone })
  try {
    await w.active(); await wait(1500)
    if (!(await w.page.locator('.axes').isVisible())) await w.page.locator('.controls').click()
    const setup = async () => {
      if (mode === 'Rate') { await w.js('.ldRate') }
      if (mode === 'Level') { await w.js('.ldRate'); await wait(600); await w.js('.ldLevel') }
      if (mode === 'Approach') { await w.js('.ldAuto'); await wait(200); await w.js('.ldApproach') }
      if (mode === 'Ascent') { await w.js('.ldAuto'); await wait(200); await w.js('.ldAscent') }
      if (mode === 'ManualTrim') { await w.js('.ldRate'); await wait(600); await w.js('.ldManual') }
      await wait(900)
    }
    const down = { key: async () => { await w.page.evaluate(() => document.querySelector('#space').focus()); await w.page.keyboard.down('Space') }, pointer: async () => { const b = await w.page.locator('.axes [value=thrust]').boundingBox(); await w.page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await w.page.mouse.down() }, pad: async () => { await w.page.evaluate(() => { document.querySelector('#space').focus(); window.padOn = true }); await wait(250); await w.press(7, 1) } }
    const up = { key: () => w.page.keyboard.up('Space'), pointer: () => w.page.mouse.up(), pad: () => w.press(7, 0) }
    for (const src of ['key', 'pointer', 'pad']) {
      await setup(); const a = await w.s()
      await down[src](); await wait(15); await up[src](); await wait(500)
      const b = await w.s()
      await down[src](); await wait(700); const c = await w.s()
      // cut while held
      if (src === 'key') await w.page.keyboard.press('x'); else if (src === 'pad') { await w.press(1, 1); await wait(200); await w.press(1, 0) } else await w.page.keyboard.press('x')
      await wait(500); const d = await w.s(); await up[src]()
      const f = (s) => [s.thr, s.jet, s.held, s.msg, s.deck?.slice(0, 260)].join(' ~ ')
      console.log(`## ${mode} ${src}\n before ${f(a)}\n tap    ${f(b)}\n hold   ${f(c)}\n cut    ${f(d)}`)
      if (/fail|ended|destroyed|Hull/i.test(JSON.stringify(d))) break
    }
  } catch (e) { console.log(mode, 'ERR', e.message.slice(0, 300), JSON.stringify(await w.s().catch(() => 0))) }
  await w.end()
}
