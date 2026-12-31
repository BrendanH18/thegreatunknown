import { test, type Page } from '@playwright/test'
import { active, B, hud, log, silent, start } from './h'
// For each panel: is every line of text reachable by scrolling, unclipped and not under the More tag at the end?
export async function audit(page: Page, name: string, root: string) {
  const r = await page.evaluate(async (sel) => {
    const el = [...document.querySelectorAll<HTMLElement>(sel)].find((e) => e.checkVisibility())
    if (!el) return 'missing'
    const out: string[] = []
    const cue = [...el.querySelectorAll<HTMLElement>('.scrollCue')].find(Boolean)
    const page = document.scrollingElement as HTMLElement; const scrollers = [el, ...el.querySelectorAll<HTMLElement>('*')].filter((e) => e.checkVisibility() && /auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 1)
    out.push('scrollers=' + scrollers.map((s) => (s.className || s.tagName) + ':' + s.clientHeight + '/' + s.scrollHeight).join(','))
    if (scrollers.length) out.push('cue at top=' + !!cue?.checkVisibility())
    const texts = () => { const t: [Text, HTMLElement][] = []; const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); while (w.nextNode()) { const n = w.currentNode as Text; const p = n.parentElement!; if (n.data.trim() && p.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !p.closest('.scrollCue,style,option,[aria-hidden=true]')) t.push([n, p]) } return t }
    const seen = new Set<Text>()
    const look = () => { for (const [n] of texts()) { const g = document.createRange(); g.selectNodeContents(n); const rects = [...g.getClientRects()]; const ok = rects.every((b) => { const x = b.x + b.width / 2, y = b.y + b.height / 2; if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return false; const h = document.elementFromPoint(x, y); return !!h && !h.closest('.scrollCue') && (h.contains(n) || n.parentElement!.contains(h) || !!h.closest('label,button,summary')?.contains(n)) }); if (ok) seen.add(n) } }
    look()
    for (const s of scrollers) { for (let y = 0; ; y += Math.max(20, s.clientHeight * 0.4)) { (s === document.body ? page : s).scrollTo({ top: y, behavior: 'instant' }); await new Promise((r) => setTimeout(r, 30)); look(); if (y >= s.scrollHeight) break } await new Promise((r) => setTimeout(r, 60)); s.scrollTo({ top: 0, behavior: 'instant' }) }
    for (const s of scrollers) (s === document.body ? page : s).scrollTo({ top: 1e6, behavior: 'instant' }); await new Promise((r) => setTimeout(r, 400)); look(); if (cue?.checkVisibility() && getComputedStyle(cue).opacity !== '0') out.push('CUE AT FULL END'); for (const s of scrollers) s.scrollTo({ top: 0, behavior: 'instant' })
    const hidden = texts().filter(([n]) => !seen.has(n)).map(([n, p]) => n.data.trim().slice(0, 60) + '<' + p.className + '>')
    if (hidden.length) out.push('UNREACHED ' + hidden.length + ': ' + hidden.slice(0, 8).join(' || '))
    if (el.scrollWidth > el.clientWidth + 2) out.push('WIDE ' + el.scrollWidth + '>' + el.clientWidth)
    return out.join(' ; ')
  }, root)
  log(name, r)
  await page.screenshot({ path: `out/ph-${name.replace(/\W+/g, '-')}.png` })
}
const flights = async (p: Page, item: string) => { await B(p, 'Flights').click(); await B(p, item).click(); await p.waitForTimeout(700) }
for (const big of [false, true])
for (const [w, h] of [[390, 844], [844, 390], [320, 480]] as const)
  test(`panels ${w}${big ? ' big' : ''}`, async ({ browser, browserName }) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: browserName !== 'firefox' })
    const page = await ctx.newPage()
    const t = `${browserName}-${w}${big ? '-big' : ''} `
    if (big) await page.addInitScript(() => { const f = () => document.documentElement?.style.setProperty('font-size', '200%'); f(); document.addEventListener('DOMContentLoaded', f) })
    await start(page); await silent(page); await page.waitForTimeout(1500)
    log(t + 'hud', await hud(page)); await page.screenshot({ path: `out/ph-${t.trim()}-hud.png` })
    await flights(page, 'New & saved flights')
    await audit(page, t + 'saved', '.flight-menu')
    await B(page, 'New flight').click(); await audit(page, t + 'new', '.flight-menu')
    await B(page, 'Landing').click(); await audit(page, t + 'practice', '.flight-menu')
    await B(page, 'Return to flight').click()
    await flights(page, 'Missions'); await audit(page, t + 'missions', '.mission-office')
    const first = page.locator('.mission-office .choices button').last(); await first.click(); await page.waitForTimeout(200)
    await audit(page, t + 'mission-last', '.mission-office'); await B(page, 'Back to flight').click()
    await flights(page, 'Upgrades'); await audit(page, t + 'upgrades', '.flight-journal'); await page.keyboard.press('Escape'); await page.waitForTimeout(400)
    for (const name of ['Orbit', 'Autopilot', 'System', 'Galaxy']) {
      await B(page, 'Maps').click(); await page.locator('dialog.picker button').filter({ hasText: new RegExp('^' + name) }).first().click(); await page.waitForTimeout(1200)
      await audit(page, t + name, 'dialog[open], .tgu-system'); await page.keyboard.press('Escape'); await page.waitForTimeout(400)
    }
    await B(page, 'Flights').click(); log(t + 'flights menu', await page.locator('dialog.picker').innerText()); await page.keyboard.press('Escape')
  })
