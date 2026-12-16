// Boat only. Real v1 storage on ephemeral origins, synthetic catalogue for scale.
/* global document, performance, setInterval, clearInterval, AbortController, structuredClone */
import { chromium, firefox, webkit } from '@playwright/test'
import { createServer } from 'vite'
import { log } from 'node:console'
import { mkdir } from 'node:fs/promises'

async function exercise(phase) {
  const {
    createProgression,
    createSaveStore,
    loadRecords,
    quoteJump,
    readHistory,
    advanceHistory,
  } = await import('/src/game/index.ts')
  const { solarSystem } = await import('/src/universe/index.ts')
  const { arrive } = await import('/src/flight/arrival.ts')
  const report = document.querySelector('pre')
  function check(ok, message) {
    if (!ok) throw Error(message)
    report.textContent += '\n✓ ' + message
  }
  const store = createSaveStore()
  const sol = solarSystem()
  const { ship, time } = arrive(
    sol.bodies.find((b) => b.id === 'earth'),
    false,
  )
  const authority = {
    mode: 'sol',
    seed: 3,
    generatorVersion: 1,
    homeId: 'sun',
    star: async (id) => (id === 'sun' ? sol.star : null),
    bodies: async (ids) =>
      ids.map((id) =>
        sol.bodies.some((b) => b.id === id)
          ? { id, systemId: 'sun', landable: id === 'earth' || id === 'moon' }
          : null,
      ),
  }
  const read = (signal = new AbortController().signal) => loadRecords(store, authority, signal)
  const save = {
    version: 1,
    generatorVersion: 1,
    system: sol.star,
    ship,
    time,
    targetId: 'moon',
    nodes: [{ time: time + 100, prograde: 10, normal: 2, radial: 0 }],
    journal: {
      ...createProgression('sol', 3).journal,
      discoveries: [{ bodyId: 'earth', time, first: true, name: 'Terra' }],
      sampled: ['earth'],
      visited: ['earth'],
      data: 4,
      resources: 2,
    },
  }
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
  if (phase === 'reload') {
    const { createOrbitStepper } = await import('/src/physics/index.ts')
    const { createPilot } = await import('/src/ship/index.ts')
    const { createTicks } = await import('/src/flight/ticks.ts')
    const signal = new AbortController().signal
    const restored = await read()
    const old = await readHistory(restored, authority, signal)
    const next = await advanceHistory(old, restored, [], authority, signal)
    check(
      same(restored, save) && same(old.record, next.record) && next.system('sun').time === null,
      'Reloaded v1 without inventing history',
    )
    const stepper = () => createOrbitStepper(sol, { height: () => 0 })
    const ticks = createTicks(
      structuredClone(restored.ship),
      time,
      stepper(),
      stepper(),
      createPilot(),
      3,
    )
    const p = createProgression('sandbox', 3)
    // Synthetic remote destination. No adoption or fuel debit in this fixture.
    const star = { ...sol.star, id: 'hyg/1234', name: 'Haven' }
    const act = () => p.act({ type: 'jump', star }, ticks.current())
    try {
      ticks.pause(true)
      const frozen = ticks.current()
      const preview = quoteJump(star, p.journal, { ...frozen, paused: false })
      const paused = quoteJump(star, p.journal, frozen)
      const denied = act()
      check(
        preview.blocked === null &&
          paused.blocked &&
          !denied.accepted &&
          denied.message === paused.blocked &&
          !p.journal.cooldown &&
          !p.journal.visited.length,
        'Panel preview cannot authorize a paused jump',
      )
      ticks.pause(false)
      const before = ticks.ship.fuel
      const result = act()
      check(
        result.accepted &&
          result.jump.fuelKg === 500 / 3 &&
          result.jump.fuelKg === preview.fuelKg &&
          result.jump.cooldownSeconds === preview.afterJumpSeconds &&
          p.journal.cooldown === 20 &&
          !act().accepted &&
          ticks.ship.fuel === before &&
          ticks.current().time === time,
        'Neutral tick accepted once · ' + result.message,
      )
      check(
        same(await read(), save) && !store.stats().writes,
        'History and jump trial left v1 intact',
      )
      return report.textContent
    } finally {
      p.dispose()
      ticks.dispose()
      store.dispose()
    }
  }
  check((await read()) === null, 'Empty slot')
  await store.save(save)
  const result = await read()
  check(
    same(result, save) && Object.isFrozen(result.journal.discoveries[0]),
    'Verified W6 ship, Sol, ledger, alias and burn',
  )
  for (const patch of [
    { system: { ...sol.star, mass: sol.star.mass * 0.99 } },
    { journal: { ...save.journal, visited: ['earth', 'stale'] } },
    { journal: { ...save.journal, seed: 4 } },
  ]) {
    const stale = { ...save, ...patch }
    await store.save(stale)
    const failed = await read().then(
      () => false,
      (e) => e instanceof RangeError,
    )
    check(
      failed && same(stale, await store.load()),
      'Rejected and retained ' +
        (patch.system ? 'forged star' : patch.journal.seed === 4 ? 'wrong seed' : 'unknown visit'),
    )
  }
  await store.save(save)
  const controller = new AbortController()
  const bodies = authority.bodies
  authority.bodies = async () => {
    controller.abort()
    return new Promise(() => {})
  }
  const aborted = await read(controller.signal).then(
    () => false,
    (e) => e.name === 'AbortError',
  )
  authority.bodies = bodies
  check(aborted && same(await read(), save), 'Aborted stalled lookup and reloaded intact slot')

  if (phase === 'measure') {
    const count = 65536
    const ids = Array.from({ length: count }, (_, i) => 'world/' + i)
    const journal = {
      ...save.journal,
      discoveries: ids.map((bodyId, i) => ({ bodyId, time: i, name: 'World ' + i, first: true })),
      visited: ids,
      sampled: ids.slice(),
      data: count * 4,
      resources: count * 2,
    }
    await store.save({ ...save, journal, time: Math.max(count, time), nodes: [] })
    let batches = 0,
      total = 0,
      largest = 0
    authority.bodies = async (ids) => {
      batches++
      total += ids.length
      largest = Math.max(largest, ids.length)
      return ids.map((id) => ({ id, systemId: 'sun', landable: false }))
    }
    globalThis.gc()
    const before = performance.memory.usedJSHeapSize
    const start = performance.now()
    let peak = before,
      last = start,
      gap = 0,
      samples = 0
    function sample() {
      const now = performance.now()
      gap = Math.max(gap, now - last)
      last = now
      samples++
      peak = Math.max(peak, performance.memory.usedJSHeapSize)
    }
    const timer = setInterval(sample, 5)
    const loaded = await read()
    clearInterval(timer)
    sample()
    const ms = last - start
    globalThis.gc()
    const after = performance.memory.usedJSHeapSize
    check(
      largest <= 256 &&
        total === 2 * count + 3 &&
        samples > 10 &&
        loaded.journal.discoveries.at(-1).bodyId === ids.at(-1) &&
        Object.isFrozen(loaded.journal.discoveries.at(-1)),
      'Maximum v1 lists · 65,536 each',
    )
    report.textContent +=
      '\n' +
      JSON.stringify(
        {
          count,
          ms,
          samples,
          maxTimerGapMs: gap,
          batches,
          largest,
          total,
          heapBytes: { before, sampledPeak: peak, afterGC: after },
        },
        null,
        2,
      )
    await store.save(save)
  }
  store.dispose()
  return report.textContent
}

