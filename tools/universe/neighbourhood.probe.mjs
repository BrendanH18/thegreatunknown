// Boat only. The original estimator is bundled so shallow checkouts can run this comparison.
/* global Worker, crypto, document, performance, TextEncoder, sessionStorage, AbortController, window */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { log } from 'node:console'
import { URL } from 'node:url'
import { stripTypeScriptTypes } from 'node:module'
import { chromium, firefox, webkit } from '@playwright/test'
import { createServer } from 'vite'

// Verbatim project sources at 7b233a2d210090e80986571b2c7a10b0f36b1f43.
const before = (name) => {
  const path = new URL('../../tests/m5-canonical/fixtures/' + name + '.ts.txt', import.meta.url)
  return stripTypeScriptTypes(readFileSync(path, 'utf8'))
}

async function probe(label) {
  const { createRandom, createJobs } = await import('/src/core/index.ts')
  const { createNeighbourhood } = await import('/src/universe/neighbourhood.ts')
  const { loadCatalogue } = await import('/src/universe/catalogue.ts')
  const old = await import('/before.js')
  const jobs = createJobs(() => new Worker('/entry.js', { type: 'module' }))
  const open = () => createNeighbourhood(createRandom(0), jobs, true)
  const side = 94607304725808000
  const hash = async (value) =>
    Array.from(
      new Uint8Array(
        await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(value))),
      ),
      (b) => b.toString(16).padStart(2, '0'),
    ).join('')
  function check(condition, reason) {
    if (!condition) throw Error(reason)
  }
  const sky = await open()
  check(!sky.stats().catalogue, 'Unexpected initial HYG load')
  const sun = sky.sol.star
  const original = await old.loadCatalogue(sun)
  const { all } = await loadCatalogue(sun)
  const changes = []
  const entries = []
  for (const raw of all) {
    const prior = original.byId(raw.id)
    const { temperature, mass, estimateBasis, ...rest } = raw
    const { temperature: t, mass: m, estimateBasis: b, ...facts } = prior
    check(JSON.stringify(facts) === JSON.stringify(rest), 'Identity drift ' + raw.id)
    if (temperature !== t || mass !== m || estimateBasis !== b) {
      check(
        raw.id !== 'sun' &&
          temperature < t &&
          mass < m &&
          b === 'magnitude' &&
          estimateBasis === 'spectrum',
        'Unexpected estimate change',
      )
      changes.push(raw.id)
    }
    const entry = await sky.resolve(raw.id)
    check(Object.keys(entry.star).length === 7 && entry.star.id === raw.id, 'Projection')
    entries.push(entry)
  }
  const available = entries.filter((e) => e.available)
  const luminosity = await hash(available.map((e) => [e.star.id, e.estimates?.luminosityWatts]))
  const edge = { x: 10 * side, y: 0, z: 0 }
  const core = { x: -147 * side, y: -2658 * side, z: -259 * side }
  const path = [
    sun.position,
    { ...edge, x: 9.999 * side },
    edge,
    { ...edge, x: 10.001 * side },
    sky.home.position,
    core,
  ]
  const timings = []
  async function travel(u, reverse) {
    const points = reverse ? [...path].reverse() : path
    const visits = []
    const start = await hash(u.system(u.home))
    for (const eye of points) {
      const primary = eye === sky.home.position ? u.home.id : 'sun'
      const t = performance.now()
      const batch = await u.sample(eye, primary)
      const ms = performance.now() - t
      const ids = new Set(batch.map((s) => s.id))
      check(!ids.has(primary) && ids.size === batch.length && ids.size <= 16384, 'Bad batch')
      if (eye === core) check(ids.size === 16384, 'Missing dense population')
      else check(batch.filter((s) => s.id.startsWith('hyg/')).length === 4048, 'HYG gap')
      timings.push({ ms, count: ids.size, candidates: u.stats().candidates })
      visits.push(await hash(batch))
    }
    const restored = await u.resolve(u.home.id)
    check(
      start === (await hash(u.system(restored.star))) &&
        restored.startId === u.home.id + '/start/p0',
      'Lost home',
    )
    return { start, visits: reverse ? visits.reverse() : visits }
  }
  const forward = await travel(sky, false)
  const other = await open()
  const reverse = await travel(other, true)
  check(JSON.stringify(forward) === JSON.stringify(reverse), 'Visit order')
  other.dispose()
  check(other.stats().cached === 0 && !other.stats().catalogue, 'Leaked cells')
  const edgeBatch = await sky.sample(edge, 'sun')
  const visible = JSON.stringify(edgeBatch)
  check(document.visibilityState === 'visible', 'Expected visible page')
  // Real navigation. Launch a cache miss at pagehide, cancel at hidden and
  // compare a fully cached edge sample before the document is discarded.
  const controller = new AbortController()
  let pending
  window.addEventListener('pagehide', () => {
    pending = sky.sample(core, 'sun', controller.signal).then(
      () => 'stale',
      (e) => e.name,
    )
  })
  document.addEventListener('visibilitychange', async () => {
    if (!document.hidden) return
    try {
      controller.abort()
      const cancelled = await pending
      const same = JSON.stringify(await sky.sample(edge, 'sun')) === visible
      sky.dispose()
      jobs.dispose()
      sessionStorage.proof = JSON.stringify({
        state: document.visibilityState,
        cancelled,
        same,
        stats: sky.stats(),
        jobs: jobs.stats(),
      })
    } catch (e) {
      sessionStorage.proof = String(e)
    }
  })
  document.body.style =
    'background:#0b1622;color:#e2f2ff;font:17px/1.8 monospace;white-space:pre;margin:38px'
  document.body.textContent = [
    'Neighbourhood   /   ' + label,
    all.length +
      ' HYG identities   ·   ' +
      changes.length +
      ' revised estimates   ·   ' +
      available.length +
      ' destinations including Sol',
    'Visible   /   ' +
      timings
        .slice(0, path.length)
        .map((t) => t.count)
        .join(' → ') +
      ' stars',
    'Near and bright   /   ' +
      timings[path.length - 1].candidates +
      ' luminous candidates in the core',
    'Unknown home   /   ' + sky.home.id + '   ·   restored after eviction',
    'Both orders   /   SHA-256',
    await hash(forward),
    'Estimated luminosities   /   SHA-256',
    luminosity,
  ].join('\n')
  return {
    observations: all.length,
    available: available.length,
    changes,
    luminosity,
    entries: await hash(entries),
    trip: await hash(forward),
    forward,
    reverse,
    timings,
    stats: sky.stats(),
  }
}

