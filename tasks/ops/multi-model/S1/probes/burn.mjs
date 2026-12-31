// A returning pilot plans a burn, warps to it, and the ship flies it.
import { start, wait } from './lib.mjs'
const [t = '1500', pro = '60', engine = 'chromium', phone = ''] = process.argv.slice(2)
const w = await start({ engine, phone: !!phone, clock: true }); const L = (n, s) => console.log(n, [s.warp, s.thr, s.alt, s.msg, s.guide].join(' | '))
try {
  await w.active(); await w.go(16)
  await w.page.evaluate(() => document.querySelector('#space').focus())
  await w.page.keyboard.press('m'); await wait(1200)
  const o = w.page.locator('dialog[open]')
  await o.locator('[name=time]').fill(t); await o.locator('[name=prograde]').fill(pro); await w.btn('Add burn').click(); await wait(2500)
  console.log((await w.s()).dlg); await w.page.locator('.execute').click(); await wait(300); await w.go(16); L('armed', await w.s())
  for (let i = 0; i < 40; i++) {
    await w.go(480); let s = await w.s(); L(i, s)
    if (/complete|stopped/i.test(s.msg ?? '')) break
    if (s.warp === '1×' && !(await w.page.locator('.faster').isDisabled()) && i < 12) { await w.page.keyboard.press(']'); await w.go(8); L('faster', await w.s()) }
    if (!s.guide && i > 3) break
  }
  await w.page.keyboard.press('m'); await wait(1500); console.log((await w.s()).dlg)
} catch (e) { console.log('ERR', e.message.slice(0, 400)); await w.log('err') }
await w.end()
