import { test } from '@playwright/test'
import { log, silent, start } from './h'
// Longest real objective lines from guide.ts, missionBrief.ts, missionLaunch.ts, missionBearing.ts, after adaptAutopilotPath on a phone.
const lines = ['Maps → Autopilot → Change altitude, then Fly to…', 'Maps → Autopilot → Fly to the parent planet first', 'Maps → Autopilot → Change altitude, then Moon', 'Maps → Autopilot → Change altitude to 104 km', 'Check Maps → Autopilot → Fly to… → Earth',
  'Maps → Autopilot · Review course in Fly to…', 'Review routes · Maps → Autopilot → Fly to…', 'No return to orbit on this fuel · See Missions', 'No return to orbit on one tank · See Missions', 'Can’t reach orbit here · Abandon mission', 'Flights → New & saved flights → Service → Refuel',
  'Landing controls → Level, then Auto → To orbit', 'Landing controls → Manual · Nose east', 'Out of range on one tank · Abandon mission', 'Maps → Galaxy → Browse stars → Survey targets or Regions', 'Space stations · Dock again at Stormwatch', 'Unsaved · Sampled Moon · +2 resources', 'Refuel at Far Lantern before descent', 'Orbit · Burn sideways at Ap to clear the air']
for (const [w, h] of [[390, 844], [844, 390], [320, 480], [360, 640], [1280, 800]] as const)
  test(`lines ${w}`, async ({ browser }) => {
    const page = await (await browser.newContext({ viewport: { width: w, height: h }, hasTouch: w < 1000 })).newPage()
    await start(page); await silent(page); await page.waitForTimeout(800)
    const r = await page.evaluate((lines) => {
      const el = document.querySelector<HTMLElement>('.objectiveText')!, box = el.closest<HTMLElement>('.mission')!, old = el.textContent
      const out = lines.map((t) => {
        el.textContent = t
        const g = document.createRange(); g.selectNodeContents(el); const rs = [...g.getClientRects()]
        const cut = rs.some((q) => { for (let a: HTMLElement | null = el; a; a = a.parentElement) { const s = getComputedStyle(a); if (s.overflow !== 'visible') { const b = a.getBoundingClientRect(); if (q.right > b.right + 1 || q.bottom > b.bottom + 2 || q.left < b.left - 1) return true } } return q.right > innerWidth || q.bottom > innerHeight })
        const over = new Set<string>()
        for (const q of rs) for (const x of [q.left + 2, (q.left + q.right) / 2, q.right - 2]) { const hit = document.elementsFromPoint(x, (q.top + q.bottom) / 2).find((e) => !e.contains(el) && !el.contains(e) && e.tagName !== 'CANVAS' && (e.matches('button,.guidance,.alert') || e.closest('button'))); if (hit) over.add((hit.closest('button') ?? hit).className) }
        const m = box.getBoundingClientRect()
        return (cut ? 'CUT ' : '') + (over.size ? 'OVER[' + [...over] + '] ' : '') + new Set(rs.map((q) => Math.round(q.top))).size + 'l ' + Math.round(m.height) + 'px ' + t
      })
      el.textContent = old; return out.filter((x) => /CUT|OVER|^[3-9]l/.test(x)).concat('checked ' + out.length + ' visible ' + el.checkVisibility())
    }, lines)
    log('lines ' + w, r)
  })