const server = await createServer({ configFile: false, server: { host: '127.0.0.1', hmr: false } })
await server.listen()
try {
  const scripts = {
    'before.js': before('catalogue').replace("'./estimates'", "'/before-estimates.js'"),
    'before-estimates.js': before('estimates'),
    'entry.js':
      "import {serveJobs} from '/src/core/jobs.worker.ts'; import {starsJob} from '/src/universe/stars.worker.ts'; serveJobs(starsJob)",
  }
  let expected
  for (const engine of [chromium, firefox, webkit]) {
    const browser = await engine.launch()
    try {
      const page = await browser.newPage({ viewport: { width: 1000, height: 380 } })
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      for (const [path, body] of Object.entries(scripts))
        await page.route('**/' + path, (route) =>
          route.fulfill({ contentType: 'text/javascript', body }),
        )
      await page.route('**/trip*', (route) =>
        route.fulfill({
          contentType: 'text/html',
          body: '<!doctype html><meta charset=utf-8><title>W3 travel</title><body>',
        }),
      )
      const url = server.resolvedUrls.local[0] + 'trip'
      await page.goto(url)
      const label = engine.name() + ' ' + browser.version()
      const { timings, stats, ...facts } = await page.evaluate(probe, label)
      await page.screenshot({ path: 'artifacts/w3/neighbourhood/' + engine.name() + '.png' })
      await page.goto(url + '-end')
      const hidden = await page.evaluate(() => sessionStorage.proof)
      log(label, JSON.stringify({ facts, timings, stats, hidden, errors }))
      assert.deepEqual(errors, [])
      assert.equal(facts.observations, 4049)
      assert.equal(facts.changes.length, 14)
      assert.equal(facts.available, 656)
      assert.equal(
        facts.entries,
        '5caa1c204a3ba5ac0b0ee9dceff717177052e998d7cf16bb8e5141d6a14eb59d',
      )
      assert.equal(
        facts.luminosity,
        '1ddcdc2f26ee4c8942a41a3ca138a875e97b26cecf71aab5192c63cd4f203b20',
      )
      assert.equal(facts.trip, '2f6f57a06b2eeacab396c04cef7bdc496db2a9a48ca9bb7162cea7c662d6f5c5')
      assert.equal(stats.cached, 128)
      assert.deepEqual(facts, (expected ??= facts))
      const proof = JSON.parse(hidden)
      assert.equal(proof.state, 'hidden')
      assert.equal(proof.cancelled, 'AbortError')
      assert.equal(proof.same, true)
      assert.equal(proof.stats.cached, 0)
      assert.equal(proof.stats.pending, 0)
      assert.equal(proof.stats.catalogue, false)
      assert.equal(proof.jobs.cancelled, 1)
      assert.equal(
        proof.jobs.running + proof.jobs.queued + proof.jobs.failed + proof.jobs.overflow,
        0,
      )
      assert(proof.jobs.disposed && proof.stats.disposed)
    } finally {
      await browser.close()
    }
  }
} finally {
  await server.close()
}
