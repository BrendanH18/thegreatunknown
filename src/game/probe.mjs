// Boat-only browser fixture. Run from the repository root with node src/game/probe.mjs.
/* global document, indexedDB */
import { chromium, firefox, webkit } from '@playwright/test'
import { createServer } from 'vite'
import { log } from 'node:console'
import { mkdir } from 'node:fs/promises'

async function exercise() {
  const { createProgression, createSaveStore } = await import('/src/game/index.ts')
  const { solarSystem } = await import('/src/universe/index.ts')
  const report = document.querySelector('pre')
  function check(ok, test) {
    if (!ok) throw Error(test)
    report.textContent += '\n✓  ' + test
  }
  async function fails(promise) {
    return promise.then(
      () => false,
      () => true,
    )
  }

  const store = createSaveStore()
  Object.defineProperty(indexedDB, 'open', {
    configurable: true,
    get() {
      throw Error('denied')
    },
  })
  check(await fails(store.load()), 'Storage denial surfaced')
  delete indexedDB.open
  check((await store.load()) === null, 'Storage recovered · empty slot')

  const sol = solarSystem()
  const body = sol.bodies.find((b) => b.id === 'earth')
  const vector = (x = 0) => ({ x, y: 0, z: 0 })
  const primary = {
    body,
    frame: { id: body.id, parent: null, position: vector(), velocity: vector() },
  }
  const ship = {
    frameId: body.id,
    position: vector(body.radius + 400000),
    velocity: vector(),
    attitude: { ...vector(), w: 1 },
    angularVelocity: vector(),
    hold: 'manual',
    dryMass: 1000,
    fuel: 700,
    heat: 0,
    integrity: 1,
    deltaV: 3000,
    landed: false,
  }
  const f = { time: 50, primary, target: primary, ship, paused: false }
  const p = createProgression('sol', 42)
  check(p.act({ type: 'scan' }, f).accepted, 'Earth · scan started at 400 km')
  p.advance(f, 2)
  check(p.scanProgress === 0.5, 'Halfway after 2 real seconds')
  p.advance(f, 2)
  check(p.journal.data === 4, p.journal.objective)
  for (const action of [
    { type: 'upgrade', item: 'scanner' },
    { type: 'collect' },
    { type: 'upgrade', item: 'jump' },
  ]) {
    const result = p.act(action, f)
    check(result.accepted, result.message)
  }
  const snapshot = {
    version: 1,
    generatorVersion: 1,
    system: sol.star,
    time: f.time,
    ship,
    targetId: body.id,
    journal: p.journal,
    nodes: [],
  }
  const write = store.save(snapshot)
  ship.fuel = 0
  await write
  const saved = await store.load()
  check(
    saved.ship.fuel === 700 &&
      Object.isFrozen(saved.ship.position) &&
      Object.isFrozen(saved.journal.discoveries[0]),
    'Detached, immutable IndexedDB snapshot',
  )
  check(
    (await fails(store.save({ ...saved, version: 2 }))) && (await store.load()).ship.fuel === 700,
    'Rejected write preserved last flight',
  )
  const restored = createProgression('sol', 42, saved.journal)
  check(!restored.act({ type: 'collect' }, f).accepted, 'Reload prevented duplicate award')

  const open = indexedDB.open('thegreatunknown')
  await new Promise((resolve, reject) => {
    open.onerror = reject
    open.onsuccess = () => {
      const tx = open.result.transaction('flight', 'readwrite')
      tx.objectStore('flight').put(
        { ...saved, journal: { ...saved.journal, data: 999 } },
        'current',
      )
      tx.onabort = reject
      tx.oncomplete = resolve
      open.result.close()
    }
  })
  check(
    (await fails(store.load())) && (await fails(store.load())),
    'Corrupt ledger rejected and retained',
  )
  store.dispose()
  return report.textContent
}

const output = 'artifacts/w7/survey'
await mkdir(output, { recursive: true })
const server = await createServer()
try {
  await server.listen()
  for (const engine of [chromium, firefox, webkit]) {
    const browser = await engine.launch()
    try {
      const page = await browser.newPage({ viewport: { width: 880, height: 570 } })
      const title = engine.name() + ' ' + browser.version()
      await page.route('**/fixture', (route) =>
        route.fulfill({
          contentType: 'text/html',
          body: `<meta charset="utf-8"><pre style="font:16px/2 monospace;padding:24px">W7 survey fixture · ${title}\n</pre>`,
        }),
      )
      await page.goto(server.resolvedUrls.local[0] + 'fixture')
      log(await page.evaluate(exercise))
      await page.screenshot({ path: output + '/' + engine.name() + '.png' })
    } finally {
      await browser.close()
    }
  }
} finally {
  await server.close()
}
