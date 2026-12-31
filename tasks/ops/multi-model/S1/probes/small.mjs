// A moon with no room for To orbit: climb in Rate, plan a burn, and read every answer.
import { start, wait, brief } from './lib.mjs'
const [body = 'deimos', engine = 'chromium', phone = ''] = process.argv.slice(2)
const w = await start({ url: `/play?seed=1&body=${body}&lat=15&lon=0`, engine, phone: !!phone, clock: true }); const { page } = w; const say = async (n) => console.log(body, n, brief(await w.s()))
const d = (c) => page.locator('.landingDeck:visible .ld' + c)
try {
  await w.active(); await w.go(30); await say('hover'); await d('Rate').click(); await w.go(8); await page.locator('.landingDeck:visible input[type=range]').last().evaluate((n) => { n.value = n.max; n.dispatchEvent(new Event('input', { bubbles: true })); n.dispatchEvent(new Event('change', { bubbles: true })) }); await w.go(240); await say('climbing')
  await d('Auto').click(); await wait(200); await w.btn('To orbit').click(); await w.go(60); await say('To orbit'); await w.shot('small-orbit-' + body + engine + phone)
  await w.go(1200); await w.btn('Close surface flight').click(); await w.go(30); await page.evaluate(() => document.querySelector('#space').focus()); await page.keyboard.press('m'); await wait(1200)
  const o = page.locator('dialog[open]'); await o.locator('[name=time]').fill('300'); await o.locator('[name=prograde]').fill('3'); await w.btn('Add burn').click(); await wait(800); console.log(body, 'ADD', (await o.innerText()).match(/[^\n]*(Landing controls|Cut landing)[^\n]*/g)); await w.shot('small-add-' + body + engine + phone)
  await page.keyboard.press('Escape'); await w.go(16); await say('back')
  const engage = async (n) => { await page.evaluate(() => document.querySelector('#space').focus()); await page.keyboard.press('y'); await wait(500); await page.getByRole('radio', { name: 'Mars', exact: true }).click().catch(() => {}); await page.waitForFunction(() => { const b = document.querySelector('.engage'); return b && !b.disabled }, null, { timeout: 60000 }).catch(() => console.log(body, 'engage stays disabled')); await page.locator('.engage').click({ timeout: 5000 }).catch(() => {}); await wait(300); const s = await w.s(); console.log(body, n, 'ENGAGE ->', (s.dlg ?? '').match(/(Landing controls are flying|Cut landing)[^.]{0,60}/)?.[0], '|', s.msg, '|', s.guide); await w.shot('small-ap-' + n + body + engine + phone); if (s.dlg) await page.keyboard.press('Escape'); await w.go(30) }
  if (body === 'deimos') { await engage('in Rate'); await page.evaluate(() => document.querySelector('#space').focus()); await page.keyboard.press('x'); await w.go(60); await say('Cut'); await engage('after Cut') }
} catch (e) { console.log('ERR', e.message.slice(0, 400)); await w.log('err') }
await w.end()
