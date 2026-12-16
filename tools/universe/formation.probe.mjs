// Boat only. Hash complete records including period estimates, stats and untouched order within systems.
/* global crypto, performance, TextEncoder, document */
import assert from 'node:assert/strict'
import { log } from 'node:console'
import { chromium, firefox, webkit } from '@playwright/test'
import { createServer } from 'vite'

async function probe(label) {
  const { createRandom } = await import('/src/core/index.ts')
  const { solarSystem } = await import('/src/universe/sol.ts')
  const { loadCatalogue } = await import('/src/universe/catalogue.ts')
  const { createCells } = await import('/src/universe/cells.ts')
  const { starsJob } = await import('/src/universe/stars.worker.ts')
  const { formSystem, formUnknownStart } = await import('/src/universe/formation.ts')
  const sun = solarSystem().star
  const ran = (await loadCatalogue(sun)).byId('hyg/16496')
  async function visit(reverse) {
    let ms = 0
    const records = []
    const totals = { planets: 0, moons: 0, rings: 0, rejected: 0 }
    const order = Array.from({ length: 64 }, (_, i) => i)
    for (const seed of reverse ? order.reverse() : order) {
      const random = createRandom(seed)
      const cells = createCells(random, { submit: async (job) => starsJob(job) }, sun)
      const stars = [ran]
      for (let i = 10; i < 16; i++)
        stars.push(
          ...(await cells.cell(i, -1, 1)).filter((s) => /^[FGKM] V$/.test(s.spectralClass)),
        )
      cells.dispose()
      const requests = stars.flatMap((star) =>
        star === ran
          ? [[star, formSystem]]
          : [
              [star, formSystem],
              [star, formUnknownStart],
            ],
      )
      if (reverse) random.uint32()
      const t = performance.now()
      const group = (reverse ? requests.reverse() : requests).map(([star, generate]) =>
        generate(star, random),
      )
      ms += performance.now() - t
      records.push(...group)
    }
    if (reverse) records.reverse()
    for (const record of records)
      for (const key of Object.keys(totals)) totals[key] += record.stats[key]
    async function hash(bytes) {
      return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (b) =>
        b.toString(16).padStart(2, '0'),
      ).join('')
    }
    const bytes = new TextEncoder().encode(JSON.stringify(records))
    const sha = await hash(bytes)
    // M4 6d33d803 changed exactly four surface fields on flexed moons.
    // Independently recover the old digest without changing any live body.
    let lava = 0
    const prior = JSON.stringify(records, (_, value) => {
      if (value?.kind !== 'lava') return value
      if (!/\/m\d+$/.test(value.id)) throw Error('Unexpected lava body ' + value.id)
      lava++
      return {
        ...value,
        kind: 'rocky',
        composition: 'Iron core and silicate mantle',
        color: 0xb39b86,
        features: ['Fictional companion'],
      }
    })
    const home = records.find((r) => r.startId)
    return {
      systems: records.length,
      bytes: bytes.length,
      sha,
      lava,
      prior: await hash(new TextEncoder().encode(prior)),
      ms,
      totals,
      example: {
        id: home.startId,
        temperature: home.system.bodies[1].temperature,
        days: home.orbits[0].period / 86400,
      },
    }
  }
  const forward = await visit(false)
  const reverse = await visit(true)
  if (forward.sha !== reverse.sha) throw Error('Different regeneration')
  document.body.style =
    'background:#0b1622;color:#e2f2ff;font:18px/1.75 monospace;white-space:pre;margin:40px'
  document.body.textContent = [
    'Formation v1   /   ' + label,
    forward.systems + ' systems   ·   ' + forward.bytes + ' bytes   ·   both visit orders',
    forward.totals.planets +
      ' planets   ·   ' +
      forward.totals.moons +
      ' moons   ·   ' +
      forward.totals.rings +
      ' rings',
    'Generation   ' +
      forward.ms.toFixed(1) +
      ' ms forward   /   ' +
      reverse.ms.toFixed(1) +
      ' ms reverse',
    'SHA-256   /   UTF-8 JSON',
    forward.sha,
    'Unknown home   /   ' + forward.example.id,
    forward.example.temperature.toFixed(1) +
      ' K   ·   ' +
      forward.example.days.toFixed(2) +
      ' days',
  ].join('\n')
  return { forward, reverse }
}

const server = await createServer({ configFile: false, server: { host: '127.0.0.1', hmr: false } })
await server.listen()
try {
  const prior = '37706b532ca510c63d6f94e320894b51f0c03a74e2e63b52dc5aa3a7247cd6b3'
  const expected = '8c2a020ec35fdf8d617a200767b3c23508c6b03072dcf01c188bc834b59e83d2'
  for (const engine of [chromium, firefox, webkit]) {
    const browser = await engine.launch()
    try {
      const page = await browser.newPage({ viewport: { width: 880, height: 350 } })
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      await page.route('**/formation', (route) =>
        route.fulfill({
          contentType: 'text/html',
          body: '<!doctype html><meta charset=utf-8><title>Formation</title><body>',
        }),
      )
      await page.goto(server.resolvedUrls.local[0] + 'formation')
      const label = engine.name() + ' ' + browser.version()
      const result = await page.evaluate(probe, label)
      log(label, JSON.stringify(result))
      assert.deepEqual(errors, [])
      assert.equal(result.forward.systems, 1602)
      assert(result.forward.lava > 0)
      assert.equal(result.forward.prior, prior)
      assert.equal(result.forward.sha, expected)
      await page.screenshot({ path: 'artifacts/w3/formation/' + engine.name() + '.png' })
    } finally {
      await browser.close()
    }
  }
} finally {
  await server.close()
}
