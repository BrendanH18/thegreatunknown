// Boat-only browser fixture. Run from the repository root with node src/game/probe.mjs.
/* global document, indexedDB, IDBObjectStore, DOMException, performance, structuredClone */
import { chromium, firefox, webkit } from '@playwright/test'
import { createServer } from 'vite'
import { log } from 'node:console'
import { mkdir } from 'node:fs/promises'

async function exercise() {
  const { createProgression, createSaveStore } = await import('/src/game/index.ts')
  const { solarSystem } = await import('/src/universe/index.ts')
  const { createOrbitStepper } = await import('/src/physics/index.ts')
  const { createPilot } = await import('/src/ship/index.ts')
  const { arrive, circularStart } = await import('/src/flight/arrival.ts')
  const { createTicks } = await import('/src/flight/ticks.ts')
  const report = document.querySelector('pre')
  function check(ok, test) {
    if (!ok) throw Error(test)
    report.textContent += '\n✓  ' + test
  }
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
  async function fails(promise, pattern) {
    return promise.then(
      () => false,
      (error) => pattern.test(String(error)),
    )
  }

  const store = createSaveStore()
  const database = 'thegreatunknown'
  function connect(version) {
    return new Promise((resolve, reject) => {
      const open = indexedDB.open(database, version)
      open.onerror = () => reject(open.error)
      open.onsuccess = () => resolve(open.result)
    })
  }
  // Direct access only to the ephemeral profile's fixture slot.
  async function raw(...replacement) {
    const db = await connect()
    return new Promise((resolve, reject) => {
      const tx = db.transaction('flight', replacement.length ? 'readwrite' : 'readonly')
      const slot = tx.objectStore('flight')
      if (replacement.length) slot.put(replacement[0], 'current')
      const cursor = slot.openCursor('current')
      tx.onabort = () => reject(tx.error)
      tx.oncomplete = () => {
        if (!cursor.result) reject(Error('Slot deleted'))
        else resolve(cursor.result.value)
      }
      db.close()
    })
  }

  const sol = solarSystem()
  const earth = sol.bodies.find((b) => b.id === 'earth')
  const moon = sol.bodies.find((b) => b.id === 'moon')
  const stepper = () => createOrbitStepper(sol, { height: () => 0 })
  const flight = (ship, time) => createTicks(ship, time, stepper(), stepper(), createPilot(), 0)
  const { ship, time } = arrive(earth, false)
  const ticks = flight(ship, time)
  let p = createProgression('sol', 42)
  const snapshot = () => ({
    version: 1,
    generatorVersion: 1,
    system: sol.star,
    time: ticks.current().time,
    ship,
    targetId: ticks.nav.target,
    journal: p.journal,
    nodes: ticks.nav.nodes,
  })
  indexedDB.open = () => {
    throw Error('denied')
  }
  check(await fails(store.load(), /denied/), 'Storage denial surfaced')
  delete indexedDB.open
  const dbPrototype = globalThis.IDBDatabase.prototype
  const create = dbPrototype.createObjectStore
  dbPrototype.createObjectStore = function (...args) {
    create.apply(this, args)
    throw new DOMException('Fixture quota', 'QuotaExceededError')
  }
  check(await fails(store.load(), /QuotaExceededError/), 'Failed schema creation rolled back')
  dbPrototype.createObjectStore = create
  check((await store.load()) === null, 'Storage recovered · empty slot')
  const initial = structuredClone(snapshot())
  const first = store.save(snapshot())
  const readFirst = store.load()
  const survey = (f) => {
    check(p.act({ type: 'scan' }, f).accepted, 'Scan ' + f.primary.body.name)
    const half = 2 / (1 + p.journal.upgrades.scanner)
    p.advance(f, half)
    if (p.scanProgress !== 0.5) throw Error('Incorrect scan speed')
    p.advance(f, half)
    check(p.act({ type: 'collect' }, f).accepted, p.journal.objective)
  }
  survey(ticks.current())
  for (const action of [
    { type: 'rename', id: 'earth', name: 'Cafe\u0301 地球' },
    { type: 'upgrade', item: 'scanner' },
    { type: 'upgrade', item: 'jump' },
  ]) {
    const result = p.act(action, ticks.current())
    check(result.accepted, result.message)
  }
  ticks.select('moon')
  ticks.hold('prograde')
  Object.assign(ticks.nav.controls, { throttle: 0.5, pitch: 0.2, strafe: -0.1 })
  ticks.nav.nodes = [
    { time: time + 600, prograde: 3100, normal: 2, radial: -1 },
    { time: time + 270000, prograde: -850, normal: 0, radial: 3 },
  ]
  ticks.tick(1 / 60, 0)
  const expected = structuredClone(snapshot())
  const write = store.save(snapshot())
  const read = store.load()
  ticks.tick(1 / 60, 0)
  ticks.nav.nodes[0].normal = 5
  const [, start, , saved] = await Promise.all([first, readFirst, write, read])
  check(same(start, initial) && start.ship.fuel === 18000, 'Queued W6 initial ship at 400 km')
  check(
    same(saved, expected) &&
      saved.ship.fuel < 18000 &&
      saved.ship.angularVelocity.x > 0 &&
      saved.journal.discoveries[0].name === 'Café 地球' &&
      Object.isFrozen(saved.ship.position) &&
      Object.isFrozen(saved.nodes[0]) &&
      Object.isFrozen(saved.journal.discoveries[0]),
    'Detached, frozen post-control ship, journal and two future burns',
  )
  const resumed = flight(structuredClone(saved.ship), saved.time)
  check(
    ['throttle', 'pitch', 'yaw', 'roll', 'strafe', 'lift', 'surge'].every(
      (axis) => resumed.nav.controls[axis] === 0,
    ) && !('controls' in saved),
    'v1 reload starts with neutral controls',
  )
  resumed.select(saved.targetId)
  resumed.nav.nodes = structuredClone(saved.nodes)
  Object.assign(resumed.nav.controls, ticks.nav.controls)
  resumed.tick(1 / 60, saved.journal.upgrades.engine)
  check(same(resumed.ship, ship), 'Reapplied controls reproduce the next W4 and W6 tick')
  resumed.dispose()

  // Staged encounters, not a simulated transfer.
  p.dispose()
  p = createProgression('sol', 42, saved.journal)
  const lunar = flight(circularStart(moon, time + 300000, 100000, 0, 0, 90), time + 300000)
  survey(lunar.current())
  lunar.dispose()
  const home = flight(structuredClone(saved.ship), time + 600000)
  p.advance(home.current(), 0)
  const returned = { ...saved, time: home.current().time, nodes: [], journal: p.journal }
  await store.save(returned)
  const done = await store.load()
  const restored = createProgression('sol', 42, done.journal)
  check(
    same(done, returned) &&
      restored.journal.objective === 'Survey complete · Explore another world' &&
      restored.journal.data === 6 &&
      restored.journal.resources === 3 &&
      !restored.act({ type: 'collect' }, home.current()).accepted,
    'C207 return and single awards survived reload',
  )
  home.dispose()
  ticks.dispose()
  p.dispose()
  restored.dispose()

  const writes = store.stats().writes
  for (const patch of [
    { version: 2 },
    { generatorVersion: 2 },
    { journal: { ...done.journal, data: 999 } },
  ]) {
    if (!(await fails(store.save({ ...done, ...patch }), /Invalid|Incompatible/)))
      throw Error('Invalid write')
  }
  check(same(await raw(), done), 'Invalid writes preserved full slot')

  // Hold a real v1 connection and route the next open through a v2 upgrade.
  // The blocked request must abort when later unblocked, never write late.
  const blocker = await connect()
  const open = indexedDB.open.bind(indexedDB)
  indexedDB.open = (name) => open(name, 2)
  const blocked = await fails(store.save(initial), /Close other game tabs/)
  delete indexedDB.open
  blocker.close()
  check(
    blocked && same(await store.load(), done),
    'Blocked upgrade rejected and late open cancelled',
  )

  // Inject a synchronous quota exception *after* queuing a real request.
  // The transaction must roll it back, even though the put was issued.
  const proto = IDBObjectStore.prototype
  const put = proto.put
  proto.put = function (...args) {
    put.apply(this, args)
    throw new DOMException('Fixture quota', 'QuotaExceededError')
  }
  const [quota, after] = await Promise.all([
    fails(store.save(initial), /QuotaExceededError/),
    store.load(),
  ])
  proto.put = put
  check(quota && same(after, done), 'Injected quota failure rolled back · queued read recovered')

  const cursor = proto.openCursor
  proto.openCursor = function (...args) {
    const request = cursor.apply(this, args)
    this.transaction.abort()
    return request
  }
  const failedRead = await fails(store.load(), /abort/i)
  proto.openCursor = cursor
  check(failedRead && same(await raw(), done), 'Read transaction aborted · slot retained')

  const opening = createSaveStore()
  const pending = fails(opening.save(initial), /closed/)
  await Promise.resolve()
  opening.dispose()
  check((await pending) && same(await raw(), done), 'Dispose cancelled a pending open')

  const closing = createSaveStore()
  proto.put = function (...args) {
    const request = put.apply(this, args)
    closing.dispose()
    return request
  }
  const cancelled = await Promise.all([
    fails(closing.save(initial), /abort|closed/i),
    fails(closing.save(initial), /closed/),
    fails(closing.load(), /closed/),
  ])
  proto.put = put
  check(
    cancelled.every(Boolean) && same(await raw(), done),
    'Dispose cancelled active and queued operations',
  )

  for (const broken of [
    null,
    undefined,
    { ...done, version: 7 },
    { ...done, generatorVersion: 0 },
    { ...done, journal: { ...done.journal, data: 999 } },
  ]) {
    await raw(broken)
    if (
      !(await fails(store.load(), /Incompatible|Invalid/)) ||
      !(await fails(store.save(initial), /Incompatible|Invalid/)) ||
      !same(await raw(), broken)
    )
      throw Error('Damaged or incompatible slot lost')
  }
  check(
    store.stats().writes === writes,
    'Malformed and incompatible records retained · no failed write counted',
  )
  await raw(done)
  const begin = performance.now()
  for (let i = 0; i < 10; i++) {
    await store.save(done)
    if (!same(await store.load(), done)) throw Error('Mismatch')
  }
  check(
    store.stats().writes === writes + 10,
    '10 local save/load pairs · ' + (performance.now() - begin).toFixed(1) + ' ms',
  )
  const newer = await connect(2)
  newer.close()
  check(
    (await fails(store.load(), /VersionError/)) &&
      (await fails(store.save(initial), /VersionError/)) &&
      same(await raw(), done),
    'Newer database version refused · slot retained',
  )
  store.dispose()
  check(
    (await fails(store.load(), /closed/)) && (await fails(store.save(done), /closed/)),
    'Closed store rejected reuse',
  )
  return report.textContent
}

