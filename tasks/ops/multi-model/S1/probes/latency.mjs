// Milliseconds and frames from key down to the end of the assist, per mode, over the Moon.
import { start, wait, lunar } from './lib.mjs'
const w = await start({ url: lunar }); await w.active(); await wait(1500)
for (const mode of ['ldRate', 'ldApproach', 'ldRate', 'ldApproach', 'ldAscent']) for (const src of ['key', 'pad']) {
  await w.js('.ldRate'); await wait(1500); if (mode !== 'ldRate') await w.js('.' + mode); await wait(600)
  await w.page.evaluate(() => { document.querySelector('#space').focus(); window.padOn = true }); await wait(200)
  await w.page.evaluate((src) => {
    window.r = null; const t0 = performance.now(); let n = 0
    const st = document.querySelector('.ldStatus')
    const look = () => { n++; if (/MANUAL/i.test(st.innerText)) window.r = [Math.round(performance.now() - t0), n]; else if (n < 400) requestAnimationFrame(look) }
    if (src === 'pad') Object.assign(window.pad.buttons[7], { value: 1, pressed: true })
    else window.addEventListener('keydown', () => {}, { once: true })
    requestAnimationFrame(look)
  }, src)
  if (src === 'key') await w.page.keyboard.down('Space')
  await w.page.waitForFunction(() => window.r, null, { timeout: 8000 }).catch(() => {})
  console.log(mode, src, JSON.stringify(await w.page.evaluate(() => window.r)), (await w.s()).deck.slice(0, 80))
  if (src === 'key') await w.page.keyboard.up('Space'); else await w.press(7, 0)
}
await w.end()
