import { test } from '@playwright/test'
import { B, log, silent, start } from './h'
test('mission cue at the end', async ({ browser }) => {
  const p = await (await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true })).newPage(); await start(p); await silent(p)
  for (let n = 0; n < 5; n++) {
    await B(p, 'Flights').click(); await B(p, 'Missions').click(); await p.locator('.mission-office').waitFor(); await p.waitForTimeout(n * 250)
    const r = await p.evaluate(async () => { const o = document.querySelector('.mission-office')!, a = o.querySelector('article')!, c = o.querySelector('.scrollCue') as HTMLElement, out: string[] = []; a.scrollTop = 1e6
      for (const t of [50, 150, 400, 1000, 1500]) { await new Promise((d) => setTimeout(d, t)); out.push(`${Math.round(a.scrollTop + a.clientHeight)}/${a.scrollHeight} hidden=${c.hidden}`) } return out })
    log('cue ' + n, r); await p.screenshot({ path: `out/cue-${n}.png` }); await B(p, 'Back to flight').click(); await p.waitForTimeout(300)
  }
})
