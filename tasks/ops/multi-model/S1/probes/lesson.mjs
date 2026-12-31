import { start, wait } from './lib.mjs'
const [engine = 'chromium', phone = ''] = process.argv.slice(2)
const w = await start({ url: '/', engine, phone: !!phone, clock: true })
const tag = engine + (phone ? '-ph' : '')
try {
  console.log('home', (await w.page.locator('a, button').allInnerTexts()).slice(0, 14).join(' / '))
  await w.page.locator('a:visible', { hasText: /Play|guest|Get started|Launch/i }).filter({ hasNotText: 'Sign' }).first().click()
  await wait(3000); console.log(w.page.url()); await w.log('after home'); await w.shot(tag + '-brief')
  console.log((await w.page.locator('button:visible').allInnerTexts()).join(' / '))
  await w.btn('Start tutorial').click(); await w.active(); await w.go(30); await w.log('lesson')
  await w.page.locator('.scan').click(); await w.go(280); await w.log('scanned')
  await w.page.locator('.scan').click(); await w.go(40); await w.log('collected')
  await w.page.keyboard.press('m'); await wait(1500); await w.go(16); 
  await w.btn('Use 10 m/s').click(); await wait(500);  await w.btn('Add burn').click(); await wait(2500); await w.log('compare')
  await w.btn('Review burn').click().catch(() => {}); await wait(500); await w.log('consent')
  await w.page.locator('.execute').click(); await wait(500); await w.go(16); await w.log('armed'); await w.shot(tag + '-armed')
  for (let i = 0; i < 12; i++) { await w.go(i ? 120 : 3300); const s = await w.s(); console.log(i, s.warp, s.thr, s.alt, s.msg, '|', s.guide, '|', s.lesson?.slice(0, 200)); if (/complete/i.test(s.msg ?? '') || (!s.guide && i > 2)) break }
  await w.go(60); await w.log('done'); await w.shot(tag + '-done')
} catch (e) { console.log('ERR', e.message.slice(0, 400)); await w.log('err'); await w.shot(tag + '-lerr') }
await w.end()
