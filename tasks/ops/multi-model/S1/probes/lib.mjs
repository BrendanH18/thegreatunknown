import { createRequire } from 'node:module'
const pw = createRequire('/home/user/tgu/')('@playwright/test')
export const lunar = '/play?seed=1&body=moon&lat=15&lon=112'
export async function start({ url = '/play?mode=sol', engine = 'chromium', phone = false, clock = false, size, port = 4173 } = {}) {
  const browser = await pw[engine].launch()
  const page = await browser.newPage({ viewport: size ?? (phone ? { width: 390, height: 844 } : { width: 960, height: 600 }), hasTouch: phone, isMobile: phone, baseURL: `http://127.0.0.1:${port}` })
  page.setDefaultTimeout(30000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => {
    localStorage.setItem('thegreatunknown.settings.v1', JSON.stringify({ preset: 'low', scale: 0.5 }))
    const pad = { id: 'sim', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false })) }
    Object.defineProperty(navigator, 'getGamepads', { value: () => (window.padOn ? [pad] : []) })
    window.pad = pad
  })
  if (clock) await page.addInitScript(() => {
    const request = window.requestAnimationFrame.bind(window)
    let previous = -1, ticks = 0, remaining = 0
    window.lunarClock = { go: (n) => (remaining = n), left: () => remaining, ticks: () => ticks }
    window.requestAnimationFrame = (cb) => request((t) => { if (t !== previous) { previous = t; const due = Math.min(remaining, 8); remaining -= due; ticks += due } cb((1000 * ticks) / 60) })
  })
  await page.goto(url)
  const w = {
    page, browser, errors,
    active: () => page.waitForFunction(() => document.body.dataset.flight === 'active', null, { timeout: 90000 }),
    go: async (n) => { await page.evaluate((n) => window.lunarClock.go(n), n); await page.waitForFunction(() => !window.lunarClock.left() || document.body.dataset.flight !== 'active', null, { timeout: 220000 }) },
    btn: (name) => page.getByRole('button', { name, exact: typeof name === 'string' }),
    press: async (i, v) => page.evaluate(([i, v]) => { window.padOn = true; Object.assign(window.pad.buttons[i], { value: v, pressed: v > 0.5 }) }, [i, v]),
    js: (sel) => page.locator(sel).evaluate((n) => n.click()),
    s: () => page.evaluate(() => {
      const vis = (n) => n && n.getClientRects().length && getComputedStyle(n).visibility !== 'hidden'
      const t = (q) => { const n = [...document.querySelectorAll(q)].find(vis); return n ? n.innerText.replace(/\s+/g, ' ').trim() : '' }
      const o = { msg: t('.mission'), warn: t('.flight') && t('.warning'), warp: t('.factor'), thr: document.querySelector('.thrust')?.textContent, alt: t('.alt') + t('.altUnit'), spd: t('.speed') + t('.speedUnit'), mass: document.querySelector('.mass')?.textContent, state: t('.state'), guide: t('.guidance'), jet: [...document.querySelectorAll('.axes button')].find((b) => b.value === 'thrust')?.innerText.replace(/\s+/g, ' '), held: [...document.querySelectorAll('.axes .held')].map((b) => b.value).join(), deck: ['.ldBody', '.ldStatus', '.ldMotion', '.ldWarn', '.ldPower', '.ldFuel', '.ldPilot', '.ldForecast', '.ldNote', '.ldMission'].map(t).filter(Boolean).join(' | '), lesson: t('.lesson'), dlg: t('dialog[open]').slice(0, 700), focus: document.activeElement?.id || document.activeElement?.className }
      for (const k in o) if (!o[k]) delete o[k]
      return o
    }),
    async log(name) { console.log('## ' + name + '\n' + JSON.stringify(await w.s())) },
    shot: (n) => page.screenshot({ path: `/home/user/s1/out/${n}.jpg`, type: 'jpeg', quality: 60 }),
    async end() { console.log('errors', JSON.stringify(errors)); await browser.close() },
  }
  return w
}
export const wait = (ms) => new Promise((r) => setTimeout(r, ms))
/** Load a flight record through the game's own recovery path. */
export async function resume(w, record) {
  const { page } = w
  await page.goto('/about.html')
  await page.evaluate((record) => new Promise((resolve, reject) => {
    const open = indexedDB.open('thegreatunknown-archive', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('slots')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const tx = open.result.transaction('slots', 'readwrite')
      tx.objectStore('slots').put({ id: crypto.randomUUID(), savedAt: Date.now(), record, baseRevision: 0 }, ['autosave', 1])
      tx.onabort = () => reject(tx.error); tx.oncomplete = () => resolve(); open.result.close()
    }
  }), record)
  await page.goto('/play'); await w.active()
}
export const fixture = async () => JSON.parse((await import('node:fs')).readFileSync('/home/user/tgu/tests/fixtures/archive/lunar-approach.txt', 'utf8'))
export const brief = (s) => [s.warp, s.thr, s.alt, s.spd, s.mass, s.state, s.msg, s.guide, s.lesson?.slice(0, 120), s.deck].filter(Boolean).join(' ¦ ')
