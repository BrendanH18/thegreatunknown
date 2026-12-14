// Boat only, from repo root. Exercise W1's real pool and dedicated module worker.
/* global Worker, crypto, TextEncoder, performance, document, crossOriginIsolated */
import assert from 'node:assert/strict'
import { log } from 'node:console'
import { chromium, firefox, webkit } from '@playwright/test'
import { createServer } from 'vite'
import { previewHeaders } from '../server-policy.ts'

const server = await createServer({
  configFile: false,
  server: {
    host: '127.0.0.1',
    hmr: false,
    headers: { ...previewHeaders, 'Cache-Control': 'no-store' },
  },
  plugins: [
    {
      name: 'cells-fixture',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          if (req.url !== '/cells' && req.url !== '/entry.js') return next()
          for (const [key, value] of Object.entries(previewHeaders)) res.setHeader(key, value)
          if (req.url === '/entry.js') {
            res.setHeader('Content-Type', 'text/javascript')
            return res.end(
              "import {serveJobs} from '/src/core/jobs.worker.ts'; import {starsJob} from '/src/universe/stars.worker.ts'; serveJobs(starsJob)",
            )
          }
          res.setHeader('Content-Type', 'text/html')
          res.end(
            '<!doctype html><meta charset=utf-8><link rel=icon href="data:,"><title>W3 cells</title><style>body{margin:40px;background:#0b1622;color:#d8ecf1;font:17px system-ui}pre{line-height:1.7;color:#a4ddd6}</style><h1></h1><pre></pre>',
          )
        })
      },
    },
  ],
})

async function probe(engine) {
  if (!crossOriginIsolated) throw Error('Isolation missing')
  const { createRandom, createJobs } = await import('/src/core/index.ts')
  const { createCells } = await import('/src/universe/cells.ts')
  const { solarSystem } = await import('/src/universe/sol.ts')
  const { capacity, stride } = await import('/src/universe/starSchema.ts')
  const jobs = createJobs(() => new Worker('/entry.js', { type: 'module' }))
  const axes = [
    [0, 0, 0],
    [-1, -1, -1],
    [-10, 0, 0],
    [9, 1, 1],
    [32767, -32768, 0],
  ]
  for (let i = 0; i < 160; i++) axes.push(i % 2 ? [-147, -2658, i - 339] : [i + 10, 2, -5])
  const hash = async (bytes) =>
    Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (b) =>
      b.toString(16).padStart(2, '0'),
    ).join('')
  const shared = new SharedArrayBuffer(8 + capacity * stride * 8)
  let id = 0
  async function raw(useShared) {
    const records = []
    const t = performance.now()
    for (const point of axes) {
      if (useShared) new Int32Array(shared).fill(0)
      const result = await jobs.submit({
        domain: 'stars',
        key: point.join(','),
        params: new Float64Array(point),
        seed: 0xffffffff,
        id: ++id,
        ...(useShared ? { shared } : {}),
      })
      if (useShared && (result.buffer !== shared || Atomics.load(new Int32Array(shared), 0) !== 1))
        throw Error('Wrong slot')
      records.push(result.length, ...result)
    }
    const ms = performance.now() - t
    const bytes = new DataView(new ArrayBuffer(8 * records.length))
    records.forEach((value, i) => bytes.setFloat64(i * 8, value, true))
    return { ms, stars: (records.length - axes.length) / stride, sha: await hash(bytes.buffer) }
  }
  const transfer = await raw(false)
  const atomic = await raw(true)
  async function visit(reverse) {
    const cells = createCells(createRandom(29), jobs, solarSystem().star)
    const groups = []
    const t = performance.now()
    for (const point of reverse ? [...axes].reverse() : axes) {
      const [a, b] = await Promise.all([cells.cell(...point), cells.cell(...point)])
      if (a !== b) throw Error('Duplicate cell work')
      groups.push(a)
    }
    const ms = performance.now() - t
    if (reverse) groups.reverse()
    const stats = cells.stats()
    cells.dispose()
    return { ms, stats, sha: await hash(new TextEncoder().encode(JSON.stringify(groups))) }
  }
  const forward = await visit(false)
  const reverse = await visit(true)
  jobs.dispose()
  if (transfer.sha !== atomic.sha || forward.sha !== reverse.sha) throw Error('Unstable bytes')
  document.querySelector('h1').textContent = 'Star cells · ' + engine
  document.querySelector('pre').textContent = [
    axes.length + ' cells  /  ' + transfer.stars + ' generated stars',
    'Worker · transfer and shared memory',
    transfer.sha,
    'Merged HYG and generated cells · both directions',
    forward.sha,
    'Transfer ' + transfer.ms.toFixed(1) + ' ms   Shared ' + atomic.ms.toFixed(1) + ' ms',
  ].join('\n')
  return { cells: axes.length, transfer, atomic, forward, reverse, jobs: jobs.stats() }
}

await server.listen()
try {
  // Unreleased v1 trailing arms, then merged JSON including C403 HYG estimates.
  // Changing either requires checking save compatibility.
  const expected = [
    '3af5ec012e23c6d35b8b65b2c6b53e88ca821c57d62bd37d81bc8e10a1e09666',
    'd3fea09da9fedd0048cf9c8b618cfe1d9827d6f2e2de4d821a2c729b417201eb',
  ]
  for (const engine of [chromium, firefox, webkit]) {
    const browser = await engine.launch()
    try {
      const page = await browser.newPage({ viewport: { width: 840, height: 350 } })
      const errors = []
      let requests = 0
      page.on('pageerror', (e) => errors.push(e.message))
      page.on('requestfailed', (req) => errors.push(req.url()))
      page.on('request', (req) => {
        if (req.url().endsWith('/catalogue/hyg-4.4.bin')) requests++
      })
      await page.goto(server.resolvedUrls.local[0] + 'cells')
      const label = engine.name() + ' ' + browser.version()
      const result = await page.evaluate(probe, label)
      log(label, JSON.stringify({ requests, ...result, errors }))
      assert.deepEqual(errors, [])
      assert.equal(requests, 2)
      assert.equal(result.forward.stats.joins, result.cells)
      assert.equal(result.jobs.failed, 0)
      assert.deepEqual([result.transfer.sha, result.forward.sha], expected)
      await page.screenshot({ path: 'artifacts/w3/cells/' + engine.name() + '.png' })
    } finally {
      await browser.close()
    }
  }
} finally {
  await server.close()
}
