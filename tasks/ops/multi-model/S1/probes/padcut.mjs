// Is a pad Cut ever lost while the trigger is held? Count simulated frames, not wall time.
import { start, wait, lunar } from './lib.mjs'
const w = await start({ url: lunar, clock: true })
await w.active(); await w.go(30)
await w.page.evaluate(() => { document.querySelector('#space').focus(); window.padOn = true }); await w.go(16)
for (let i = 0; i < 8; i++) {
  await w.js('.ldRate'); await w.go(24); await w.press(7, 1); await w.go(8); await wait(150); await w.go(24)
  const a = (await w.s()).thr
  await w.press(1, 1); await w.go(8); const b = (await w.s()).thr
  await w.press(1, 0); await w.go(24); const c = (await w.s()).thr
  await w.press(7, 0); await w.go(8); console.log(i, 'held', a, 'cut', b, 'after', c, (await w.s()).deck.slice(0, 90))
}
await w.end()