const output = 'artifacts/w7/snapshot'
await mkdir(output, { recursive: true })
const server = await createServer()
try {
  await server.listen()
  for (const engine of [chromium, firefox, webkit]) {
    const browser = await engine.launch()
    try {
      const page = await browser.newPage({ viewport: { width: 920, height: 880 } })
      const errors = []
      page.on('pageerror', (error) => errors.push(error))
      const title = engine.name() + ' ' + browser.version()
      await page.route('**/fixture', (route) =>
        route.fulfill({
          contentType: 'text/html',
          body: `<meta charset="utf-8"><pre style="font:16px/1.8 monospace;padding:24px">C307 · IndexedDB · ${title}\n</pre>`,
        }),
      )
      await page.goto(server.resolvedUrls.local[0] + 'fixture')
      await page.evaluate(() => {
        globalThis.rejections = []
        globalThis.addEventListener('unhandledrejection', (e) =>
          globalThis.rejections.push(String(e.reason)),
        )
      })
      log(await page.evaluate(exercise))
      await page.screenshot({ path: output + '/' + engine.name() + '.png', fullPage: true })
      errors.push(...(await page.evaluate(() => globalThis.rejections)))
      if (errors.length) throw Error(errors.join('\n'))
      log('✓  No page errors or unhandled rejections')
    } finally {
      await browser.close()
    }
  }
} finally {
  await server.close()
}