const output = 'artifacts/w7/records'
await mkdir(output, { recursive: true })
const server = await createServer()
try {
  await server.listen()
  for (const engine of [chromium, firefox, webkit]) {
    const measure = engine === chromium
    const browser = await engine.launch(
      measure ? { args: ['--enable-precise-memory-info', '--js-flags=--expose-gc'] } : {},
    )
    try {
      const errors = []
      const page = await browser.newPage()
      page.on('pageerror', (e) => errors.push(e))
      await page.route('**/fixture', (route) =>
        route.fulfill({
          contentType: 'text/html',
          body: `<meta charset="utf-8"><pre style="font:16px/1.5 monospace;padding:24px">C707 · ${engine.name()} ${browser.version()}\n</pre>`,
        }),
      )
      await page.goto(server.resolvedUrls.local[0] + 'fixture')
      const first = await page.evaluate(exercise, measure ? 'measure' : 'start')
      log(first)
      await page.screenshot({ path: output + '/' + engine.name() + '.png', fullPage: true })
      await page.reload()
      log(await page.evaluate(exercise, 'reload'))
      await page.screenshot({ path: output + '/' + engine.name() + '-reload.png', fullPage: true })
      if (errors.length) throw Error(errors.join('\n'))
    } finally {
      await browser.close()
    }
  }
} finally {
  await server.close()
}
