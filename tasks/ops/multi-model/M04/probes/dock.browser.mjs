// Resume a docked flight, read HUD and panels, then depart.
import { readFileSync } from 'node:fs'
import { start } from './lib.mjs'
const record = JSON.parse(readFileSync('tasks/ops/gameplay-repair/G16/evidence/shepherd.json', 'utf8'))
const s = record.voyage.snapshot.ship
console.log('SAVE r', Math.hypot(s.position.x, s.position.y, s.position.z), 'v', Math.hypot(s.velocity.x, s.velocity.y, s.velocity.z), 'fuel', s.fuel, 'frame', s.frameId)
const { browser, page, adv, text, key } = await start('/play?mode=sol')
await page.goto('http://127.0.0.1:4173/about.html')
await page.evaluate((record) => new Promise((res, rej) => { const o = indexedDB.open('thegreatunknown-archive', 1); o.onupgradeneeded = () => o.result.createObjectStore('slots'); o.onerror = () => rej(o.error); o.onsuccess = () => { const tx = o.result.transaction('slots', 'readwrite'); tx.objectStore('slots').put({ id: crypto.randomUUID(), savedAt: Date.now(), record, baseRevision: 0 }, ['autosave', 1]); tx.oncomplete = () => res(); tx.onabort = () => rej(tx.error); o.result.close() } }), record)
await page.goto('http://127.0.0.1:4173/play')
await page.waitForFunction(() => document.body.dataset.flight === 'active', null, { timeout: 60000 })
await adv(60)
const say = (k, v) => console.log('DOCK', k, '::', String(v).slice(0, 700))
const all = () => page.evaluate(() => [...document.querySelectorAll('.flight, .mission, .guidance, .portDeck, [aria-label="Station controls"]')].filter((e) => e.offsetParent).map((e) => e.innerText.replace(/\s*\n\s*/g, ' | ')).join(' ## '))
say('docked', await all())
for (const k of ['m', 'y', 'n']) { await page.locator('#space').focus(); await key(k); await page.waitForTimeout(300); await adv(100); say('panel ' + k, (await text('dialog[open]'))?.slice(0, 650)); await key('Escape'); await adv(10) }
await page.screenshot({ path: '/home/user/m04/dock.png' })
const depart = page.getByRole('button', { name: 'Depart', exact: true })
if (await depart.count()) { await depart.first().evaluate((b) => b.click()); await adv(300); say('departed', await all()); await adv(1200); say('later', await all()) }
await browser.close()
