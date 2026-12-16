// Run from the repository root on Boat. Compare the actual serialized bytes
// before Playwright can convert numbers or reconstruct objects in Node.
/* global Worker, TextEncoder, crypto, AbortController */
import assert from 'node:assert/strict'
import { log } from 'node:console'
import { existsSync } from 'node:fs'
import { chromium, firefox, webkit } from '@playwright/test'
import { createServer } from 'vite'
import { previewHeaders } from '../../tools/server-policy.ts'

async function visit(reverse) {
  const { createJobs, createRandom } = await import('/src/core/index.ts')
  const { createVoyage } = await import('/src/universe/voyage.ts')
  const { formSystem } = await import('/src/universe/formation.ts')
  const jobs = createJobs(() => new Worker('/stars.js', { type: 'module' }))
  const signal = new AbortController().signal
  const voyage = await createVoyage('sandbox', 0, createRandom(0), jobs, signal)
  const axes = [
    [-11, 0, -1],
    [0, 0, 0],
    [-1, -1, -1],
    [0, 10, 0],
    [11, 0, 1],
  ]
  const ids = ['hyg/16496', 'gen/1/0,10,0/1', 'gen/1/11,0,1/1']
  const ordered = (items) => (reverse ? [...items].reverse() : items)
  const hashes = {}
  async function record(key, value) {
    const bytes = new TextEncoder().encode(JSON.stringify(value))
    const digest = await crypto.subtle.digest('SHA-256', bytes)
    hashes[key] = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join(
      '',
    )
  }
  try {
    const found = new Map()
    for (const point of ordered(axes)) {
      const stars = await voyage.cell(...point)
      for (const star of stars) {
        if (found.has(star.id)) throw Error('Duplicate star ' + star.id)
        found.set(star.id, star)
      }
      await record(point.join(','), stars)
    }
    const systems = {}
    for (const id of ordered(ids)) {
      const entry = await voyage.resolve(id)
      if (!entry?.available) throw Error('Missing destination ' + id)
      const system = voyage.system(entry.star)
      if (id.startsWith('gen/')) {
        const cellStar = found.get(id)
        if (!cellStar) throw Error('Missing cell star ' + id)
        const disk = formSystem(cellStar, createRandom(0)).system
        const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
        if (
          !same(system, voyage.system(cellStar)) ||
          !same(system.bodies.slice(0, -1), disk.bodies)
        )
          throw Error('Pair changed the original disk or differs by lookup path: ' + id)
        const child = id + '/binary/b'
        if (
          (await voyage.resolve(child)) ||
          !same(await voyage.body(child, signal), system.bodies.at(-1))
        )
          throw Error('Expected a companion body only: ' + child)
      }
      await record(id, { entry, system })
      systems[id] = {
        star: entry.star,
        estimates: entry.estimates,
        root: system.bodies[0],
        companions: system.companions,
        last: system.bodies.at(-1),
      }
    }
    return { hashes, systems }
  } finally {
    voyage.dispose()
    jobs.dispose()
  }
}

function check(id, { star, estimates, root, companions, last }) {
  const near = (actual, expected, field) =>
    assert(Math.abs(actual / expected - 1) < 1e-10, id + ' ' + field + ': ' + actual)
  const solar = (star.mass * 6.6743e-11) / 1.3271244004127942e20
  assert(solar >= 0.08 && solar <= 1.6, id + ' dwarf mass')
  assert.equal(root.id, id)
  near(root.mu, 6.6743e-11 * star.mass, 'primary GM')
  const t = star.temperature
  const color = t < 3900 ? 0xffb380 : t < 5300 ? 0xffd3a6 : t < 6050 ? 0xfff3dd : 0xf4f5ff
  assert.equal(root.color, color, id + ' temperature palette')
  const luminosity = (root.radius / 695700000) ** 2 * (t / 5772) ** 4
  near(estimates.luminosityWatts, luminosity * 3.828e26, 'luminosity')
  near(estimates.lifetimeSeconds, (1e10 * 31557600 * solar) / luminosity, 'lifetime')
  const unit = 149597870700 * Math.sqrt(luminosity)
  near(estimates.habitableInner, 0.99 * unit, 'inner zone')
  near(estimates.habitableOuter, 1.7 * unit, 'outer zone')
  near(estimates.frostLine, 2.7 * unit, 'frost line')
  if (id === 'hyg/16496') {
    assert.deepEqual([star.name, star.spectralClass, star.absoluteMagnitude], ['Ran', 'K2V', 6.183])
    assert.equal(companions.length, 0)
    return
  }
  assert.equal(companions.length, 1, id)
  assert.equal(companions[0].id, id + '/binary/b')
  assert.deepEqual(companions[0].position, star.position)
  assert.equal(last.id, companions[0].id)
  assert.equal(last.parentId, id)
  near(last.mu, 6.6743e-11 * companions[0].mass, 'secondary GM')
  assert.equal(last.orbit.inclination, 0)
  assert(last.orbit.eccentricity >= 0 && last.orbit.eccentricity <= 0.2, id)
  assert(last.orbit.periapsis >= 64 * 149597870700, id)
}

const server = await createServer({
  configFile: false,
  server: { host: '127.0.0.1', hmr: false, headers: previewHeaders },
})
await server.listen()
try {
  let reference
  for (const engine of [chromium, webkit, firefox]) {
    if (engine === firefox && !existsSync(engine.executablePath())) {
      log('Firefox unavailable')
      continue
    }
    const browser = await engine.launch()
    try {
      const page = await browser.newPage()
      const errors = []
      page.on('pageerror', (error) => errors.push(error.message))
      await page.route('**/canonical', (route) =>
        route.fulfill({
          contentType: 'text/html',
          headers: previewHeaders,
          body: '<!doctype html>',
        }),
      )
      await page.route('**/stars.js', (route) =>
        route.fulfill({
          contentType: 'text/javascript',
          headers: previewHeaders,
          body: "import {serveJobs} from '/src/core/jobs.worker.ts'; import {starsJob} from '/src/universe/stars.worker.ts'; serveJobs(starsJob)",
        }),
      )
      await page.goto(server.resolvedUrls.local[0] + 'canonical')
      for (const reverse of [false, true]) {
        const { hashes, systems } = await page.evaluate(visit, reverse)
        log(engine.name(), browser.version(), { reverse, hashes })
        assert.deepEqual(hashes, (reference ??= hashes))
        for (const [id, row] of Object.entries(systems)) check(id, row)
      }
      assert.deepEqual(errors, [])
    } finally {
      await browser.close()
    }
  }
} finally {
  await server.close()
}
