// Land in Rate, walk, sample, board, launch, reach orbit.
import { start, wait, lunar, brief } from './lib.mjs'
const [engine = 'chromium', phone = ''] = process.argv.slice(2)
const w = await start({ url: lunar, engine, phone: !!phone, clock: true }); const { page } = w; const tag = 'surf' + engine + phone
const say = async (n) => console.log(n, brief(await w.s()))
const d = (c) => page.locator('.landingDeck:visible .ld' + c)
async function until(re, max = 60, n = 240) { for (let i = 0; i < max; i++) { const s = await w.s(); if (re.test((s.deck ?? '') + (s.msg ?? ''))) return s; await w.go(n) } console.log('never', re); return w.s() }
try {
  await w.active(); await w.go(30); await say('hover'); await d('Settle').click(); await w.go(30); await say('settle')
  await until(/LANDED/); await say('landed'); await w.shot(tag + '-landed')
  await w.btn('Flights').click(); await w.btn('Missions').click(); await wait(800); await page.getByText('Ground truth', { exact: true }).first().click(); await wait(300)
  await w.btn('Accept mission').click(); await wait(400); await w.btn('Back to flight').click(); await w.go(30); await say('accepted')
  await w.btn('Step outside').click(); await w.go(60); await say('outside'); console.log((await page.locator('.landingDeck:visible, [aria-label*="alk"]:visible').allInnerTexts()).join(' // ').replace(/\s+/g, ' ').slice(0, 900))
  const f = () => page.evaluate(() => document.querySelector('.ldPlace')?.closest('div[class]')?.parentElement?.innerText.replace(/\s+/g, ' ').slice(0, 500))
  await w.btn('Face target').click(); await w.go(16); await page.evaluate(() => document.querySelector('#space').focus())
  await page.keyboard.down('w'); for (let i = 0; i < 90; i++) { await w.go(48); if (await w.btn('Collect sample').isEnabled()) break } await page.keyboard.up('w'); console.log('reach', await f())
  await page.keyboard.press('c'); await w.go(60); console.log('sampled', await f()); await w.shot(tag + '-sample')
  await w.btn('Guide to ship').click(); await w.go(8); await w.btn('Face target').click(); await w.go(16); await page.evaluate(() => document.querySelector('#space').focus())
  await page.keyboard.down('w'); for (let i = 0; i < 90; i++) { await w.go(48); if (await w.btn('Board').isEnabled()) break } await page.keyboard.up('w'); console.log('ship', await f())
  await w.btn('Board').click(); await w.go(30); await say('aboard'); await d('Launch').click(); await w.go(300); await say('launched')
  await d('Auto').click(); await wait(200); await w.btn('To orbit').click(); await w.go(30); await say('to orbit'); await d('Pace').click(); await d('Pace').click()
  const s = await until(/Orbit reached|not safe|low but clear|Hull/i, 150, 960); console.log('orbit', brief(s)); await w.shot(tag + '-orbit')
  await w.btn('Close surface flight').click(); await w.go(60); await say('closed')
} catch (e) { console.log('ERR', e.message.slice(0, 400)); await w.log('err'); await w.shot(tag + '-err') }
await w.end()
